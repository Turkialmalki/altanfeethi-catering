import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Pencil, ArrowDownToLine, Trash2, SlidersHorizontal, ClipboardCheck, Boxes, AlertTriangle, Wallet, History, PackageX } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { useQuery, useRealtime } from '../../lib/hooks'
import { money, num, fmtDateTime, fmtDate } from '../../lib/format'
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Progress, SearchInput, Select, SkeletonRows, Stat, Table, Tabs, Td, statusTone, cx } from '../../components/ui'

const CATS = ['meat', 'poultry', 'seafood', 'produce', 'dairy', 'dry', 'spices', 'beverages', 'packaging', 'disposables']

export default function Inventory() {
  const { t } = useI18n()
  const [tab, setTab] = useState<'items' | 'moves' | 'counts'>('items')
  return (
    <div>
      <PageHeader title={t('nav_inventory')} actions={<Tabs value={tab} onChange={setTab} items={[{ value: 'items', label: t('stock_items') }, { value: 'moves', label: t('movements') }, { value: 'counts', label: t('stock_counts') }]} />} />
      {tab === 'items' && <Items />}
      {tab === 'moves' && <Movements />}
      {tab === 'counts' && <Counts />}
    </div>
  )
}

function Items() {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  const canManage = ['admin', 'manager', 'storekeeper', 'caterer'].includes(profile!.role)
  const [cat, setCat] = useState('all')
  const [state, setState] = useState('all')
  const [q, setQ] = useState('')
  const [mv, setMv] = useState<{ item: any; type: string } | null>(null)
  const [edit, setEdit] = useState<any>(null)
  const data = useQuery<any[]>(() => supabase.from('v_inventory_status').select('*').eq('active', true).order('name_ar'))
  useRealtime(['inventory_items'], () => data.refetch(), 'inv')
  const rows = useMemo(() => (data.data || []).filter((i) => (cat === 'all' || i.category === cat) && (state === 'all' || (state === 'expiring' ? i.expiry_days_left != null && i.expiry_days_left <= 7 : i.stock_state === state)) && (!q || `${i.name_ar} ${i.name_en} ${i.sku}`.toLowerCase().includes(q.toLowerCase()))), [data.data, cat, state, q])
  const all = data.data || []
  const value = all.reduce((s, i) => s + Number(i.stock_value), 0)

  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t('stock_value')} value={money(value, lang)} icon={<Wallet className="size-5" />} tone="dark" />
        <Stat label={t('stock_items')} value={num(all.length, lang)} icon={<Boxes className="size-5" />} />
        <Stat label={t('s_low')} value={num(all.filter((i) => i.stock_state === 'low').length, lang)} icon={<AlertTriangle className="size-5" />} tone="warning" />
        <Stat label={t('s_out')} value={num(all.filter((i) => i.stock_state === 'out').length, lang)} icon={<PackageX className="size-5" />} tone="danger" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="h-10 w-44 rounded-full"><option value="all">{t('all')} — {t('category')}</option>{CATS.map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}</Select>
        <Tabs value={state} onChange={setState} items={[{ value: 'all', label: t('all') }, { value: 'low', label: t('s_low') }, { value: 'out', label: t('s_out') }, { value: 'ok', label: t('s_ok') }, { value: 'expiring', label: t('dash_expiry'), count: all.filter((i) => i.expiry_days_left != null && i.expiry_days_left <= 7).length }]} />
        <SearchInput value={q} onChange={setQ} className="ms-auto" />
        {canManage && <Button icon={<Plus className="size-4" />} onClick={() => setEdit({ sku: '', name_ar: '', name_en: '', category: 'dry', unit: 'kg', reorder_level: 0, par_level: 0, unit_cost: 0, qty_on_hand: 0 })}>{t('new_item')}</Button>}
      </div>
      <Card>
        {data.loading ? <SkeletonRows /> : rows.length === 0 ? <Empty /> : (
          <Table head={[t('item'), t('category'), t('on_hand'), t('par_level'), t('expiry'), t('unit_cost'), t('stock_value'), t('supplier'), t('status'), '']}>
            {rows.map((i) => {
              const pct = Number(i.par_level) > 0 ? (Number(i.qty_on_hand) / Number(i.par_level)) * 100 : 100
              return (
                <tr key={i.id} className="hover:bg-blush-50">
                  <Td><div className="font-medium">{pick(i, 'name')}</div><div className="text-xs text-ink-400 num">{i.sku} · {pick({ name_ar: i.location_ar, name_en: i.location_en }, 'name')}</div></Td>
                  <Td><Badge>{t(`cat_${i.category}`)}</Badge></Td>
                  <Td className="min-w-36"><div className="mb-1 num font-medium">{num(i.qty_on_hand, lang, 2)} <span className="text-xs text-ink-500">{i.unit}</span></div><Progress value={pct} tone={i.stock_state === 'ok' ? 'success' : i.stock_state === 'low' ? 'warning' : 'danger'} /></Td>
                  <Td className="num text-ink-500">{num(i.par_level, lang)} <span className="text-xs">({t('reorder_level')}: {num(i.reorder_level, lang)})</span></Td>
                  <Td className="whitespace-nowrap">{i.expiry_date ? <ExpiryBadge date={i.expiry_date} left={i.expiry_days_left} /> : <span className="text-ink-300">—</span>}</Td>
                  <Td className="num">{money(i.unit_cost, lang)}</Td>
                  <Td className="num font-medium">{money(i.stock_value, lang)}</Td>
                  <Td className="text-ink-500">{i.supplier_name || '—'}</Td>
                  <Td><Badge tone={statusTone(i.stock_state)} dot>{t(`s_${i.stock_state}`)}</Badge></Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      {canManage && <Button size="sm" variant="ghost" title={t('receive')} icon={<ArrowDownToLine className="size-4 text-success-600" />} onClick={() => setMv({ item: i, type: 'purchase' })} />}
                      <Button size="sm" variant="ghost" title={t('record_waste')} icon={<Trash2 className="size-4 text-danger-600" />} onClick={() => setMv({ item: i, type: 'waste' })} />
                      {canManage && <Button size="sm" variant="ghost" title={t('adjust')} icon={<SlidersHorizontal className="size-4" />} onClick={() => setMv({ item: i, type: 'adjustment' })} />}
                      {canManage && <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEdit(i)} />}
                    </div>
                  </Td>
                </tr>
              )
            })}
          </Table>
        )}
      </Card>
      {mv && <MovementModal {...mv} onClose={() => setMv(null)} onSaved={() => { setMv(null); data.refetch() }} />}
      {edit && <ItemModal item={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); data.refetch() }} />}
    </>
  )
}

