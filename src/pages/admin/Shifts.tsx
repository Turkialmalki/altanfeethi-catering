import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Pencil, Trash2, UserPlus, ChevronLeft, ChevronRight, AlertTriangle, Clock, Layers } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery, useRealtime, useNow } from '../../lib/hooks'
import { initials } from '../../lib/format'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Toggle, cx } from '../../components/ui'

const TZ = 'Asia/Riyadh'
const dayStart = (d: Date) => new Date(`${d.toLocaleDateString('en-CA', { timeZone: TZ })}T00:00:00+03:00`)
const hm = (iso: string, lang: string) => new Date(iso).toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ })
const toIso = (date: string, time: string) => new Date(`${date}T${time}:00+03:00`).toISOString()

/** Catering Portal: waiters and their shifts per zone (assignment follows the shift). */
export default function Shifts() {
  const { t } = useI18n()
  const [tab, setTab] = useState<'coverage' | 'shifts' | 'waiters'>('coverage')
  return (
    <div>
      <PageHeader title={t('nav_shifts')} sub={t('shifts_sub')} actions={<Tabs value={tab} onChange={setTab} items={[{ value: 'coverage', label: t('coverage') }, { value: 'shifts', label: t('shifts') }, { value: 'waiters', label: t('waiters') }]} />} />
      {tab === 'waiters' ? <Waiters /> : <ShiftBoard mode={tab} />}
    </div>
  )
}

function useStructure() {
  const terms = useQuery<any[]>(() => supabase.from('terminals').select('id, name_ar, name_en').order('code'))
  const lounges = useQuery<any[]>(() => supabase.from('lounges').select('id, terminal_id, name_ar, name_en').order('code'))
  const zones = useQuery<any[]>(() => supabase.from('zones').select('id, lounge_id, name_ar, name_en, sort').order('sort'))
  return { terms: terms.data || [], lounges: lounges.data || [], zones: zones.data || [] }
}

