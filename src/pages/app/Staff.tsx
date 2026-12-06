import { useState } from 'react'
import { toast } from 'sonner'
import { CalendarClock, ListTodo, Megaphone, Fingerprint, MapPin, Check, Hand, Pin, Timer } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { useQuery, useRealtime, getPosition, haptic, useNow } from '../../lib/hooks'
import { fmtDateTime, fmtTime, fmtDate } from '../../lib/format'
import { MobileShell } from '../../layouts/MobileShell'
import { Badge, Button, Empty, Progress, statusTone, cx } from '../../components/ui'

type Tab = 'shifts' | 'tasks' | 'news'

export default function StaffApp() {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const [tab, setTab] = useState<Tab>('shifts')
  const now = useNow(30000)
  const open = useQuery<any>(() => supabase.from('time_entries').select('*').eq('profile_id', profile!.id).is('clock_out', null).maybeSingle())
  const [busy, setBusy] = useState(false)
  const clock = async () => {
    setBusy(true)
    const pos = await getPosition()
    const { error } = open.data
      ? await supabase.rpc('clock_out', { p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null })
      : await supabase.rpc('clock_in', { p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null })
    setBusy(false)
    if (error) return toast.error(t(errKey(error)))
    haptic(40); toast.success(`${open.data ? t('clock_out') : t('clock_in')} ✓${pos ? ` · ${t('location_captured')}` : ''}`); open.refetch()
  }
  const elapsed = open.data ? Math.max(0, Math.floor((now - new Date(open.data.clock_in).getTime()) / 60000)) : 0

  return (
    <MobileShell title={profile!.full_name} subtitle={profile!.job_title || t(`role_${profile!.role}`)} tab={tab} onTab={setTab}
      tabs={[{ key: 'shifts', label: t('my_shifts'), icon: CalendarClock }, { key: 'tasks', label: t('tasks'), icon: ListTodo }, { key: 'news', label: t('announcements'), icon: Megaphone }]}
      headerExtra={
        <div className="glass flex items-center gap-4 rounded-2xl p-4">
          <button onClick={clock} disabled={busy}
            className={cx('grid size-16 shrink-0 place-items-center rounded-full text-white transition active:scale-95', open.data ? 'bg-danger-600' : 'brand-gradient animate-[var(--animate-pulse-ring)]')}>
            <Fingerprint className="size-8" />
          </button>
          <div>
            <div className="text-lg font-semibold">{open.data ? t('clock_out') : t('clock_in')}</div>
            <div className="flex items-center gap-1 text-xs text-white/60">
              {open.data ? <><Timer className="size-3.5" />{t('clocked_in_since')} {fmtTime(open.data.clock_in, lang)} · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</> : <><MapPin className="size-3.5" />GPS</>}
            </div>
          </div>
        </div>
      }>
      {tab === 'shifts' && <Shifts />}
      {tab === 'tasks' && <Tasks />}
      {tab === 'news' && <News />}
    </MobileShell>
  )
}

function Shifts() {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const since = new Date(Date.now() - 12 * 3600e3).toISOString()
  const mine = useQuery<any[]>(() => supabase.from('shifts').select('*, events(title, venue_text, venues(name))').eq('profile_id', profile!.id).gte('ends_at', since).order('starts_at').limit(20))
  const open = useQuery<any[]>(() => supabase.from('shifts').select('*, events(title, venues(name))').eq('status', 'open').gte('starts_at', new Date().toISOString()).order('starts_at'))
  useRealtime(['shifts'], () => { mine.refetch(); open.refetch() }, 'shifts')
  const claim = async (id: string) => {
    const { error } = await supabase.rpc('claim_shift', { p_shift: id })
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('done')); mine.refetch(); open.refetch()
  }
  return (
    <div className="space-y-5 p-4">
      {(open.data || []).length > 0 && (
        <section>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-copper-700"><Hand className="size-4" />{t('open_shifts')}</h3>
          <div className="space-y-2">
            {open.data!.map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-2xl border border-copper-300 bg-blush-50 p-4">
                <div className="min-w-0 flex-1"><div className="font-medium">{s.events?.title || s.role_label}</div><div className="text-xs text-ink-500">{fmtDateTime(s.starts_at, lang)} → {fmtTime(s.ends_at, lang)} · {s.role_label}</div></div>
                <Button size="sm" onClick={() => claim(s.id)}>{t('claim')}</Button>
              </div>
            ))}
          </div>
        </section>
      )}
      <section>
        <h3 className="mb-2 text-sm font-semibold">{t('my_shifts')}</h3>
        <div className="space-y-2">
          {(mine.data || []).map((s) => {
            const d = new Date(s.starts_at)
            return (
              <div key={s.id} className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-[var(--shadow-card)]">
                <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink-900 text-center leading-none text-white">
                  <div><div className="text-xl font-semibold num">{d.getDate()}</div><div className="text-[10px] text-copper-400">{d.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en', { weekday: 'short' })}</div></div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{s.events?.title || s.role_label}</div>
                  <div className="text-xs text-ink-500 num">{fmtTime(s.starts_at, lang)} – {fmtTime(s.ends_at, lang)}</div>
                  {s.events?.venues?.name && <div className="flex items-center gap-1 truncate text-xs text-ink-400"><MapPin className="size-3" />{s.events.venues.name}</div>}
                </div>
                <Badge tone={statusTone(s.status)}>{s.role_label}</Badge>
              </div>
            )
          })}
          {mine.data?.length === 0 && <Empty />}
        </div>
      </section>
    </div>
  )
}