function MovementModal({ item, type, onClose, onSaved }: { item: any; type: string; onClose: () => void; onSaved: () => void }) {
  const { t, pick, lang } = useI18n()
  const [f, setF] = useState({ qty: '', unit_cost: String(item.unit_cost), note: '', batch_no: '', expiry_date: '', movement: type })
  const [busy, setBusy] = useState(false)
  const reasons = ['انتهاء الصلاحية / Expired', 'تلف / Spoiled', 'فائض مناسبة / Event leftover', 'سقوط / Dropped', 'جودة / Quality']
  const save = async () => {
    setBusy(true)
    const qty = f.movement === 'adjustment' ? +f.qty - Number(item.qty_on_hand) : +f.qty
    const { error } = await supabase.from('stock_movements').insert({
      item_id: item.id, movement: f.movement, qty, unit_cost: f.movement === 'purchase' ? +f.unit_cost : null,
      note: f.note || null, batch_no: f.batch_no || null, expiry_date: f.expiry_date || null, ref_type: 'manual',
    })
    setBusy(false)
    if (error) return toast.error(error.message)
    // the item's expiry is the earliest batch still on hand
    if (f.movement === 'purchase' && f.expiry_date && (!item.expiry_date || f.expiry_date < item.expiry_date))
      await supabase.from('inventory_items').update({ expiry_date: f.expiry_date }).eq('id', item.id)
    toast.success(t('saved')); onSaved()
  }
  return (
    <Modal open onClose={onClose} title={<>{t(`mv_${f.movement}`)} · {pick(item, 'name')}</>} footer={<><Button variant="outline" onClick={onClose}>{t('cancel')}</Button><Button loading={busy} disabled={!f.qty} onClick={save}>{t('save')}</Button></>}>
      <div className="mb-4 rounded-xl bg-blush-50 p-3 text-sm">{t('on_hand')}: <span className="font-semibold num">{num(item.qty_on_hand, lang, 3)} {item.unit}</span></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('movement_type')}><Select value={f.movement} onChange={(e) => setF({ ...f, movement: e.target.value })}>{['purchase', 'waste', 'adjustment', 'transfer_in', 'transfer_out', 'return', 'consumption'].map((m) => <option key={m} value={m}>{t(`mv_${m}`)}</option>)}</Select></Field>
        <Field label={f.movement === 'adjustment' ? `${t('counted')} (${item.unit})` : `${t('qty')} (${item.unit})`}><Input type="number" step="0.001" autoFocus value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field>
        {f.movement === 'purchase' && <>
          <Field label={t('unit_cost')}><Input type="number" step="0.01" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} /></Field>
          <Field label={t('batch')}><Input value={f.batch_no} onChange={(e) => setF({ ...f, batch_no: e.target.value })} /></Field>
          <Field label={t('expiry')}><Input type="date" value={f.expiry_date} onChange={(e) => setF({ ...f, expiry_date: e.target.value })} /></Field>
        </>}
        <Field label={t('reason')} className="sm:col-span-2">
          {f.movement === 'waste' ? <Select value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })}><option value="">—</option>{reasons.map((r) => <option key={r}>{r}</option>)}</Select>
            : <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}
        </Field>
      </div>
    </Modal>
  )
}

