'use client';

import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BellRing, ChevronLeft, ChevronRight, Search, Star, X } from 'lucide-react';
import { adminPhoneNotificationApps, adminPhoneNotifications, adminUsers } from '@/lib/api';
import { PageHeader } from '@/components/PageHeader';
import { Button, Card, EmptyState, Input, Loading, Select } from '@/components/ui';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import type { PhoneNotification, PhoneNotificationFilters } from '@/lib/types';

const PAGE = 50;

/** Skip reasons recorded by the PUZO Companion app. */
const REASONS: Record<string, string> = {
  paused: 'Forwarding paused',
  quiet_hours: 'Quiet hours',
  focus: 'Focus timer',
  cooldown: 'Cooldown',
  duplicate: 'Duplicate',
  person_filter: 'Not a chosen person',
  no_device: 'No PUZO chosen',
  signed_out: 'Sign-in expired',
};

const reasonLabel = (r?: string | null) => (r ? REASONS[r] ?? r.replace(/_/g, ' ') : '');

/** yyyy-mm-dd (local) → ISO at the start or end of that day. */
function dayBound(day: string, end: boolean) {
  if (!day) return undefined;
  const d = new Date(`${day}T${end ? '23:59:59.999' : '00:00:00'}`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function userName(n: PhoneNotification) {
  return n.user?.display_name || n.user?.username || n.user?.email || n.user_id.slice(0, 8);
}

export default function AdminPhoneNotificationsPage() {
  const [userId, setUserId] = useState('');
  const [app, setApp] = useState('');
  const [status, setStatus] = useState<'' | 'shown' | 'skipped'>('');
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  // Debounce the search box.
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const filters: PhoneNotificationFilters = useMemo(
    () => ({
      user_id: userId || undefined,
      app: app || undefined,
      status: status || undefined,
      reason: status === 'skipped' && reason ? reason : undefined,
      q: q || undefined,
      from: dayBound(from, false),
      to: dayBound(to, true),
      limit: PAGE,
      offset,
    }),
    [userId, app, status, reason, q, from, to, offset],
  );

  // Any filter change goes back to the first page.
  useEffect(() => setOffset(0), [userId, app, status, reason, q, from, to]);

  const { data: users } = useQuery({ queryKey: ['admin', 'users'], queryFn: adminUsers });
  const { data: apps } = useQuery({ queryKey: ['admin', 'phone-notification-apps'], queryFn: adminPhoneNotificationApps });
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['admin', 'phone-notifications', filters],
    queryFn: () => adminPhoneNotifications(filters),
    placeholderData: keepPreviousData,
  });

  const total = data?.total ?? 0;
  const items = data?.items ?? [];
  const anyFilter = userId || app || status || reason || q || from || to;
  const clear = () => {
    setUserId(''); setApp(''); setStatus(''); setReason(''); setFrom(''); setTo(''); setSearch('');
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Admin · Phone notifications"
        subtitle="Everything the PUZO Companion app saw from users' chosen apps. Private content: access is audit-logged."
      />

      <Card className="rounded-[32px] p-4 sm:p-6 border border-[#EBF0F5] shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Input
              label="Search"
              placeholder="Sender, title, message text…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
            <Search size={16} className="pointer-events-none absolute left-3.5 top-[38px] text-[#94A3B8]" />
          </div>
          <Select label="User" value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">All users</option>
            {(users ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.display_name || u.username || u.email || u.id.slice(0, 8)}
              </option>
            ))}
          </Select>
          <Select label="App" value={app} onChange={(e) => setApp(e.target.value)}>
            <option value="">All apps</option>
            {(apps ?? []).map((a) => (
              <option key={a.app_package} value={a.app_package}>
                {(a.app_name || a.app_package) + ` (${a.total})`}
              </option>
            ))}
          </Select>
          <Select
            label="Result"
            value={status}
            onChange={(e) => { setStatus(e.target.value as typeof status); setReason(''); }}
          >
            <option value="">Shown & skipped</option>
            <option value="shown">Shown on PUZO</option>
            <option value="skipped">Skipped</option>
          </Select>
          <Select label="Skip reason" value={reason} onChange={(e) => setReason(e.target.value)} disabled={status !== 'skipped'}>
            <option value="">Any reason</option>
            {Object.entries(REASONS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
          <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold text-[#64748B]">
            {isLoading ? 'Loading…' : `${total.toLocaleString()} notification${total === 1 ? '' : 's'}`}
            {isFetching && !isLoading ? ' · updating…' : ''}
          </p>
          {anyFilter && (
            <Button variant="secondary" size="sm" onClick={clear}>
              <X size={14} /> Clear filters
            </Button>
          )}
        </div>
      </Card>

      <Card className="rounded-[32px] p-2 sm:p-3 border border-[#EBF0F5] shadow-sm">
        {isLoading ? (
          <Loading />
        ) : error ? (
          <EmptyState icon={<BellRing size={32} />} title="Couldn't load notifications" message={(error as Error).message} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<BellRing size={32} />}
            title="No notifications"
            message={anyFilter ? 'Nothing matches these filters.' : 'Phones running PUZO Companion will appear here.'}
          />
        ) : (
          <ul className="divide-y divide-[#EBF0F5]">
            {items.map((n) => {
              const expanded = open === n.id;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : n.id)}
                    className="flex w-full items-start gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-[#F8FAFC]"
                  >
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#FFEBEF] text-xs font-extrabold text-[#FF5A5F]">
                      {(n.app_name || n.app_package).slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-extrabold text-[#1E232B]">{n.app_name || n.app_package}</span>
                        {n.is_priority && <Star size={13} className="fill-[#F59E0B] text-[#F59E0B]" />}
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                            n.status === 'shown' ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#F1F5F9] text-[#64748B]',
                          )}
                        >
                          {n.status === 'shown' ? 'Shown' : `Skipped · ${reasonLabel(n.reason)}`}
                        </span>
                        {n.keyword && (
                          <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                            “{n.keyword}”
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-sm font-semibold text-[#1E232B]">
                        {[n.conversation && n.conversation !== n.sender ? n.conversation : null, n.sender || n.title]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </p>
                      <p className={cn('text-sm text-[#475569]', expanded ? 'whitespace-pre-wrap break-words' : 'line-clamp-2')}>
                        {n.body || <span className="italic text-[#94A3B8]">No message text</span>}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs font-bold text-[#1E232B]">{userName(n)}</p>
                      <p className="text-[11px] text-[#94A3B8]" title={formatDate(n.posted_at)}>{timeAgo(n.posted_at)}</p>
                    </div>
                  </button>
                  {expanded && (
                    <dl className="mx-3 mb-3 grid gap-x-6 gap-y-2 rounded-2xl bg-[#F8FAFC] p-4 text-xs sm:grid-cols-2">
                      <Detail label="Time" value={formatDate(n.posted_at)} />
                      <Detail label="User" value={`${userName(n)}${n.user?.email ? ` (${n.user.email})` : ''}`} />
                      <Detail label="App package" value={n.app_package} mono />
                      <Detail label="Category" value={n.category} />
                      <Detail label="Title" value={n.title} />
                      <Detail label="Sender" value={n.sender} />
                      <Detail label="Conversation" value={n.conversation} />
                      <Detail label="Device" value={n.device_id} mono />
                      <Detail label="Shown on PUZO as" value={n.shown_text} pre />
                      <Detail label="Reaction" value={n.reaction} />
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {total > PAGE && (
          <div className="flex items-center justify-between gap-3 border-t border-[#EBF0F5] px-3 pt-3">
            <span className="text-xs font-bold text-[#64748B]">
              {offset + 1}–{Math.min(offset + PAGE, total)} of {total.toLocaleString()}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                <ChevronLeft size={14} /> Newer
              </Button>
              <Button variant="secondary" size="sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
                Older <ChevronRight size={14} />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function Detail({ label, value, mono, pre }: { label: string; value?: string | null; mono?: boolean; pre?: boolean }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">{label}</dt>
      <dd className={cn('break-words text-[#1E232B]', mono && 'font-mono', pre && 'whitespace-pre-wrap')}>{value}</dd>
    </div>
  );
}
