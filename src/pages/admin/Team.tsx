import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Plus, ChevronLeft, ChevronRight, Check, MapPin, Pin, Megaphone, AlertTriangle } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useI18n } from '../../lib/i18n'
import { useQuery, useRealtime } from '../../lib/hooks'
import { fmtTime, fmtDate, num, toLocalInput, initials } from '../../lib/format'
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Progress, Select, SkeletonRows, Table, Tabs, Td, Textarea, Toggle, statusTone, cx } from '../../components/ui'

export default function Team() {
  const { t } = useI18n()
  const [tab, setTab] = useState<'schedule' | 'time' | 'tasks' | 'news' | 'people'>('schedule')
  return (
    <div>
      <PageHeader title={t('team')} actions={<Tabs value={tab} onChange={setTab} items={[
        { value: 'schedule', label: t('schedule') }, { value: 'time', label: t('timesheets') }, { value: 'tasks', label: t('tasks') }, { value: 'news', label: t('announcements') }, { value: 'people', label: t('users') },
      ]} />} />
      {tab === 'schedule' && <Schedule />}
      {tab === 'time' && <Timesheets />}
      {tab === 'tasks' && <TasksAdmin />}
      {tab === 'news' && <AnnouncementsAdmin />}
      {tab === 'people' && <People />}
    </div>
  )
}

