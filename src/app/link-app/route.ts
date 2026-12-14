import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';

/**
 * Links the PUZO Companion Android app to the signed-in account.
 *
 * Flow: the app opens this page in a Chrome Custom Tab with a random `state`.
 * The user (already signed in with Google here, or sent through /login first)
 * confirms, and we mint a *separate* session for the phone. Its token goes back
 * to the app through an Android `intent://` URL pinned to the app's package,
 * so no other app can receive it. The app then calls /api/proxy/* with
 * `Authorization: Bearer <token>` (see the bearer plugin in lib/auth.ts).
 *
 * The phone session can be revoked like any other session, and the app signs
 * it out on "Unlink".
 */

const APP_PACKAGE = 'com.puzo.companion';
const APP_SCHEME = 'puzocompanion';
const STATE_RE = /^[A-Za-z0-9_-]{16,128}$/;

const NO_STORE = {
  'cache-control': 'no-store',
  // same-origin (not no-referrer): with no-referrer Chrome sends `Origin: null`
  // on the confirm form's POST, which would fail the origin check below.
  'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
  'content-type': 'text/html; charset=utf-8',
};

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function page(title: string, body: string, status = 200) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F3F6FA;color:#1E232B;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.card{max-width:380px;margin:24px;padding:28px;background:#fff;border-radius:20px;box-shadow:0 10px 40px rgba(60,40,20,.12);text-align:center}
h1{font-size:1.35rem;margin:.2em 0 .4em}p{color:#64748B;line-height:1.5}
.btn{display:block;width:100%;margin-top:18px;padding:14px;border:0;border-radius:12px;background:#FF5A5F;color:#fff;font-size:1rem;font-weight:600;text-decoration:none;cursor:pointer}
.ghost{background:transparent;color:#64748B;margin-top:8px}
.logo{font-size:2.6rem}
</style></head><body><div class="card">${body}</div></body></html>`;
  return new NextResponse(html, { status, headers: NO_STORE });
}

function selfOrigin(request: NextRequest) {
  return new URL(process.env.BETTER_AUTH_URL || request.nextUrl.origin).origin;
}

export async function GET(request: NextRequest) {
  const state = request.nextUrl.searchParams.get('state') ?? '';
  if (!STATE_RE.test(state)) {
    return page('Invalid link', '<h1>Invalid link</h1><p>Open this page from the PUZO Companion app.</p>', 400);
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.session) {
    const login = new URL('/login', selfOrigin(request));
    login.searchParams.set('next', `/link-app?state=${state}`);
    return NextResponse.redirect(login);
  }

  const who = esc(session.user.name || session.user.email || 'your account');
  return page(
    'Link PUZO Companion',
    `<div class="logo">📱➜🐾</div>
<h1>Link PUZO Companion?</h1>
<p>The Android app will be able to send your phone's notifications to <b>your</b> PUZO devices, signed in as <b>${who}</b>.</p>
<form method="post" action="/link-app">
<input type="hidden" name="state" value="${esc(state)}">
<button class="btn" type="submit">Link this phone</button>
</form>
<a class="btn ghost" href="/overview">Cancel</a>`,
  );
}

export async function POST(request: NextRequest) {
  // Cross-site form posts are rejected: only this page can trigger a link.
  // Sec-Fetch-Site is set by the browser and cannot be forged by a page.
  const origin = request.headers.get('origin');
  const sameOrigin =
    origin === selfOrigin(request) || request.headers.get('sec-fetch-site') === 'same-origin';
  if (!sameOrigin) {
    return page('Not allowed', '<h1>Not allowed</h1><p>Start again from the app.</p>', 403);
  }

  const form = await request.formData();
  const state = String(form.get('state') ?? '');
  if (!STATE_RE.test(state)) {
    return page('Invalid link', '<h1>Invalid link</h1><p>Start again from the app.</p>', 400);
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.session) {
    return page('Signed out', '<h1>Please sign in</h1><p>Start again from the app.</p>', 401);
  }

  const ctx = await auth.$context;
  const phoneSession = await ctx.internalAdapter.createSession(session.user.id, false, {
    userAgent: 'PUZO Companion (Android)',
  });

  const query = `token=${encodeURIComponent(phoneSession.token)}&state=${encodeURIComponent(state)}`;
  const intentUrl = `intent://auth?${query}#Intent;scheme=${APP_SCHEME};package=${APP_PACKAGE};end`;

  return page(
    'Linked',
    `<div class="logo">✅</div>
<h1>Phone linked</h1>
<p>Returning to the PUZO Companion app…</p>
<a class="btn" id="open" href="${esc(intentUrl)}">Open PUZO Companion</a>
<script>setTimeout(function(){location.replace(document.getElementById('open').href)},150)</script>`,
  );
}
