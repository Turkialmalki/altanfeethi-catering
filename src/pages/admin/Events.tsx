import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Plus, Users, MapPin, CalendarDays, Columns3, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery, useRealtime } from '../../lib/hooks'
import { money, fmtDateTime, toLocalInput } from '../../lib/format'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Tabs, Textarea, statusTone, cx } from '../../components/ui'

const PIPE = ['inquiry', 'quoted', 'confirmed', 'in_progress', 'completed'] as const

export default function Events() {
  const { t, lang } = useI18n()
  const nav = useNavigate()
  const [view, setView] = useState<'pipe' | 'cal'>('pipe')
  const [creating, setCreating] = useState(false)
  const ev = useQuery<any[]>(() => supabase.from('events').select('*, clients(name), packages(name_ar, name_en, price_per_person), venues(name), quotes(total, status)').order('starts_at'))
  useRealtime(['events'], () => ev.refetch(), 'events')
  const value = (e: any) => Number(e.quotes?.find((q: any) => q.status === 'accepted')?.total || e.quotes?.[0]?.total || (e.packages?.price_per_person || 0) * e.guests * 1.15)

  return (
    <div>
      <PageHeader title={t('nav_events')} sub={`${(ev.data || []).length} ${t('events')}`}
        actions={<>
          <Tabs value={view} onChange={setView} items={[{ value: 'pipe', label: <span className="flex items-center gap-1.5"><Columns3 className="size-4" />{t('pipeline')}</span> }, { value: 'cal', label: <span className="flex items-center gap-1.5"><CalendarDays className="size-4" />{t('calendar')}</span> }]} />
          <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>{t('new_event')}</Button>
        </>} />
      {view === 'pipe' ? (
        <div className="flex gap-4 overflow-x-auto pb-4 scroll-thin">
          {PIPE.map((s) => {
            const list = (ev.data || []).filter((e) => e.status === s)
            const sum = list.reduce((a, e) => a + value(e), 0)
            return (
              <div key={s} className="w-72 shrink-0">
                <div className="mb-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-sm font-semibold"><Badge tone={statusTone(s)} dot>{t(`ev_${s}`)}</Badge><span className="text-ink-400 num">{list.length}</span></div>
                  <span className="text-xs text-ink-500 num">{money(sum, lang)}</span>
                </div>
                <div className="space-y-3 rounded-2xl bg-ink-100/60 p-2 min-h-40">
                  {list.map((e) => (
                    <Link key={e.id} to={`/admin/events/${e.id}`} className="block rounded-xl bg-white p-4 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-pop)]">
                      <div className="text-[11px] text-ink-400 num">{e.number}</div>
                      <div className="font-medium leading-snug">{e.title}</div>
                      <div className="mt-1 text-xs text-ink-500">{e.clients?.name}</div>
                      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-500">
                        <span className="flex items-center gap-1"><CalendarDays className="size-3.5" />{fmtDateTime(e.starts_at, lang)}</span>
                        <span className="flex items-center gap-1"><Users className="size-3.5" />{e.guests}</span>
                        {e.venues?.name && <span className="flex items-center gap-1"><MapPin className="size-3.5" />{e.venues.name}</span>}
                      </div>
                      <div className="mt-3 border-t border-ink-100 pt-2 text-sm font-semibold text-copper-700 num">{money(value(e), lang)}</div>
                    </Link>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : <Calendar events={ev.data || []} />}
      {creating && <EventForm onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); nav(`/admin/events/${id}`) }} />}
    </div>
  )
}

function Calendar({ events }: { events: any[] }) {
  const { lang, t } = useI18n()
  const [cursor, setCursor] = useState(() => { const d = new Date(); d.setDate(1); return d })
  const days = useMemo(() => {
    const first = new Date(cursor); const start = new Date(first); start.setDate(1 - first.getDay())
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })
  }, [cursor])
  const loc = lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB'
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-lg font-semibold">{cursor.toLocaleDateString(loc, { month: 'long', year: 'numeric' })}</h3>
        <div className="flex gap-1">
          <Button size="sm" variant="outline" icon={<ChevronRight className="size-4 ltr:rotate-180" />} onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} />
          <Button size="sm" variant="outline" onClick={() => { const d = new Date(); d.setDate(1); setCursor(d) }}>{t('today')}</Button>
          <Button size="sm" variant="outline" icon={<ChevronLeft className="size-4 ltr:rotate-180" />} onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} />
        </div>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-ink-100 bg-ink-100 text-sm">
        {days.slice(0, 7).map((d, i) => <div key={i} className="bg-blush-50 px-2 py-2 text-center text-xs font-medium text-ink-500">{d.toLocaleDateString(loc, { weekday: 'short' })}</div>)}
        {days.map((d, i) => {
          const list = events.filter((e) => new Date(e.starts_at).toDateString() === d.toDateString())
          const today = d.toDateString() === new Date().toDateString()
          return (
            <div key={i} className={cx('min-h-28 bg-white p-1.5', d.getMonth() !== cursor.getMonth() && 'bg-ink-100/40 text-ink-300')}>
              <div className={cx('mb-1 grid size-6 place-items-center rounded-full text-xs num', today && 'brand-gradient text-white')}>{d.getDate()}</div>
              {list.map((e) => (
                <Link key={e.id} to={`/admin/events/${e.id}`} className={cx('mb-1 block truncate rounded-md px-1.5 py-1 text-[11px] font-medium', e.status === 'confirmed' ? 'bg-ink-900 text-white' : e.status === 'inquiry' ? 'bg-blush-100 text-copper-800' : 'bg-info-100 text-info-600')}>{e.title}</Link>
              ))}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export function EventForm({ event, onClose, onSaved }: { event?: any; onClose: () => void; onSaved: (id: string) => void }) {
  const { t, pick, lang } = useI18n()
  const clients = useQuery<any[]>(() => supabase.from('clients').select('id, name').order('name'))
  const venues = useQuery<any[]>(() => supabase.from('venues').select('id, name'))
  const pkgs = useQuery<any[]>(() => supabase.from('packages').select('id, name_ar, name_en, price_per_person').eq('active', true))
  const d = new Date(Date.now() + 7 * 864e5); d.setHours(18, 0, 0, 0)
  const [f, setF] = useState(event ? { ...event, starts_at: toLocalInput(new Date(event.starts_at)), ends_at: event.ends_at ? toLocalInput(new Date(event.ends_at)) : '' } :
    { title: '', client_id: '', venue_id: '', starts_at: toLocalInput(d), ends_at: '', guests: 100, package_id: '', service_style: 'buffet', notes: '', status: 'inquiry' })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const row = { title: f.title, client_id: f.client_id || null, venue_id: f.venue_id || null, starts_at: new Date(f.starts_at).toISOString(), ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null, guests: +f.guests, package_id: f.package_id || null, service_style: f.service_style, notes: f.notes, status: f.status }
    const r = event ? await supabase.from('events').update(row).eq('id', event.id).select().single() : await supabase.from('events').insert(row).select().single()
    setBusy(false)
    if (r.error) return toast.error(r.error.message)
    toast.success(t('saved')); onSaved(r.data.id)
  }
  return (
    <Modal open onClose={onClose} wide title={event ? t('edit') : t('new_event')} footer={<><Button variant="outline" onClick={onClose}>{t('cancel')}</Button><Button loading={busy} disabled={!f.title} onClick={save}>{t('save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('event')} className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={t('client')}><Select value={f.client_id || ''} onChange={(e) => setF({ ...f, client_id: e.target.value })}><option value="">—</option>{(clients.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label={t('venue')}><Select value={f.venue_id || ''} onChange={(e) => setF({ ...f, venue_id: e.target.value })}><option value="">—</option>{(venues.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label={t('starts_at')}><Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Field>
        <Field label="End"><Input type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Field>
        <Field label={t('guests')}><Input type="number" value={f.guests} onChange={(e) => setF({ ...f, guests: e.target.value })} /></Field>
        <Field label={t('package')}><Select value={f.package_id || ''} onChange={(e) => setF({ ...f, package_id: e.target.value })}><option value="">—</option>{(pkgs.data || []).map((p) => <option key={p.id} value={p.id}>{pick(p, 'name')} · {money(p.price_per_person, lang)}</option>)}</Select></Field>
        <Field label={t('service_style')}><Select value={f.service_style} onChange={(e) => setF({ ...f, service_style: e.target.value })}><option value="buffet">بوفيه / Buffet</option><option value="plated">على الطاولة / Plated</option><option value="family">سفرة / Family</option><option value="reception">استقبال / Reception</option></Select></Field>
        <Field label={t('status')}><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{['inquiry', 'quoted', 'confirmed', 'in_progress', 'completed', 'cancelled', 'lost'].map((s) => <option key={s} value={s}>{t(`ev_${s}`)}</option>)}</Select></Field>
        <Field label={t('notes')} className="sm:col-span-2"><Textarea value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}
