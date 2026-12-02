import { useState } from 'react'
import { toast } from 'sonner'
import { Plus, Wand2, Send, PackageCheck, Trash2, Star, Phone, Mail } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { money, num, fmtDate } from '../../lib/format'
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, SkeletonRows, Table, Tabs, Td, Textarea, statusTone } from '../../components/ui'

export default function Purchasing() {
  const { t } = useI18n()
  const [tab, setTab] = useState<'po' | 'sup'>('po')
  return (
    <div>
      <PageHeader title={t('nav_purchasing')} actions={<Tabs value={tab} onChange={setTab} items={[{ value: 'po', label: t('purchase_orders') }, { value: 'sup', label: t('suppliers') }]} />} />
      {tab === 'po' ? <POs /> : <Suppliers />}
    </div>
  )
}

function POs() {
  const { t, lang } = useI18n()
  const [sel, setSel] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const data = useQuery<any[]>(() => supabase.from('purchase_orders').select('*, suppliers(name), purchase_order_lines(count)').order('created_at', { ascending: false }))
  const auto = async () => {
    const { data: n, error } = await supabase.rpc('auto_reorder')
    if (error) return toast.error(t(errKey(error)))
    toast.success(`${t('auto_reorder_done')}: ${n}`); data.refetch()
  }
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button icon={<Wand2 className="size-4" />} onClick={auto}>{t('auto_reorder')}</Button>
        <Button variant="outline" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>{t('new_po')}</Button>
      </div>
      <Card>
        {data.loading ? <SkeletonRows /> : (data.data || []).length === 0 ? <Empty /> : (
          <Table head={['#', t('supplier'), t('date'), t('expected'), t('items'), t('total'), t('status'), t('notes')]}>
            {data.data!.map((p) => (
              <tr key={p.id} className="cursor-pointer hover:bg-blush-50" onClick={() => setSel(p.id)}>
                <Td className="font-medium num">{p.number}</Td><Td>{p.suppliers?.name}</Td><Td className="text-ink-500">{fmtDate(p.created_at, lang)}</Td>
                <Td className="text-ink-500">{fmtDate(p.expected_date, lang)}</Td><Td className="num">{p.purchase_order_lines?.[0]?.count}</Td>
                <Td className="font-medium num">{money(p.total, lang)}</Td><Td><Badge tone={statusTone(p.status)}>{t(`po_${p.status}`)}</Badge></Td>
                <Td className="max-w-56 truncate text-xs text-ink-500">{p.notes}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {sel && <PODetail id={sel} onClose={() => { setSel(null); data.refetch() }} />}
      {creating && <NewPO onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); data.refetch(); setSel(id) }} />}
    </>
  )
}

function NewPO({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const { t } = useI18n()
  const sups = useQuery<any[]>(() => supabase.from('suppliers').select('id, name').eq('active', true))
  const [f, setF] = useState({ supplier_id: '', expected_date: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), notes: '' })
  const save = async () => {
    const { data, error } = await supabase.from('purchase_orders').insert(f).select().single()
    if (error) return toast.error(error.message)
    onSaved(data.id)
  }
  return (
    <Modal open onClose={onClose} title={t('new_po')} footer={<Button disabled={!f.supplier_id} onClick={save}>{t('save')}</Button>}>
      <div className="space-y-4">
        <Field label={t('supplier')}><Select value={f.supplier_id} onChange={(e) => setF({ ...f, supplier_id: e.target.value })}><option value="">—</option>{(sups.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label={t('expected')}><Input type="date" value={f.expected_date} onChange={(e) => setF({ ...f, expected_date: e.target.value })} /></Field>
        <Field label={t('notes')}><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}

function PODetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, lang, pick } = useI18n()
  const po = useQuery<any>(() => supabase.from('purchase_orders').select('*, suppliers(*), purchase_order_lines(*, inventory_items(name_ar, name_en, unit, sku))').eq('id', id).single())
  const inv = useQuery<any[]>(() => supabase.from('inventory_items').select('id, name_ar, name_en, unit, unit_cost').eq('active', true).order('name_ar'))
  const [line, setLine] = useState({ item_id: '', qty: '', unit_cost: '' })
  const [recv, setRecv] = useState<Record<string, { qty: string; batch_no: string; expiry_date: string }>>({})
  const [busy, setBusy] = useState(false)
  const p = po.data
  if (!p) return <Modal open onClose={onClose} title="…"><SkeletonRows /></Modal>
  const editable = p.status === 'draft'
  const receivable = ['sent', 'partially_received'].includes(p.status)
  const addLine = async () => {
    if (!line.item_id || !line.qty) return
    await supabase.from('purchase_order_lines').insert({ po_id: id, item_id: line.item_id, qty: +line.qty, unit_cost: +line.unit_cost || 0 })
    setLine({ item_id: '', qty: '', unit_cost: '' }); po.refetch()
  }
  const receive = async () => {
    setBusy(true)
    const lines = p.purchase_order_lines.map((l: any) => ({ line_id: l.id, qty: recv[l.id]?.qty ?? String(Number(l.qty) - Number(l.received_qty)), batch_no: recv[l.id]?.batch_no || null, expiry_date: recv[l.id]?.expiry_date || null }))
    const { error } = await supabase.rpc('receive_po', { p_po: id, p_lines: lines })
    setBusy(false)
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('done')); onClose()
  }
  return (
    <Modal open onClose={onClose} wide title={<span className="num">{p.number} · {p.suppliers.name}</span>}
      footer={<>
        {editable && <Button variant="ghost" className="me-auto text-danger-600" onClick={async () => { await supabase.from('purchase_orders').update({ status: 'cancelled' }).eq('id', id); onClose() }}>{t('cancel')}</Button>}
        {editable && <Button icon={<Send className="size-4 flip-rtl" />} disabled={!p.purchase_order_lines.length} onClick={async () => { await supabase.from('purchase_orders').update({ status: 'sent' }).eq('id', id); toast.success(t('done')); po.refetch() }}>{t('send_quote')}</Button>}
        {receivable && <Button variant="success" loading={busy} icon={<PackageCheck className="size-4" />} onClick={receive}>{t('receive')}</Button>}
      </>}>
      <div className="mb-4 flex flex-wrap gap-2"><Badge tone={statusTone(p.status)}>{t(`po_${p.status}`)}</Badge><Badge>{t('expected')}: {fmtDate(p.expected_date, lang)}</Badge>{p.notes && <Badge tone="copper">{p.notes}</Badge>}</div>
      <Table head={[t('item'), t('qty'), t('unit_cost'), t('total'), t('received'), receivable ? t('receive') : '', receivable ? t('batch') : '', receivable ? t('expiry') : '', '']}>
        {p.purchase_order_lines.map((l: any) => (
          <tr key={l.id}>
            <Td className="font-medium">{pick(l.inventory_items, 'name')}</Td>
            <Td className="num">{num(l.qty, lang, 2)} {l.inventory_items.unit}</Td><Td className="num">{money(l.unit_cost, lang)}</Td><Td className="num">{money(l.qty * l.unit_cost, lang)}</Td>
            <Td className="num">{num(l.received_qty, lang, 2)}</Td>
            <Td>{receivable && <Input type="number" className="h-9 w-24" defaultValue={Number(l.qty) - Number(l.received_qty)} onChange={(e) => setRecv({ ...recv, [l.id]: { ...(recv[l.id] || { batch_no: '', expiry_date: '' }), qty: e.target.value } })} />}</Td>
            <Td>{receivable && <Input className="h-9 w-24" onChange={(e) => setRecv({ ...recv, [l.id]: { ...(recv[l.id] || { qty: String(Number(l.qty) - Number(l.received_qty)), expiry_date: '' }), batch_no: e.target.value } })} />}</Td>
            <Td>{receivable && <Input type="date" className="h-9 w-36" onChange={(e) => setRecv({ ...recv, [l.id]: { ...(recv[l.id] || { qty: String(Number(l.qty) - Number(l.received_qty)), batch_no: '' }), expiry_date: e.target.value } })} />}</Td>
            <Td>{editable && <button className="text-ink-300 hover:text-danger-600" onClick={async () => { await supabase.from('purchase_order_lines').delete().eq('id', l.id); po.refetch() }}><Trash2 className="size-4" /></button>}</Td>
          </tr>
        ))}
      </Table>
      {editable && (
        <div className="mt-4 grid grid-cols-[1fr_110px_120px_auto] gap-2 rounded-2xl bg-blush-50 p-3">
          <Select value={line.item_id} onChange={(e) => { const i = inv.data?.find((x) => x.id === e.target.value); setLine({ ...line, item_id: e.target.value, unit_cost: i ? String(i.unit_cost) : '' }) }}><option value="">{t('item')}…</option>{(inv.data || []).map((i) => <option key={i.id} value={i.id}>{pick(i, 'name')} ({i.unit})</option>)}</Select>
          <Input type="number" placeholder={t('qty')} value={line.qty} onChange={(e) => setLine({ ...line, qty: e.target.value })} />
          <Input type="number" placeholder={t('unit_cost')} value={line.unit_cost} onChange={(e) => setLine({ ...line, unit_cost: e.target.value })} />
          <Button icon={<Plus className="size-4" />} onClick={addLine}>{t('add_line')}</Button>
        </div>
      )}
      <div className="mt-4 text-end text-lg font-semibold num">{t('total')}: {money(p.total, lang)}</div>
    </Modal>
  )
}

function Suppliers() {
  const { t } = useI18n()
  const [edit, setEdit] = useState<any>(null)
  const data = useQuery<any[]>(() => supabase.from('suppliers').select('*, inventory_items(count)').order('name'))
  const save = async () => {
    const row = { name: edit.name, contact_person: edit.contact_person, phone: edit.phone, email: edit.email, vat_number: edit.vat_number, payment_terms: edit.payment_terms, rating: +edit.rating || 4 }
    const r = edit.id ? await supabase.from('suppliers').update(row).eq('id', edit.id) : await supabase.from('suppliers').insert(row)
    if (r.error) return toast.error(r.error.message)
    setEdit(null); data.refetch(); toast.success(t('saved'))
  }
  return (
    <>
      <div className="mb-4"><Button icon={<Plus className="size-4" />} onClick={() => setEdit({ name: '', rating: 4, payment_terms: '30 يوم' })}>{t('add')}</Button></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(data.data || []).map((s) => (
          <Card key={s.id} className="cursor-pointer p-5 transition hover:shadow-[var(--shadow-pop)]" onClick={() => setEdit(s)}>
            <div className="flex items-start justify-between"><div className="font-semibold">{s.name}</div><div className="flex">{Array.from({ length: 5 }).map((_, i) => <Star key={i} className={`size-3.5 ${i < s.rating ? 'fill-copper-500 text-copper-500' : 'text-ink-200'}`} />)}</div></div>
            <div className="mt-1 text-sm text-ink-500">{s.contact_person}</div>
            <div className="mt-3 space-y-1 text-xs text-ink-500"><div className="flex items-center gap-1.5" dir="ltr"><Phone className="size-3.5" />{s.phone}</div><div className="flex items-center gap-1.5"><Mail className="size-3.5" />{s.email}</div></div>
            <div className="mt-4 flex gap-2"><Badge tone="copper">{s.inventory_items?.[0]?.count} {t('items')}</Badge><Badge>{s.payment_terms}</Badge></div>
          </Card>
        ))}
      </div>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? t('edit') : t('add')} footer={<Button onClick={save}>{t('save')}</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            {[['name', 'name'], ['contact_person', 'full_name'], ['phone', 'phone'], ['email', 'email'], ['vat_number', 'vat_no'], ['payment_terms', 'notes']].map(([k, l]) => (
              <Field key={k} label={t(l)}><Input value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>
            ))}
            <Field label="Rating"><Input type="number" min={1} max={5} value={edit.rating} onChange={(e) => setEdit({ ...edit, rating: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  )
}