function ShiftBoard({ mode }: { mode: 'coverage' | 'shifts' }) {
  const { t, lang, pick } = useI18n()
  const now = useNow(30000)
  const { lounges, zones } = useStructure()
  const [day, setDay] = useState(() => dayStart(new Date()))
  const from = mode === 'coverage' ? day : day
  const to = new Date(from.getTime() + (mode === 'coverage' ? 1 : 7) * 864e5)
  const waiters = useQuery<any[]>(() => supabase.rpc('portal_waiters'))
  const shifts = useQuery<any[]>(() => supabase.from('shifts').select('id, profile_id, starts_at, ends_at, status, shift_zones!inner(zone_id), profiles!shifts_profile_id_fkey(full_name, active)')
    .lt('starts_at', to.toISOString()).gt('ends_at', from.toISOString()).neq('status', 'cancelled').order('starts_at'), [from.getTime(), mode])
  useRealtime(['shifts', 'shift_zones'], () => shifts.refetch(), 'zshifts')
  const [edit, setEdit] = useState<any>(null)
  const zoneIds = new Set(zones.map((z) => z.id))
  const list = (shifts.data || []).filter((s) => s.shift_zones.some((z: any) => zoneIds.has(z.zone_id)))
  const del = async (id: string) => { const { error } = await supabase.rpc('delete_shift', { p_id: id }); if (error) toast.error(t(errKey(error))); else { toast.success(t('deleted')); shifts.refetch() } }
  const pct = (iso: string) => Math.min(100, Math.max(0, ((new Date(iso).getTime() - from.getTime()) / 864e5) * 100))
  const nowPct = pct(new Date(now).toISOString())

  return (
    <>
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <button onClick={() => setDay(new Date(day.getTime() - 864e5))} className="grid size-9 place-items-center rounded-full border border-ink-200"><ChevronRight className="size-4 ltr:rotate-180" /></button>
        <div className="min-w-40 text-center font-semibold">{day.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ })}{mode === 'shifts' && ' +7'}</div>
        <button onClick={() => setDay(new Date(day.getTime() + 864e5))} className="grid size-9 place-items-center rounded-full border border-ink-200"><ChevronLeft className="size-4 ltr:rotate-180" /></button>
        <Button size="sm" variant="ghost" onClick={() => setDay(dayStart(new Date()))}>{t('today')}</Button>
        <span className="flex-1" />
        <Button icon={<Plus className="size-4" />} onClick={() => setEdit({ date: ymd(day), start: '06:00', end: '14:00', zones: [] })}>{t('new_shift')}</Button>
      </Card>

      {mode === 'coverage' ? (
        <div className="space-y-4">
          {lounges.map((l) => (
            <Card key={l.id} className="overflow-hidden">
              <div className="border-b border-ink-100 px-5 py-3 font-semibold">{pick(l, 'name')}</div>
              <div className="px-5 pb-4 pt-2">
                <div className="relative mb-1 ms-44 flex justify-between text-[10px] text-ink-400 num">{[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => <span key={h}>{String(h).padStart(2, '0')}</span>)}</div>
                {zones.filter((z) => z.lounge_id === l.id).map((z) => {
                  const zs = list.filter((s) => s.shift_zones.some((x: any) => x.zone_id === z.id))
                  const covered = zs.some((s) => new Date(s.starts_at).getTime() <= now && new Date(s.ends_at).getTime() > now)
                  const isToday = ymd(day) === ymd(new Date())
                  return (
                    <div key={z.id} className="flex items-center gap-3 py-2">
                      <div className="w-[10.25rem] shrink-0">
                        <div className="truncate text-sm font-medium">{pick(z, 'name')}</div>
                        {isToday && (covered ? <span className="text-[11px] text-success-600">● {t('covered_now')}</span> : <span className="inline-flex items-center gap-1 text-[11px] text-danger-600"><AlertTriangle className="size-3" />{t('no_waiter_on_shift')}</span>)}
                      </div>
                      <div className="relative h-11 flex-1 rounded-xl bg-ink-100/70">
                        {[1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="absolute inset-y-0 border-s border-white" style={{ insetInlineStart: `${(i / 8) * 100}%` }} />)}
                        {zs.map((s) => (
                          <button key={s.id} onClick={() => setEdit({ id: s.id, profile_id: s.profile_id, date: ymd(new Date(s.starts_at)), start: hm(s.starts_at, 'en'), end: hm(s.ends_at, 'en'), zones: s.shift_zones.map((x: any) => x.zone_id) })}
                            className={cx('absolute inset-y-1 flex items-center gap-1.5 overflow-hidden rounded-lg px-2 text-[11px] font-medium text-white shadow-sm', s.profiles?.active === false ? 'bg-ink-400' : 'brand-gradient')}
                            style={{ insetInlineStart: `${pct(s.starts_at)}%`, width: `${Math.max(3, pct(s.ends_at) - pct(s.starts_at))}%` }}>
                            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white/25 text-[9px]">{initials(s.profiles?.full_name || '')}</span><span className="truncate">{s.profiles?.full_name} · {hm(s.starts_at, lang)}–{hm(s.ends_at, lang)}</span>
                          </button>
                        ))}
                        {isToday && <div className="absolute inset-y-[-4px] w-0.5 rounded bg-danger-600" style={{ insetInlineStart: `${nowPct}%` }} />}
                      </div>
                    </div>
                  )
                })}
              </div>
            </Card>
          ))}
          <div className="flex items-center gap-2 text-xs text-ink-500"><Clock className="size-3.5" />{t('routing_rule')}</div>
        </div>
      ) : (
        <Card>
          <Table head={[t('waiter'), t('date'), t('time'), t('zones'), t('status'), '']}>
            {list.map((s) => (
              <tr key={s.id}>
                <Td><div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-full brand-gradient text-xs text-white">{initials(s.profiles?.full_name || '')}</span><span className="font-medium">{s.profiles?.full_name}</span></div></Td>
                <Td className="num">{new Date(s.starts_at).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ })}</Td>
                <Td className="num">{hm(s.starts_at, lang)} – {hm(s.ends_at, lang)}</Td>
                <Td><div className="flex flex-wrap gap-1">{s.shift_zones.map((x: any) => <Badge key={x.zone_id} tone="copper">{pick(zones.find((z) => z.id === x.zone_id), 'name').split('—')[0]}</Badge>)}</div></Td>
                <Td>{new Date(s.starts_at).getTime() <= now && new Date(s.ends_at).getTime() > now ? <Badge tone="success" dot>{t('active_now')}</Badge> : new Date(s.ends_at).getTime() <= now ? <Badge>{t('ended')}</Badge> : <Badge tone="info">{t('st_scheduled')}</Badge>}</Td>
                <Td><div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEdit({ id: s.id, profile_id: s.profile_id, date: ymd(new Date(s.starts_at)), start: hm(s.starts_at, 'en'), end: hm(s.ends_at, 'en'), zones: s.shift_zones.map((x: any) => x.zone_id) })}>{t('edit')}</Button>
                  <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => del(s.id)}>{t('delete')}</Button>
                </div></Td>
              </tr>
            ))}
          </Table>
          {list.length === 0 && <div className="p-10 text-center text-sm text-ink-400">{t('empty')}</div>}
        </Card>
      )}
      <ShiftModal edit={edit} waiters={(waiters.data || []).filter((w) => w.active)} lounges={lounges} zones={zones} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); shifts.refetch() }} />
    </>
  )
}

