import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowRight, Pencil, FileText, Send, CheckCircle2, Plus, Trash2, Printer, Truck, Users, CalendarDays, MapPin, Package, AlertTriangle, UserPlus } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { money, num, fmtDateTime, hijri, initials } from '../../lib/format'
import { Badge, Button, Card, Empty, Input, Select, SkeletonRows, Table, Td, statusTone } from '../../components/ui'
import { EventForm } from './Events'

export default function EventDetail() {
  const { id } = useParams()
  const { t, lang, pick } = useI18n()
  const [editing, setEditing] = useState(false)
  const ev = useQuery<any>(() => supabase.from('events').select('*, clients(*), venues(*), packages(*)').eq('id', id!).single(), [id])
  const quotes = useQuery<any[]>(() => supabase.from('quotes').select('*, quote_items(*)').eq('event_id', id!).order('created_at'), [id])
  const inv = useQuery<any[]>(() => supabase.from('invoices').select('id, number, total, paid, status').eq('event_id', id!), [id])
  const req = useQuery<any[]>(() => supabase.rpc('event_requirements', { p_event: id }), [id])
  const staff = useQuery<any[]>(() => supabase.from('event_staff').select('profile_id, role_label, profiles(full_name, role)').eq('event_id', id!), [id])
  const people = useQuery<any[]>(() => supabase.from('profiles').select('id, full_name, role').in('role', ['waiter', 'chef', 'staff']).eq('active', true))
  const [addStaff, setAddStaff] = useState('')
  const e = ev.data
  if (ev.loading || !e) return <SkeletonRows n={8} />

  const rpc = async (fn: string, args: any, msg?: string) => {
    const { data, error } = await supabase.rpc(fn, args)
    if (error) { toast.error(t(errKey(error))); return null }
    if (msg) toast.success(msg)
    ev.refetch(); quotes.refetch(); inv.refetch()
    return data
  }
  const shortages = (req.data || []).filter((r) => Number(r.shortage) > 0)
  const totalCost = (req.data || []).reduce((s, r) => s + Number(r.est_cost), 0)

  const createPO = async () => {
    const { data: items } = await supabase.from('inventory_items').select('id, supplier_id, unit_cost').in('id', shortages.map((s) => s.item_id))
    const bySup = new Map<string, any[]>()
    ;(items || []).forEach((i) => { const k = i.supplier_id || 'none'; bySup.set(k, [...(bySup.get(k) || []), i]) })
    let n = 0
    for (const [sup, list] of bySup) {
      if (sup === 'none') continue
      const { data: po, error } = await supabase.from('purchase_orders').insert({ supplier_id: sup, expected_date: new Date(new Date(e.starts_at).getTime() - 2 * 864e5).toISOString().slice(0, 10), notes: `${t('event')}: ${e.title} (${e.number})` }).select().single()
      if (error) { toast.error(error.message); return }
      await supabase.from('purchase_order_lines').insert(list.map((i) => ({ po_id: po.id, item_id: i.id, unit_cost: i.unit_cost, qty: Math.ceil(Number(shortages.find((s) => s.item_id === i.id)!.shortage) * 1.1 * 100) / 100 })))
      n++
    }
    toast.success(`${t('auto_reorder_done')} (${n})`)
  }

  return (
    <div className="space-y-6">
      <Link to="/admin/events" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-copper-700"><ArrowRight className="size-4 ltr:rotate-180" />{t('nav_events')}</Link>
      <div className="hero-dark relative overflow-hidden rounded-3xl p-7 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-white/50 num">{e.number} <Badge tone={statusTone(e.status)}>{t(`ev_${e.status}`)}</Badge></div>
            <h1 className="mt-2 text-3xl font-semibold">{e.title}</h1>
            <div className="mt-1 text-white/60">{e.clients?.name}</div>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/75">
              <span className="flex items-center gap-1.5"><CalendarDays className="size-4 text-copper-400" />{fmtDateTime(e.starts_at, lang)} · {hijri(e.starts_at)}</span>
              <span className="flex items-center gap-1.5"><Users className="size-4 text-copper-400" />{e.guests} {t('guests')}</span>
              <span className="flex items-center gap-1.5"><MapPin className="size-4 text-copper-400" />{e.venues?.name || e.venue_text || '—'}</span>
              {e.packages && <span className="flex items-center gap-1.5"><Package className="size-4 text-copper-400" />{pick(e.packages, 'name')}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/print/beo/${e.id}`} target="_blank"><Button variant="light" icon={<Printer className="size-4" />}>BEO</Button></a>
            <Button variant="light" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>{t('edit')}</Button>
          </div>
        </div>
        {e.notes && <div className="glass mt-5 rounded-xl px-4 py-3 text-sm text-white/80">{e.notes}</div>}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Quotes */}
        <Card className="xl:col-span-2">
          <div className="flex items-center justify-between border-b border-ink-100 px-6 py-4">
            <h3 className="flex items-center gap-2 font-semibold"><FileText className="size-4 text-copper-600" />{t('quote')}</h3>
            <Button size="sm" icon={<Plus className="size-4" />} onClick={() => rpc('create_quote_for_event', { p_event: e.id }, t('saved'))}>{t('create_quote')}</Button>
          </div>
          <div className="divide-y divide-ink-100">
            {(quotes.data || []).map((q) => <QuoteBlock key={q.id} q={q} onChange={() => { quotes.refetch(); ev.refetch(); inv.refetch() }} rpc={rpc} />)}
            {quotes.data?.length === 0 && <Empty />}
          </div>
          {(inv.data || []).length > 0 && (
            <div className="border-t border-ink-100 p-5">
              <div className="mb-2 text-sm font-semibold">{t('invoices')}</div>
              {inv.data!.map((i) => (
                <a key={i.id} href={`/print/invoice/${i.id}`} target="_blank" className="flex items-center justify-between rounded-xl bg-blush-50 px-4 py-3 text-sm hover:bg-blush-100">
                  <span className="font-medium num">{i.number}</span><span className="num">{money(i.paid, lang)} / {money(i.total, lang)}</span><Badge tone={statusTone(i.status)}>{t(`inv_${i.status}`)}</Badge>
                </a>
              ))}
            </div>
          )}
        </Card>

        {/* Staff */}
        <Card>
          <div className="border-b border-ink-100 px-6 py-4 font-semibold">{t('assigned_staff')} <span className="text-ink-400 num">({(staff.data || []).length})</span></div>
          <div className="space-y-2 p-4">
            {(staff.data || []).map((s) => (
              <div key={s.profile_id} className="flex items-center gap-3 rounded-xl bg-blush-50 px-3 py-2">
                <div className="grid size-9 place-items-center rounded-full brand-gradient text-sm text-white">{initials(s.profiles.full_name)}</div>
                <div className="flex-1 text-sm"><div className="font-medium">{s.profiles.full_name}</div><div className="text-xs text-ink-500">{t(`role_${s.profiles.role}`)}</div></div>
                <button className="text-ink-300 hover:text-danger-600" onClick={async () => { await supabase.from('event_staff').delete().eq('event_id', e.id).eq('profile_id', s.profile_id); staff.refetch() }}><Trash2 className="size-4" /></button>
              </div>
            ))}
            <div className="flex gap-2 pt-2">
              <Select value={addStaff} onChange={(x) => setAddStaff(x.target.value)} className="h-10"><option value="">{t('staff_member')}…</option>{(people.data || []).filter((p) => !(staff.data || []).some((s) => s.profile_id === p.id)).map((p) => <option key={p.id} value={p.id}>{p.full_name} — {t(`role_${p.role}`)}</option>)}</Select>
              <Button size="md" icon={<UserPlus className="size-4" />} disabled={!addStaff} onClick={async () => {
                const p = people.data!.find((x) => x.id === addStaff)!
                await supabase.from('event_staff').insert({ event_id: e.id, profile_id: addStaff, role_label: t(`role_${p.role}`) })
                await supabase.from('shifts').insert({ event_id: e.id, profile_id: addStaff, role_label: t(`role_${p.role}`), starts_at: new Date(new Date(e.starts_at).getTime() - 3 * 3600e3).toISOString(), ends_at: new Date(new Date(e.ends_at || new Date(e.starts_at).getTime() + 4 * 3600e3).getTime() + 3600e3).toISOString() })
                setAddStaff(''); staff.refetch(); toast.success(t('saved'))
              }} />
            </div>
          </div>
        </Card>
      </div>

      {/* Requirements */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-6 py-4">
          <div>
            <h3 className="font-semibold">{t('requirements')}</h3>
            <div className="text-xs text-ink-500">{t('est_cost')}: <span className="num font-medium text-ink-800">{money(totalCost, lang)}</span>{shortages.length > 0 && <span className="ms-3 inline-flex items-center gap-1 text-danger-600"><AlertTriangle className="size-3.5" />{shortages.length} {t('shortage')}</span>}</div>
          </div>
          {shortages.length > 0 && <Button variant="dark" icon={<Truck className="size-4" />} onClick={createPO}>{t('create_po_shortage')}</Button>}
        </div>
        {req.loading ? <SkeletonRows n={4} /> : (req.data || []).length === 0 ? <Empty text={e.package_id ? t('empty') : t('package') + ' —'} /> : (
          <Table head={[t('ingredient'), t('required'), t('on_hand'), t('shortage'), t('est_cost')]}>
            {req.data!.map((r) => (
              <tr key={r.item_id}>
                <Td className="font-medium">{pick(r, 'name')} <span className="text-xs text-ink-400">{r.sku}</span></Td>
                <Td className="num">{num(r.required, lang, 2)} {r.unit}</Td>
                <Td className="num">{num(r.on_hand, lang, 2)} {r.unit}</Td>
                <Td>{Number(r.shortage) > 0 ? <Badge tone="danger">{num(r.shortage, lang, 2)} {r.unit}</Badge> : <Badge tone="success">✓</Badge>}</Td>
                <Td className="num">{money(r.est_cost, lang)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {editing && <EventForm event={e} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); ev.refetch(); req.refetch() }} />}
    </div>
  )
}

function QuoteBlock({ q, onChange, rpc }: { q: any; onChange: () => void; rpc: (fn: string, a: any, m?: string) => Promise<any> }) {
  const { t, lang } = useI18n()
  const [line, setLine] = useState({ description: '', qty: 1, unit_price: 0 })
  const editable = q.status === 'draft' || q.status === 'sent'
  const addLine = async () => { if (!line.description) return; await supabase.from('quote_items').insert({ ...line, quote_id: q.id }); setLine({ description: '', qty: 1, unit_price: 0 }); onChange() }
  return (
    <div className="p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="font-semibold num">{q.number}</span><Badge tone={statusTone(q.status)}>{t(`q_${q.status}`)}</Badge>
        <div className="ms-auto flex gap-2">
          {q.status === 'draft' && <Button size="sm" variant="outline" icon={<Send className="size-4 flip-rtl" />} onClick={async () => { await supabase.from('quotes').update({ status: 'sent' }).eq('id', q.id); onChange(); toast.success(t('done')) }}>{t('send_quote')}</Button>}
          {editable && <Button size="sm" variant="success" icon={<CheckCircle2 className="size-4" />} onClick={() => rpc('accept_quote', { p_quote: q.id }, t('quote_accepted'))}>{t('accept_quote')}</Button>}
        </div>
      </div>
      <Table head={[t('description'), t('qty'), t('price'), t('total'), '']}>
        {q.quote_items.map((i: any) => (
          <tr key={i.id}>
            <Td>{i.description}</Td><Td className="num">{i.qty}</Td><Td className="num">{money(i.unit_price, lang)}</Td><Td className="num font-medium">{money(i.line_total, lang)}</Td>
            <Td>{editable && <button className="text-ink-300 hover:text-danger-600" onClick={async () => { await supabase.from('quote_items').delete().eq('id', i.id); onChange() }}><Trash2 className="size-4" /></button>}</Td>
          </tr>
        ))}
      </Table>
      {editable && (
        <div className="mt-3 grid grid-cols-[1fr_80px_120px_auto] gap-2">
          <Input placeholder={t('description')} value={line.description} onChange={(e) => setLine({ ...line, description: e.target.value })} className="h-10" />
          <Input type="number" value={line.qty} onChange={(e) => setLine({ ...line, qty: +e.target.value })} className="h-10" />
          <Input type="number" value={line.unit_price} onChange={(e) => setLine({ ...line, unit_price: +e.target.value })} className="h-10" />
          <Button variant="outline" icon={<Plus className="size-4" />} onClick={addLine} />
        </div>
      )}
      <div className="ms-auto mt-4 max-w-xs space-y-1 text-sm">
        <div className="flex justify-between"><span className="text-ink-500">{t('subtotal')}</span><span className="num">{money(q.subtotal, lang)}</span></div>
        <div className="flex items-center justify-between"><span className="text-ink-500">{t('discount')}</span>
          {editable ? <Input type="number" defaultValue={q.discount} className="h-8 w-28 text-end" onBlur={async (e) => { if (+e.target.value !== +q.discount) { await supabase.from('quotes').update({ discount: +e.target.value }).eq('id', q.id); onChange() } }} /> : <span className="num">{money(q.discount, lang)}</span>}
        </div>
        <div className="flex justify-between"><span className="text-ink-500">{t('vat')}</span><span className="num">{money(q.vat, lang)}</span></div>
        <div className="flex justify-between border-t border-ink-100 pt-1 text-base font-semibold"><span>{t('total')}</span><span className="num text-copper-700">{money(q.total, lang)}</span></div>
      </div>
    </div>
  )
}