function Tasks() {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const q = useQuery<any[]>(() => supabase.from('tasks').select('*, events(title)').eq('assignee_id', profile!.id).order('due_at'))
  const toggle = async (task: any, idx: number) => {
    const checklist = task.checklist.map((c: any, i: number) => i === idx ? { ...c, done: !c.done } : c)
    const all = checklist.every((c: any) => c.done)
    haptic()
    q.setData((q.data || []).map((x) => x.id === task.id ? { ...x, checklist, status: all ? 'done' : 'in_progress' } : x))
    await supabase.from('tasks').update({ checklist, status: all ? 'done' : 'in_progress' }).eq('id', task.id)
  }
  return (
    <div className="space-y-3 p-4">
      {(q.data || []).map((task) => {
        const done = task.checklist.filter((c: any) => c.done).length
        return (
          <div key={task.id} className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-start justify-between gap-2">
              <div><div className="font-medium">{task.title}</div><div className="text-xs text-ink-500">{t('due')}: {fmtDateTime(task.due_at, lang)}</div></div>
              <Badge tone={statusTone(task.status)}>{t(task.status === 'done' ? 'task_done' : task.status)}</Badge>
            </div>
            <div className="mt-3 flex items-center gap-2"><Progress value={(done / Math.max(1, task.checklist.length)) * 100} tone={task.status === 'done' ? 'success' : 'copper'} /><span className="text-xs text-ink-500 num">{done}/{task.checklist.length}</span></div>
            <div className="mt-3 space-y-1">
              {task.checklist.map((c: any, i: number) => (
                <button key={i} onClick={() => toggle(task, i)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start text-sm hover:bg-blush-50">
                  <span className={cx('grid size-6 shrink-0 place-items-center rounded-lg border-2 transition', c.done ? 'border-success-600 bg-success-600 text-white' : 'border-ink-300')}>{c.done && <Check className="size-4" />}</span>
                  <span className={cx(c.done && 'text-ink-400 line-through')}>{c.label}</span>
                </button>
              ))}
            </div>
          </div>
        )
      })}
      {q.data?.length === 0 && <Empty />}
    </div>
  )
}

function News() {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const q = useQuery<any[]>(() => supabase.from('announcements').select('*, announcement_reads(profile_id)').order('pinned', { ascending: false }).order('created_at', { ascending: false }))
  const read = async (id: string) => { await supabase.from('announcement_reads').upsert({ announcement_id: id, profile_id: profile!.id }); q.refetch() }
  return (
    <div className="space-y-3 p-4">
      {(q.data || []).map((a) => {
        const isRead = a.announcement_reads.some((r: any) => r.profile_id === profile!.id)
        return (
          <div key={a.id} className={cx('rounded-2xl bg-white p-4 shadow-[var(--shadow-card)]', a.pinned && 'border-s-4 border-copper-500')}>
            <div className="flex items-center gap-2 font-medium">{a.pinned && <Pin className="size-4 text-copper-600" />}{a.title}</div>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">{a.body}</p>
            <div className="mt-3 flex items-center justify-between text-xs text-ink-400">
              <span>{fmtDate(a.created_at, lang)}</span>
              {isRead ? <span className="flex items-center gap-1 text-success-600"><Check className="size-3.5" />{t('done')}</span> : <Button size="sm" variant="outline" onClick={() => read(a.id)}>{t('confirm')}</Button>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