function ShiftModal({ edit, waiters, lounges, zones, onClose, onSaved }: { edit: any; waiters: any[]; lounges: any[]; zones: any[]; onClose: () => void; onSaved: () => void }) {
  const { t, pick } = useI18n()
  const [f, setF] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setF(edit ? { profile_id: waiters[0]?.id, ...edit } : null) }, [edit]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!edit || !f) return null
  const save = async () => {
    setBusy(true)
    let starts = toIso(f.date, f.start), ends = toIso(f.date, f.end)
    if (ends <= starts) ends = new Date(new Date(ends).getTime() + 864e5).toISOString()
    const { error } = f.id ? await supabase.rpc('update_shift', { p_id: f.id, p_profile: f.profile_id, p_starts: starts, p_ends: ends, p_zones: f.zones })
      : await supabase.rpc('assign_shift', { p_profile: f.profile_id, p_starts: starts, p_ends: ends, p_zones: f.zones })
    setBusy(false)
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('saved')); onSaved()
  }
  return (
    <Modal open onClose={onClose} title={f.id ? t('edit_shift') : t('new_shift')} footer={<Button loading={busy} disabled={!f.profile_id || !f.zones.length} onClick={save}>{t('save')}</Button>}>
      <div className="space-y-4">
        <Field label={t('waiter')}><Select value={f.profile_id || ''} onChange={(e) => setF({ ...f, profile_id: e.target.value })}>{waiters.map((w) => <option key={w.id} value={w.id}>{w.full_name}</option>)}</Select></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label={t('date')}><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label={t('start_time')}><Input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
          <Field label={t('end_time')}><Input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
        </div>
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-600"><Layers className="size-3.5" />{t('zones')}</div>
          {lounges.map((l) => (
            <div key={l.id} className="mb-3">
              <div className="mb-1.5 text-xs text-ink-500">{pick(l, 'name')}</div>
              <div className="flex flex-wrap gap-2">
                {zones.filter((z) => z.lounge_id === l.id).map((z) => {
                  const on = f.zones.includes(z.id)
                  return <button key={z.id} type="button" onClick={() => setF({ ...f, zones: on ? f.zones.filter((x: string) => x !== z.id) : [...f.zones, z.id] })}
                    className={cx('rounded-full border px-3 py-1.5 text-sm transition', on ? 'border-copper-500 bg-copper-500 text-white' : 'border-ink-200 bg-white')}>{pick(z, 'name')}</button>
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

function Waiters() {
  const { t, pick } = useI18n()
  const { terms } = useStructure()
  const w = useQuery<any[]>(() => supabase.rpc('portal_waiters'))
  const [edit, setEdit] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const term = useMemo(() => Object.fromEntries(terms.map((x) => [x.id, x])), [terms])
  const save = async () => {
    setBusy(true)
    const { error } = edit.id
      ? await supabase.rpc('portal_update_waiter', { p_id: edit.id, p_name: edit.full_name, p_phone: edit.phone || null, p_active: edit.active, p_terminal: edit.terminal_id })
      : await supabase.rpc('portal_create_waiter', { p_name: edit.full_name, p_email: edit.email, p_phone: edit.phone || null, p_password: edit.password, p_terminal: edit.terminal_id })
    setBusy(false)
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('saved')); setEdit(null); w.refetch()
  }
  const toggle = async (x: any, v: boolean) => {
    const { error } = await supabase.rpc('portal_update_waiter', { p_id: x.id, p_name: x.full_name, p_phone: x.phone, p_active: v, p_terminal: x.terminal_id })
    if (error) toast.error(t(errKey(error))); else { toast.success(v ? t('activated') : t('deactivated_waiter')); w.refetch() }
  }
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-ink-100 p-4"><div className="text-sm text-ink-500">{t('waiters_hint')}</div><Button icon={<UserPlus className="size-4" />} onClick={() => setEdit({ active: true, terminal_id: terms[0]?.id, password: 'Waiter@2026' })}>{t('add_waiter')}</Button></div>
      <Table head={[t('name'), t('email'), t('phone'), t('terminal'), t('status'), t('active'), '']}>
        {(w.data || []).map((x) => (
          <tr key={x.id} className={cx(!x.active && 'opacity-55')}>
            <Td><div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-full brand-gradient text-xs text-white">{initials(x.full_name)}</span><span className="font-medium">{x.full_name}</span></div></Td>
            <Td className="text-ink-500">{x.email}</Td><Td className="num">{x.phone || '—'}</Td><Td>{pick(term[x.terminal_id], 'name') || '—'}</Td>
            <Td>{x.on_shift ? <Badge tone="success" dot>{t('on_shift')}</Badge> : <Badge>{t('off_shift')}</Badge>}</Td>
            <Td><Toggle checked={x.active} onChange={(v) => toggle(x, v)} /></Td>
            <Td><Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEdit({ ...x })}>{t('edit')}</Button></Td>
          </tr>
        ))}
      </Table>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? t('edit') : t('add_waiter')} footer={<Button loading={busy} onClick={save}>{t('save')}</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('full_name')}><Input value={edit.full_name || ''} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></Field>
            <Field label={t('phone')}><Input value={edit.phone || ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            {!edit.id && <Field label={t('email')}><Input type="email" dir="ltr" value={edit.email || ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>}
            {!edit.id && <Field label={t('password')} hint={t('temp_password_hint')}><Input dir="ltr" value={edit.password || ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>}
            <Field label={t('terminal')}><Select value={edit.terminal_id || ''} onChange={(e) => setEdit({ ...edit, terminal_id: e.target.value })}>{terms.map((x) => <option key={x.id} value={x.id}>{pick(x, 'name')}</option>)}</Select></Field>
            {edit.id && <div className="flex items-center gap-3 pt-6"><Toggle checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} /><span className="text-sm">{t('active')}</span></div>}
          </div>
        </Modal>
      )}
    </Card>
  )
}