function Schedule() {
  const { t, lang } = useI18n()
  const [start, setStart] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return d })
  const [add, setAdd] = useState<any>(null)
  const end = new Date(start.getTime() + 7 * 864e5)
  const people = useQuery<any[]>(() => supabase.from('profiles').select('id, full_name, role, job_title').neq('role', 'customer').eq('active', true).order('role'))
  const shifts = useQuery<any[]>(() => supabase.from('shifts').select('*, events(title)').gte('starts_at', start.toISOString()).lt('starts_at', end.toISOString()), [start.getTime()])
  useRealtime(['shifts'], () => shifts.refetch(), 'sched')
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * 864e5))
  const loc = lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB'
  const conflicts = useMemo(() => {
    const s = new Set<string>()
    const list = (shifts.data || []).filter((x) => x.profile_id)
    list.forEach((a) => list.forEach((b) => { if (a.id !== b.id && a.profile_id === b.profile_id && a.starts_at < b.ends_at && b.starts_at < a.ends_at) s.add(a.id) }))
    return s
  }, [shifts.data])
  const openShifts = (shifts.data || []).filter((s) => !s.profile_id)
  const cell = (pid: string | null, d: Date) => (shifts.data || []).filter((s) => s.profile_id === pid && new Date(s.starts_at).toDateString() === d.toDateString())

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" icon={<ChevronRight className="size-4 ltr:rotate-180" />} onClick={() => setStart(new Date(start.getTime() - 7 * 864e5))} />
          <span className="font-semibold">{fmtDate(start, lang)} — {fmtDate(new Date(end.getTime() - 1), lang)}</span>
          <Button size="sm" variant="outline" icon={<ChevronLeft className="size-4 ltr:rotate-180" />} onClick={() => setStart(new Date(start.getTime() + 7 * 864e5))} />
        </div>
        <div className="flex items-center gap-3">
          {conflicts.size > 0 && <Badge tone="danger"><AlertTriangle className="size-3.5" />{conflicts.size} conflict</Badge>}
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => { const d = new Date(); d.setHours(9, 0, 0, 0); setAdd({ profile_id: '', role_label: '', starts_at: toLocalInput(d), ends_at: toLocalInput(new Date(d.getTime() + 8 * 3600e3)), status: 'scheduled' }) }}>{t('add_shift')}</Button>
        </div>
      </div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[900px] text-sm">
          <thead><tr className="bg-blush-50 text-xs text-ink-500">
            <th className="w-48 px-4 py-3 text-start font-medium">{t('staff_member')}</th>
            {days.map((d) => <th key={d.toISOString()} className={cx('px-2 py-3 text-center font-medium', d.toDateString() === new Date().toDateString() && 'text-copper-700')}>{d.toLocaleDateString(loc, { weekday: 'short', day: 'numeric' })}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-ink-100">
            <tr className="bg-blush-50/50">
              <td className="px-4 py-2 font-medium text-copper-700">{t('open_shifts')} <span className="num">({openShifts.length})</span></td>
              {days.map((d) => <td key={d.toISOString()} className="px-1 py-1.5 align-top">{cell(null, d).map((s) => <ShiftChip key={s.id} s={s} open />)}</td>)}
            </tr>
            {shifts.loading ? <tr><td colSpan={8}><SkeletonRows n={4} /></td></tr> : (people.data || []).map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2"><div className="font-medium">{p.full_name}</div><div className="text-xs text-ink-400">{t(`role_${p.role}`)}</div></td>
                {days.map((d) => <td key={d.toISOString()} className="px-1 py-1.5 align-top">{cell(p.id, d).map((s) => <ShiftChip key={s.id} s={s} conflict={conflicts.has(s.id)} />)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {add && (
        <Modal open onClose={() => setAdd(null)} title={t('add_shift')} footer={<Button onClick={async () => {
          const { error } = await supabase.from('shifts').insert({ profile_id: add.profile_id || null, role_label: add.role_label || 'shift', starts_at: new Date(add.starts_at).toISOString(), ends_at: new Date(add.ends_at).toISOString(), status: add.profile_id ? 'scheduled' : 'open' })
          if (error) return toast.error(error.message)
          setAdd(null); shifts.refetch(); toast.success(t('saved'))
        }}>{t('save')}</Button>}>
          <div className="space-y-4">
            <Field label={t('staff_member')} hint={t('unassigned') + ' → ' + t('open_shifts')}><Select value={add.profile_id} onChange={(e) => setAdd({ ...add, profile_id: e.target.value })}><option value="">{t('unassigned')}</option>{(people.data || []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
            <Field label={t('role')}><Input value={add.role_label} onChange={(e) => setAdd({ ...add, role_label: e.target.value })} placeholder="نادل، طاهٍ…" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('starts_at')}><Input type="datetime-local" value={add.starts_at} onChange={(e) => setAdd({ ...add, starts_at: e.target.value })} /></Field>
              <Field label="End"><Input type="datetime-local" value={add.ends_at} onChange={(e) => setAdd({ ...add, ends_at: e.target.value })} /></Field>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  )
}

function ShiftChip({ s, open, conflict }: { s: any; open?: boolean; conflict?: boolean }) {
  const { lang } = useI18n()
  return (
    <div className={cx('mb-1 rounded-lg px-2 py-1.5 text-[11px] leading-tight', conflict ? 'bg-danger-100 text-danger-600 ring-1 ring-danger-600' : open ? 'border border-dashed border-copper-400 bg-white text-copper-800' : s.event_id ? 'bg-ink-900 text-white' : 'bg-blush-100 text-copper-800')}>
      <div className="font-medium num">{fmtTime(s.starts_at, lang)}–{fmtTime(s.ends_at, lang)}</div>
      <div className="truncate opacity-75">{s.events?.title || s.role_label}</div>
    </div>
  )
}

function Timesheets() {
  const { t, lang } = useI18n()
  const data = useQuery<any[]>(() => supabase.from('time_entries').select('*, profiles!time_entries_profile_id_fkey(full_name, role, hourly_rate)').order('clock_in', { ascending: false }).limit(200))
  const approve = async (id: string) => { const { data: u } = await supabase.auth.getUser(); await supabase.from('time_entries').update({ approved: true, approved_by: u.user?.id }).eq('id', id); data.refetch() }
  const hrs = (e: any) => e.clock_out ? (new Date(e.clock_out).getTime() - new Date(e.clock_in).getTime()) / 3600e3 : 0
  const pending = (data.data || []).filter((e) => !e.approved && e.clock_out)
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
        <div className="text-sm text-ink-500">{pending.length} {t('approve')}…</div>
        {pending.length > 0 && <Button size="sm" variant="success" icon={<Check className="size-4" />} onClick={async () => { for (const e of pending) await approve(e.id); toast.success(t('done')) }}>{t('approve')} ({pending.length})</Button>}
      </div>
      {data.loading ? <SkeletonRows /> : (
        <Table head={[t('staff_member'), t('date'), t('clock_in'), t('clock_out'), t('hours'), 'GPS', t('status')]}>
          {(data.data || []).map((e) => (
            <tr key={e.id}>
              <Td><div className="font-medium">{e.profiles?.full_name}</div><div className="text-xs text-ink-400">{t(`role_${e.profiles?.role}`)}</div></Td>
              <Td className="text-ink-500">{fmtDate(e.clock_in, lang)}</Td>
              <Td className="num">{fmtTime(e.clock_in, lang)}</Td>
              <Td className="num">{e.clock_out ? fmtTime(e.clock_out, lang) : <Badge tone="success" dot>{t('live')}</Badge>}</Td>
              <Td className="num font-medium">{num(hrs(e), lang, 2)}</Td>
              <Td>{e.in_lat ? <a className="inline-flex items-center gap-1 text-xs text-copper-700 hover:underline" target="_blank" href={`https://maps.google.com/?q=${e.in_lat},${e.in_lng}`}><MapPin className="size-3.5" />{Number(e.in_lat).toFixed(3)}, {Number(e.in_lng).toFixed(3)}</a> : '—'}</Td>
              <Td>{e.approved ? <Badge tone="success">{t('approved')}</Badge> : e.clock_out ? <Button size="sm" variant="outline" onClick={() => approve(e.id)}>{t('approve')}</Button> : null}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function TasksAdmin() {
  const { t, lang } = useI18n()
  const [add, setAdd] = useState<any>(null)
  const data = useQuery<any[]>(() => supabase.from('tasks').select('*, profiles!tasks_assignee_id_fkey(full_name), events(title)').order('due_at'))
  const people = useQuery<any[]>(() => supabase.from('profiles').select('id, full_name').neq('role', 'customer'))
  useRealtime(['tasks'], () => data.refetch(), 'tasks')
  return (
    <>
      <div className="mb-4"><Button icon={<Plus className="size-4" />} onClick={() => setAdd({ title: '', assignee_id: '', due_at: toLocalInput(new Date(Date.now() + 864e5)), items: '' })}>{t('new_task')}</Button></div>
      <div className="grid gap-4 md:grid-cols-3">
        {(['todo', 'in_progress', 'done'] as const).map((s) => (
          <div key={s} className="rounded-2xl bg-ink-100/60 p-3">
            <div className="mb-3 px-1 text-sm font-semibold"><Badge tone={statusTone(s)} dot>{t(s === 'done' ? 'task_done' : s)}</Badge></div>
            <div className="space-y-3">
              {(data.data || []).filter((x) => x.status === s).map((x) => {
                const done = x.checklist.filter((c: any) => c.done).length
                return (
                  <Card key={x.id} className="p-4">
                    <div className="font-medium">{x.title}</div>
                    <div className="mt-1 text-xs text-ink-500">{x.profiles?.full_name || t('unassigned')} · {fmtDate(x.due_at, lang)}</div>
                    {x.checklist.length > 0 && <div className="mt-3 flex items-center gap-2"><Progress value={(done / x.checklist.length) * 100} tone={s === 'done' ? 'success' : 'copper'} /><span className="text-xs num text-ink-500">{done}/{x.checklist.length}</span></div>}
                  </Card>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      {add && (
        <Modal open onClose={() => setAdd(null)} title={t('new_task')} footer={<Button onClick={async () => {
          const { error } = await supabase.from('tasks').insert({ title: add.title, assignee_id: add.assignee_id || null, due_at: new Date(add.due_at).toISOString(), checklist: add.items.split('\n').map((l: string) => l.trim()).filter(Boolean).map((label: string) => ({ label, done: false })) })
          if (error) return toast.error(error.message)
          setAdd(null); data.refetch()
        }}>{t('save')}</Button>}>
          <div className="space-y-4">
            <Field label={t('name')}><Input value={add.title} onChange={(e) => setAdd({ ...add, title: e.target.value })} /></Field>
            <Field label={t('assignee')}><Select value={add.assignee_id} onChange={(e) => setAdd({ ...add, assignee_id: e.target.value })}><option value="">—</option>{(people.data || []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
            <Field label={t('due')}><Input type="datetime-local" value={add.due_at} onChange={(e) => setAdd({ ...add, due_at: e.target.value })} /></Field>
            <Field label={t('checklist')} hint="One item per line / بند في كل سطر"><Textarea rows={5} value={add.items} onChange={(e) => setAdd({ ...add, items: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  )
}

function AnnouncementsAdmin() {
  const { t, lang } = useI18n()
  const [f, setF] = useState({ title: '', body: '', pinned: false })
  const data = useQuery<any[]>(() => supabase.from('announcements').select('*, announcement_reads(profile_id), profiles(full_name)').order('created_at', { ascending: false }))
  const [total, setTotal] = useState(0)
  useEffect(() => { supabase.from('profiles').select('id', { count: 'exact', head: true }).neq('role', 'customer').then((r) => setTotal(r.count || 0)) }, [])
  const publish = async () => {
    const { error } = await supabase.from('announcements').insert(f)
    if (error) return toast.error(error.message)
    setF({ title: '', body: '', pinned: false }); data.refetch(); toast.success(t('done'))
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <Card className="h-fit p-5">
        <h3 className="mb-4 flex items-center gap-2 font-semibold"><Megaphone className="size-4 text-copper-600" />{t('new_announcement')}</h3>
        <div className="space-y-3">
          <Input placeholder={t('name')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <Textarea rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
          <label className="flex items-center gap-2 text-sm"><Toggle checked={f.pinned} onChange={(v) => setF({ ...f, pinned: v })} /><Pin className="size-4" /></label>
          <Button className="w-full" disabled={!f.title || !f.body} onClick={publish}>{t('publish')}</Button>
        </div>
      </Card>
      <div className="space-y-3">
        {(data.data || []).map((a) => (
          <Card key={a.id} className="p-5">
            <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-2 font-semibold">{a.pinned && <Pin className="size-4 text-copper-600" />}{a.title}</div><span className="text-xs text-ink-400">{fmtDate(a.created_at, lang)}</span></div>
            <p className="mt-2 text-sm text-ink-600">{a.body}</p>
            <div className="mt-3 flex items-center gap-3"><Progress value={(a.announcement_reads.length / Math.max(1, total)) * 100} tone="success" /><span className="shrink-0 text-xs text-ink-500">{t('read_by')} <span className="num">{a.announcement_reads.length}/{total}</span></span></div>
          </Card>
        ))}
        {data.data?.length === 0 && <Empty />}
      </div>
    </div>
  )
}

const STAFF_ROLES = ['admin', 'manager', 'caterer', 'chef', 'waiter', 'storekeeper', 'staff'] as const

/** Accounts: one account per person, any staff role. Guests never get accounts — they use the table web link. */
function People() {
  const { t, lang } = useI18n()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [q, setQ] = useState('')
  const [role, setRole] = useState<string>('')
  const [edit, setEdit] = useState<any>(null)
  const [create, setCreate] = useState<any>(null)
  const data = useQuery<any[]>(() => supabase.from('profiles').select('*, terminals(code, name_ar, name_en)').neq('role', 'customer').order('role').order('full_name'))
  const terms = useQuery<any[]>(() => supabase.from('terminals').select('id, code, name_ar, name_en').eq('active', true).order('code'))
  const list = (data.data || []).filter((p) => (!role || p.role === role) && (!q || `${p.full_name} ${p.phone || ''} ${p.job_title || ''}`.toLowerCase().includes(q.toLowerCase())))
  const counts = STAFF_ROLES.map((r) => [r, (data.data || []).filter((p) => p.role === r).length] as const)
  const tname = (x: any) => (x ? (lang === 'en' ? x.name_en : x.name_ar) || x.code : '—')
  const save = async () => {
    const { error } = await supabase.rpc('admin_update_user', { p_id: edit.id, p_role: edit.role, p_terminal: edit.terminal_id || null, p_active: edit.active })
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('saved')); setEdit(null); data.refetch()
  }
  const add = async () => {
    const { error } = await supabase.rpc('admin_create_user', { p_name: create.name, p_email: create.email, p_phone: create.phone || null, p_password: create.password,
      p_role: create.role, p_terminal: create.terminal_id || null, p_job: create.job || null })
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('account_created')); setCreate(null); data.refetch()
  }
  const needsTerminal = (r: string) => ['manager', 'waiter', 'chef'].includes(r)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setRole('')} className={cx('press rounded-full px-3.5 py-1.5 text-sm font-medium', !role ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 shadow-sm')}>{t('all')} · {(data.data || []).length}</button>
        {counts.map(([r, n]) => (
          <button key={r} onClick={() => setRole(r)} className={cx('press rounded-full px-3.5 py-1.5 text-sm font-medium', role === r ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 shadow-sm')}>{t(`role_${r}`)} · {n}</button>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 p-4">
          <div className="min-w-0 flex-1"><div className="font-semibold">{t('accounts')}</div><div className="text-xs text-ink-500">{t('accounts_hint')}</div></div>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="h-9 w-56" />
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setCreate({ name: '', email: '', phone: '', password: '', role: isAdmin ? 'waiter' : 'waiter', terminal_id: '', job: '' })}>{t('add_account')}</Button>
        </div>
        {data.loading ? <SkeletonRows /> : (
          <Table head={[t('name'), t('role'), t('terminal'), t('phone'), t('status'), '']}>
            {list.map((p) => (
              <tr key={p.id} className={cx(!p.active && 'opacity-55')}>
                <Td><div className="flex items-center gap-3"><div className="grid size-9 place-items-center rounded-full brand-gradient text-sm text-white">{initials(p.full_name)}</div><div><div className="font-medium">{p.full_name}</div><div className="text-xs text-ink-400">{p.job_title}</div></div></div></Td>
                <Td><Badge tone="neutral">{t(`role_${p.role}`)}</Badge></Td>
                <Td className="text-sm">{tname(p.terminals)}</Td>
                <Td className="text-ink-500"><span dir="ltr">{p.phone || '—'}</span></Td>
                <Td><Badge tone={p.active ? 'success' : 'neutral'}>{p.active ? t('active') : t('inactive')}</Badge></Td>
                <Td className="text-end"><Button size="sm" variant="ghost" onClick={() => setEdit({ ...p, terminal_id: p.terminal_id || '' })}>{t('edit')}</Button></Td>
              </tr>
            ))}
          </Table>
        )}
        {!data.loading && list.length === 0 && <Empty />}
      </Card>

      <Modal open={!!create} onClose={() => setCreate(null)} title={t('add_account')}
        footer={<><Button variant="ghost" onClick={() => setCreate(null)}>{t('cancel')}</Button><Button onClick={add} disabled={!create?.name || !create?.email || (create?.password || '').length < 8 || (needsTerminal(create?.role) && create.role !== 'chef' && !create?.terminal_id)}>{t('create')}</Button></>}>
        {create && <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('full_name')}><Input value={create.name} onChange={(e) => setCreate({ ...create, name: e.target.value })} /></Field>
          <Field label={t('job_title')}><Input value={create.job} onChange={(e) => setCreate({ ...create, job: e.target.value })} /></Field>
          <Field label={t('email')}><Input dir="ltr" type="email" value={create.email} onChange={(e) => setCreate({ ...create, email: e.target.value })} /></Field>
          <Field label={t('phone')}><Input dir="ltr" value={create.phone} onChange={(e) => setCreate({ ...create, phone: e.target.value })} placeholder="05xxxxxxxx" /></Field>
          <Field label={t('role')}><Select value={create.role} onChange={(e) => setCreate({ ...create, role: e.target.value })}>
            {(isAdmin ? STAFF_ROLES : (['waiter', 'chef', 'staff'] as const)).map((r) => <option key={r} value={r}>{t(`role_${r}`)}</option>)}</Select></Field>
          <Field label={t('terminal')}><Select value={create.terminal_id} onChange={(e) => setCreate({ ...create, terminal_id: e.target.value })}>
            <option value="">{needsTerminal(create.role) ? t('choose') : t('all_terminals')}</option>{(terms.data || []).map((x) => <option key={x.id} value={x.id}>{tname(x)}</option>)}</Select></Field>
          <Field label={t('temp_password')} hint={t('temp_password_hint')}><Input dir="ltr" type="text" value={create.password} onChange={(e) => setCreate({ ...create, password: e.target.value })} /></Field>
        </div>}
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.full_name}
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>{t('cancel')}</Button><Button onClick={save}>{t('save')}</Button></>}>
        {edit && <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('role')}><Select value={edit.role} disabled={!isAdmin} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>{STAFF_ROLES.map((r) => <option key={r} value={r}>{t(`role_${r}`)}</option>)}</Select></Field>
          <Field label={t('terminal')}><Select value={edit.terminal_id} disabled={!isAdmin} onChange={(e) => setEdit({ ...edit, terminal_id: e.target.value })}>
            <option value="">{t('all_terminals')}</option>{(terms.data || []).map((x) => <option key={x.id} value={x.id}>{tname(x)}</option>)}</Select></Field>
          <div className="flex items-center justify-between rounded-2xl bg-ink-50 px-4 py-3 sm:col-span-2"><span className="text-sm font-medium">{t('account_active')}</span><Toggle checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} /></div>
        </div>}
      </Modal>
    </div>
  )
}