function ItemModal({ item, onClose, onSaved }: { item: any; onClose: () => void; onSaved: () => void }) {
  const { t, pick } = useI18n()
  const sups = useQuery<any[]>(() => supabase.from('suppliers').select('id, name').eq('active', true))
  const locs = useQuery<any[]>(() => supabase.from('stock_locations').select('*'))
  const [f, setF] = useState({ ...item })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const row = { sku: f.sku, name_ar: f.name_ar, name_en: f.name_en, category: f.category, unit: f.unit, reorder_level: +f.reorder_level, par_level: +f.par_level, unit_cost: +f.unit_cost, supplier_id: f.supplier_id || null, location_id: f.location_id || null, shelf_life_days: f.shelf_life_days ? +f.shelf_life_days : null, expiry_date: f.expiry_date || null }
    const r = item.id ? await supabase.from('inventory_items').update(row).eq('id', item.id) : await supabase.from('inventory_items').insert(row)
    setBusy(false)
    if (r.error) return toast.error(r.error.message)
    toast.success(t('saved')); onSaved()
  }
  return (
    <Modal open onClose={onClose} wide title={item.id ? t('edit') : t('new_item')} footer={<><Button variant="outline" onClick={onClose}>{t('cancel')}</Button><Button loading={busy} onClick={save}>{t('save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('sku')}><Input dir="ltr" value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} /></Field>
        <Field label={t('name_ar')}><Input value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} /></Field>
        <Field label={t('name_en')}><Input dir="ltr" value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></Field>
        <Field label={t('category')}><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}</Select></Field>
        <Field label={t('unit')}><Select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{['kg', 'g', 'l', 'ml', 'pcs', 'box'].map((u) => <option key={u}>{u}</option>)}</Select></Field>
        <Field label={t('unit_cost')}><Input type="number" step="0.01" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} /></Field>
        <Field label={t('reorder_level')}><Input type="number" value={f.reorder_level} onChange={(e) => setF({ ...f, reorder_level: e.target.value })} /></Field>
        <Field label={t('par_level')}><Input type="number" value={f.par_level} onChange={(e) => setF({ ...f, par_level: e.target.value })} /></Field>
        <Field label={t('shelf_life_days')}><Input type="number" value={f.shelf_life_days || ''} onChange={(e) => setF({ ...f, shelf_life_days: e.target.value })} /></Field>
        <Field label={`${t('expiry')} (${t('optional')})`} hint={t('expiry_hint')}>
          <div className="flex gap-2"><Input type="date" value={f.expiry_date || ''} onChange={(e) => setF({ ...f, expiry_date: e.target.value })} />{f.expiry_date && <Button variant="ghost" onClick={() => setF({ ...f, expiry_date: '' })}>✕</Button>}</div>
        </Field>
        <Field label={t('supplier')}><Select value={f.supplier_id || ''} onChange={(e) => setF({ ...f, supplier_id: e.target.value })}><option value="">—</option>{(sups.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label={t('location')}><Select value={f.location_id || ''} onChange={(e) => setF({ ...f, location_id: e.target.value })}><option value="">—</option>{(locs.data || []).map((s) => <option key={s.id} value={s.id}>{pick(s, 'name')}</option>)}</Select></Field>
      </div>
    </Modal>
  )
}

function Movements() {
  const { t, lang, pick } = useI18n()
  const [type, setType] = useState('all')
  const data = useQuery<any[]>(() => {
    let b = supabase.from('stock_movements').select('*, inventory_items(name_ar, name_en, unit), profiles(full_name)').order('created_at', { ascending: false }).limit(300)
    if (type !== 'all') b = b.eq('movement', type)
    return b
  }, [type])
  useRealtime(['inventory_items'], () => data.refetch(), 'mv')
  return (
    <>
      <div className="mb-4"><Tabs value={type} onChange={setType} items={['all', 'purchase', 'consumption', 'waste', 'adjustment'].map((m) => ({ value: m, label: m === 'all' ? t('all') : t(`mv_${m}`) }))} /></div>
      <Card>
        {data.loading ? <SkeletonRows /> : (
          <Table head={[t('date'), t('item'), t('movement_type'), t('qty'), t('unit_cost'), t('total'), t('batch'), t('reason'), t('staff_member')]}>
            {(data.data || []).filter((m) => Number(m.qty) !== 0).map((m) => (
              <tr key={m.id}>
                <Td className="whitespace-nowrap text-ink-500">{fmtDateTime(m.created_at, lang)}</Td>
                <Td className="font-medium">{pick(m.inventory_items, 'name')}</Td>
                <Td><Badge tone={m.movement === 'purchase' ? 'success' : m.movement === 'waste' ? 'danger' : m.movement === 'consumption' ? 'copper' : 'info'}>{t(`mv_${m.movement}`)}</Badge></Td>
                <Td className={cx('num font-medium', Number(m.qty) > 0 ? 'text-success-600' : 'text-danger-600')} >{Number(m.qty) > 0 ? '+' : ''}{num(m.qty, lang, 3)} {m.inventory_items?.unit}</Td>
                <Td className="num">{money(m.unit_cost, lang)}</Td>
                <Td className="num">{money(Math.abs(m.qty * (m.unit_cost || 0)), lang)}</Td>
                <Td className="text-xs text-ink-500">{m.batch_no || '—'}{m.expiry_date && <div>{fmtDate(m.expiry_date, lang)}</div>}</Td>
                <Td className="text-xs text-ink-500 max-w-48 truncate">{m.note}</Td>
                <Td className="text-xs text-ink-500">{m.profiles?.full_name || 'System'}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  )
}

function Counts() {
  const { t, lang, pick } = useI18n()
  const [sel, setSel] = useState<string | null>(null)
  const counts = useQuery<any[]>(() => supabase.from('stock_counts').select('*, stock_count_lines(count)').order('created_at', { ascending: false }))
  const locs = useQuery<any[]>(() => supabase.from('stock_locations').select('*'))
  const [loc, setLoc] = useState('')
  const start = async () => {
    const { data, error } = await supabase.rpc('start_stock_count', { p_title: `جرد ${new Date().toLocaleDateString('ar-SA-u-nu-latn')}`, p_location: loc || null })
    if (error) return toast.error(error.message)
    counts.refetch(); setSel(data as string)
  }
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Select value={loc} onChange={(e) => setLoc(e.target.value)} className="h-10 w-56 rounded-full"><option value="">{t('all')} — {t('location')}</option>{(locs.data || []).map((l) => <option key={l.id} value={l.id}>{pick(l, 'name')}</option>)}</Select>
        <Button icon={<ClipboardCheck className="size-4" />} onClick={start}>{t('start_count')}</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(counts.data || []).map((c) => (
          <Card key={c.id} className="cursor-pointer p-5 hover:shadow-[var(--shadow-pop)]" onClick={() => setSel(c.id)}>
            <div className="flex items-center justify-between"><div className="font-semibold">{c.title}</div><Badge tone={c.status === 'applied' ? 'success' : 'copper'}>{c.status}</Badge></div>
            <div className="mt-2 flex items-center gap-2 text-xs text-ink-500"><History className="size-3.5" />{fmtDateTime(c.created_at, lang)} · {c.stock_count_lines?.[0]?.count} {t('items')}</div>
          </Card>
        ))}
        {counts.data?.length === 0 && <Card className="md:col-span-3"><Empty icon={<ClipboardCheck className="size-6" />} /></Card>}
      </div>
      {sel && <CountSheet id={sel} onClose={() => { setSel(null); counts.refetch() }} />}
    </>
  )
}

function CountSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, lang, pick } = useI18n()
  const c = useQuery<any>(() => supabase.from('stock_counts').select('*, stock_count_lines(*, inventory_items(name_ar, name_en, unit, unit_cost, qty_on_hand))').eq('id', id).single())
  const [busy, setBusy] = useState(false)
  const lines = (c.data?.stock_count_lines || []).sort((a: any, b: any) => a.inventory_items.name_ar.localeCompare(b.inventory_items.name_ar))
  const open = c.data?.status === 'open'
  const varianceValue = lines.reduce((s: number, l: any) => s + (l.counted_qty == null ? 0 : (l.counted_qty - l.inventory_items.qty_on_hand) * l.inventory_items.unit_cost), 0)
  const setCount = async (lid: string, v: string) => { await supabase.from('stock_count_lines').update({ counted_qty: v === '' ? null : +v }).eq('id', lid); c.refetch() }
  const apply = async () => { setBusy(true); const { data, error } = await supabase.rpc('apply_stock_count', { p_count: id }); setBusy(false); if (error) return toast.error(error.message); toast.success(`${t('done')} — ${data} ${t('adjust')}`); onClose() }
  return (
    <Modal open onClose={onClose} wide title={c.data?.title || '…'} footer={open && <><div className="me-auto text-sm">{t('variance')}: <span className={cx('font-semibold num', varianceValue < 0 ? 'text-danger-600' : 'text-success-600')}>{money(varianceValue, lang)}</span></div><Button loading={busy} onClick={apply}>{t('apply_count')}</Button></>}>
      {c.loading ? <SkeletonRows /> : (
        <Table head={[t('item'), t('expected'), t('counted'), t('variance')]}>
          {lines.map((l: any) => {
            const v = l.counted_qty == null ? null : l.counted_qty - l.inventory_items.qty_on_hand
            return (
              <tr key={l.id}>
                <Td className="font-medium">{pick(l.inventory_items, 'name')}</Td>
                <Td className="num">{num(open ? l.inventory_items.qty_on_hand : l.expected_qty, lang, 3)} {l.inventory_items.unit}</Td>
                <Td>{open ? <Input type="number" step="0.001" defaultValue={l.counted_qty ?? ''} className="h-9 w-32" onBlur={(e) => e.target.value !== String(l.counted_qty ?? '') && setCount(l.id, e.target.value)} /> : <span className="num">{num(l.counted_qty, lang, 3)}</span>}</Td>
                <Td>{v == null ? '—' : <Badge tone={Math.abs(v) < 0.001 ? 'success' : v < 0 ? 'danger' : 'info'}>{v > 0 ? '+' : ''}{num(v, lang, 3)}</Badge>}</Td>
              </tr>
            )
          })}
        </Table>
      )}
    </Modal>
  )
}

function ExpiryBadge({ date, left }: { date: string; left: number }) {
  const { t } = useI18n()
  const tone = left < 0 ? 'danger' : left <= 2 ? 'warning' : left <= 7 ? 'copper' : 'neutral'
  return <span className="inline-flex flex-col"><Badge tone={tone as any}>{left < 0 ? t('expired') : left === 0 ? t('expires_today') : `${left} ${t('days')}`}</Badge><span className="mt-0.5 text-[11px] text-ink-400 num">{date}</span></span>
}
