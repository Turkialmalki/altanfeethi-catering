import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Trash2, Pencil, BookOpen, Layers, Coffee, CookingPot, Timer, Star, Wallet } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth, isManager } from '../../lib/auth'
import { useQuery } from '../../lib/hooks'
import { money, num } from '../../lib/format'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, SearchInput, Select, SkeletonRows, Table, Tabs, Td, Textarea, Toggle, cx } from '../../components/ui'
import { DishTile } from '../../components/common'

const STATIONS = ['hot', 'grill', 'cold', 'pastry', 'drinks']

export default function MenuPage() {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  const canEdit = isManager(profile?.role) || profile?.role === 'caterer'
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<any>(null)
  const [recipeFor, setRecipeFor] = useState<any>(null)
  const [catMgr, setCatMgr] = useState(false)
  const cats = useQuery<any[]>(() => supabase.from('menu_categories').select('*').order('sort'))
  const items = useQuery<any[]>(() => supabase.from('menu_items').select('*, modifiers(*)').order('name_ar'))
  const cost = useQuery<any[]>(() => supabase.from('v_menu_costing').select('*'))
  const costOf = (id: string) => (cost.data || []).find((c) => c.id === id)
  const rows = useMemo(() => (items.data || []).filter((i) => (cat === 'all' || i.category_id === cat) && (!q || `${i.name_ar} ${i.name_en}`.toLowerCase().includes(q.toLowerCase()))), [items.data, cat, q])

  const toggleAvail = async (i: any, v: boolean) => {
    items.setData((items.data || []).map((x) => x.id === i.id ? { ...x, available: v } : x))
    const { error } = await supabase.from('menu_items').update({ available: v }).eq('id', i.id)
    if (error) { toast.error(error.message); items.refetch() }
  }

  return (
    <div>
      <PageHeader title={t('nav_menu')} sub={`${(items.data || []).length} ${t('items')}`}
        actions={canEdit && <><Button variant="outline" icon={<Layers className="size-4" />} onClick={() => setCatMgr(true)}>{t('categories')}</Button><Button icon={<Plus className="size-4" />} onClick={() => setEdit({ name_ar: '', name_en: '', price: 0, station: 'hot', prep_min_minutes: 10, prep_max_minutes: 20, available: true, category_id: cats.data?.[0]?.id, allergens: [] })}>{t('add_item')}</Button></>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={cat} onChange={setCat} items={[{ value: 'all', label: t('all') }, ...(cats.data || []).map((c) => ({ value: c.id, label: <span className="inline-flex items-center gap-1.5">{c.device === 'bar' ? <Coffee className="size-3.5" /> : <CookingPot className="size-3.5" />}{pick(c, 'name')}</span> as any }))]} />
        <SearchInput value={q} onChange={setQ} />
      </div>
      <Card>
        {items.loading ? <SkeletonRows /> : (
          <Table head={[t('item'), t('device_station'), t('prep_time'), t('price'), t('cost_portion'), t('food_cost'), t('margin'), t('available'), '']}>
            {rows.map((i) => {
              const c = costOf(i.id); const pct = Number(c?.food_cost_pct || 0)
              return (
                <tr key={i.id} className="hover:bg-blush-50">
                  <Td><div className="flex items-center gap-3"><DishTile item={i} className="size-11 shrink-0 rounded-xl" icon={cats.data?.find((x) => x.id === i.category_id)?.icon} /><div><div className="flex flex-wrap items-center gap-1.5 font-medium">{pick(i, 'name')}{i.focus && <Badge tone="copper"><Star className="me-1 inline size-3" />{t('focus_item')}</Badge>}{i.is_paid ? <Badge tone="dark"><Wallet className="me-1 inline size-3" />{money(i.paid_price, lang)} · {(i.paid_for || []).includes('all') ? t('mt_all') : (i.paid_for || []).map((m: string) => t(`mt_${m}`)).join('، ')}</Badge> : <Badge tone="success">{t('complimentary')}</Badge>}</div><div className="text-xs text-ink-500">{lang === 'ar' ? i.name_en : i.name_ar}</div></div></div></Td>
                  <Td>{(() => { const dv = cats.data?.find((x) => x.id === i.category_id)?.device || 'kitchen'; return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Badge tone={dv === 'bar' ? 'dark' : 'copper'}>{dv === 'bar' ? <Coffee className="me-1 inline size-3" /> : <CookingPot className="me-1 inline size-3" />}{t(`device_${dv}`)}</Badge><Badge>{t(`station_${i.station}`)}</Badge></span> })()}</Td>
                  <Td className="num whitespace-nowrap"><span className="inline-flex items-center gap-1 text-ink-600"><Timer className="size-3.5 text-ink-400" />{i.prep_min_minutes ?? i.prep_minutes}–{i.prep_max_minutes ?? i.prep_minutes} {t('min_short')}</span></Td>
                  <Td className="font-medium num whitespace-nowrap">{money(i.price, lang)}</Td>
                  <Td className="num whitespace-nowrap">{money(c?.cost_per_portion, lang)}</Td>
                  <Td><Badge tone={pct === 0 ? 'neutral' : pct <= 30 ? 'success' : pct <= 38 ? 'warning' : 'danger'}>{num(pct, lang, 1)}%</Badge></Td>
                  <Td className="num whitespace-nowrap text-success-600">{money(c?.gross_margin, lang)}</Td>
                  <Td>{canEdit ? <Toggle checked={i.available} onChange={(v) => toggleAvail(i, v)} /> : <Badge tone={i.available ? 'success' : 'danger'}>{t(i.available ? 'available' : 'unavailable')}</Badge>}</Td>
                  <Td><div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" icon={<BookOpen className="size-4" />} onClick={() => setRecipeFor(i)}>{t('recipe')}</Button>
                    {canEdit && <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEdit(i)} />}
                  </div></Td>
                </tr>
              )
            })}
          </Table>
        )}
      </Card>
      {edit && <ItemForm item={edit} cats={cats.data || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); items.refetch(); cost.refetch() }} />}
      {catMgr && <CategoryManager cats={cats.data || []} onClose={() => setCatMgr(false)} onChanged={() => cats.refetch()} />}
      {recipeFor && <RecipeEditor item={recipeFor} onClose={() => { setRecipeFor(null); cost.refetch() }} />}
    </div>
  )
}

function ItemForm({ item, cats, onClose, onSaved }: { item: any; cats: any[]; onClose: () => void; onSaved: () => void }) {
  const { t, pick, lang } = useI18n()
  const [f, setF] = useState({ ...item, prep_min_minutes: item.prep_min_minutes ?? item.prep_minutes ?? 10, prep_max_minutes: item.prep_max_minutes ?? item.prep_minutes ?? 20, allergens: (item.allergens || []).join(', '), is_paid: !!item.is_paid, paid_price: item.paid_price ?? '', paid_for: (item.paid_for || []) as string[], focus: !!item.focus })
  const [mods, setMods] = useState<any[]>(item.modifiers || [])
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (+f.prep_max_minutes < +f.prep_min_minutes) return toast.error(t('prep_range_invalid'))
    if (f.is_paid && (!(+f.paid_price > 0) || !f.paid_for.length)) return toast.error(t('paid_item_invalid'))
    setBusy(true)
    const row = { category_id: f.category_id, name_ar: f.name_ar, name_en: f.name_en, desc_ar: f.desc_ar, desc_en: f.desc_en, price: +f.price, station: f.station, prep_min_minutes: +f.prep_min_minutes || 1, prep_max_minutes: Math.max(+f.prep_max_minutes || 0, +f.prep_min_minutes || 1), available: f.available, featured: !!f.featured, image_url: f.image_url || null, calories: f.calories === '' || f.calories == null ? null : +f.calories, allergens: String(f.allergens || '').split(',').map((s: string) => s.trim()).filter(Boolean), tags: String(f.tags || '').split(',').map((s: string) => s.trim()).filter(Boolean), is_paid: !!f.is_paid, paid_price: f.is_paid ? +f.paid_price : null, paid_for: f.is_paid ? f.paid_for : [], focus: !!f.focus }
    const res = item.id ? await supabase.from('menu_items').update(row).eq('id', item.id).select().single() : await supabase.from('menu_items').insert(row).select().single()
    if (res.error) { setBusy(false); return toast.error(res.error.message) }
    const id = res.data.id
    const keep = mods.filter((m) => m.id).map((m) => m.id)
    if (item.id) await supabase.from('modifiers').delete().eq('menu_item_id', id).not('id', 'in', `(${keep.length ? keep.join(',') : '00000000-0000-0000-0000-000000000000'})`)
    for (const m of mods) {
      const r = { menu_item_id: id, name_ar: m.name_ar, name_en: m.name_en, price_delta: +m.price_delta || 0, active: m.active !== false }
      if (m.id) await supabase.from('modifiers').update(r).eq('id', m.id); else if (m.name_ar) await supabase.from('modifiers').insert(r)
    }
    setBusy(false); toast.success(t('saved')); onSaved()
  }
  const del = async () => { const { error } = await supabase.from('menu_items').delete().eq('id', item.id); if (error) toast.error(/foreign key/.test(error.message) ? t('err_item_in_use') : error.message); else onSaved() }
  return (
    <Modal open onClose={onClose} title={item.id ? t('edit') : t('add_item')} wide
      footer={<>{item.id && <Button variant="ghost" className="me-auto text-danger-600" icon={<Trash2 className="size-4" />} onClick={del}>{t('delete')}</Button>}<Button variant="outline" onClick={onClose}>{t('cancel')}</Button><Button loading={busy} onClick={save}>{t('save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('name_ar')}><Input value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} /></Field>
        <Field label={t('name_en')}><Input dir="ltr" value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></Field>
        <Field label={`${t('description')} (AR)`}><Textarea value={f.desc_ar || ''} onChange={(e) => setF({ ...f, desc_ar: e.target.value })} /></Field>
        <Field label={`${t('description')} (EN)`}><Textarea dir="ltr" value={f.desc_en || ''} onChange={(e) => setF({ ...f, desc_en: e.target.value })} /></Field>
        <Field label={t('category')} hint={`${t('goes_to')}: ${t(`device_${cats.find((c) => c.id === f.category_id)?.device || 'kitchen'}`)}`}><Select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{pick(c, 'name')} · {t(`device_${c.device || 'kitchen'}`)}</option>)}</Select></Field>
        <Field label={t('station')}><Select value={f.station} onChange={(e) => setF({ ...f, station: e.target.value })}>{STATIONS.map((s) => <option key={s} value={s}>{t(`station_${s}`)}</option>)}</Select></Field>
        <Field label={`${t('price')} (${t('sar')})`}><Input type="number" step="0.5" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label={`${t('prep_time_range')} (${t('minutes')})`} hint={t('prep_range_hint')}>
          <div className="flex items-center gap-2" dir="ltr">
            <Input type="number" min={1} value={f.prep_min_minutes} onChange={(e) => setF({ ...f, prep_min_minutes: e.target.value })} aria-label={t('from')} />
            <span className="text-ink-400">–</span>
            <Input type="number" min={1} value={f.prep_max_minutes} onChange={(e) => setF({ ...f, prep_max_minutes: e.target.value })} aria-label={t('to')} />
          </div>
        </Field>
        <Field label={t('allergens')} hint="gluten, dairy, nuts…"><Input dir="ltr" value={Array.isArray(f.allergens) ? f.allergens.join(', ') : f.allergens || ''} onChange={(e) => setF({ ...f, allergens: e.target.value })} /></Field>
        <Field label={t('calories')}><Input type="number" value={f.calories ?? ''} onChange={(e) => setF({ ...f, calories: e.target.value })} /></Field>
        <Field label={t('tags')} hint="spicy, vegan, chef…"><Input dir="ltr" value={Array.isArray(f.tags) ? f.tags.join(', ') : f.tags || ''} onChange={(e) => setF({ ...f, tags: e.target.value })} /></Field>
        <Field label="Image URL"><Input dir="ltr" value={f.image_url || ''} onChange={(e) => setF({ ...f, image_url: e.target.value })} placeholder="https://…" /></Field>
        <div className="flex items-center gap-6 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm"><Toggle checked={f.available} onChange={(v) => setF({ ...f, available: v })} />{t('available')}</label>
          <label className="flex items-center gap-2 text-sm"><Toggle checked={!!f.featured} onChange={(v) => setF({ ...f, featured: v })} />{t('featured')}</label>
          <label className="flex items-center gap-2 text-sm"><Toggle checked={!!f.focus} onChange={(v) => setF({ ...f, focus: v })} /><Star className="size-4 text-copper-500" />{t('focus_item')}</label>
        </div>
        <div className="rounded-2xl border border-black/5 bg-blush-50 p-4 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm font-semibold"><Toggle checked={f.is_paid} onChange={(v) => setF({ ...f, is_paid: v, paid_for: v && !f.paid_for.length ? ['guest'] : f.paid_for })} /><Wallet className="size-4 text-copper-600" />{t('is_paid')}</label>
          <p className="mt-1 text-xs text-ink-500">{f.is_paid ? t('paid_item_hint') : t('free_item_hint')}</p>
          {f.is_paid && <div className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr]">
            <Field label={t('paid_price')}><Input type="number" min={0} step="0.5" value={f.paid_price} onChange={(e) => setF({ ...f, paid_price: e.target.value })} /></Field>
            <Field label={t('paid_for')} hint={t('free_for_others')}>
              <div className="flex flex-wrap gap-2">
                {['all', 'guest', 'vip', 'gvip', 'royal'].map((m) => {
                  const on = f.paid_for.includes(m) || (m !== 'all' && f.paid_for.includes('all'))
                  const toggle = () => {
                    if (m === 'all') return setF({ ...f, paid_for: f.paid_for.includes('all') ? [] : ['all'] })
                    const base = f.paid_for.includes('all') ? ['guest', 'vip', 'gvip', 'royal'] : f.paid_for
                    const next = on ? base.filter((x: string) => x !== m) : [...base, m]
                    setF({ ...f, paid_for: next.length === 4 ? ['all'] : next })
                  }
                  return <button type="button" key={m} onClick={toggle} className={cx('h-9 rounded-full px-4 text-sm font-medium ring-1 transition', on ? 'brand-gradient text-white ring-transparent' : 'bg-white text-ink-700 ring-black/10')}>{t(`mt_${m}`)}</button>
                })}
              </div>
            </Field>
            {+f.paid_price > 0 && <div className="text-xs text-ink-500 sm:col-span-2 num">{t('guest_pays')}: {money(+f.paid_price * 1.15, lang)} ({t('incl_vat')})</div>}
          </div>}
        </div>
      </div>
      <div className="mt-6">
        <div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">{t('modifiers')}</h4><Button size="sm" variant="outline" icon={<Plus className="size-4" />} onClick={() => setMods([...mods, { name_ar: '', name_en: '', price_delta: 0 }])}>{t('add')}</Button></div>
        <div className="space-y-2">
          {mods.map((m, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_100px_auto_auto] items-center gap-2">
              <Input placeholder={t('name_ar')} value={m.name_ar} onChange={(e) => setMods(mods.map((x, j) => j === i ? { ...x, name_ar: e.target.value } : x))} />
              <Input dir="ltr" placeholder={t('name_en')} value={m.name_en} onChange={(e) => setMods(mods.map((x, j) => j === i ? { ...x, name_en: e.target.value } : x))} />
              <Input type="number" value={m.price_delta} onChange={(e) => setMods(mods.map((x, j) => j === i ? { ...x, price_delta: e.target.value } : x))} />
              <Toggle checked={m.active !== false} onChange={(v) => setMods(mods.map((x, j) => j === i ? { ...x, active: v } : x))} />
              <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setMods(mods.filter((_, j) => j !== i))} />
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

function RecipeEditor({ item, onClose }: { item: any; onClose: () => void }) {
  const { t, lang, pick } = useI18n()
  const { profile } = useAuth()
  const canEdit = ['admin', 'manager', 'chef'].includes(profile!.role)
  const lines = useQuery<any[]>(() => supabase.from('recipe_lines').select('*, inventory_items(id, name_ar, name_en, unit, unit_cost)').eq('menu_item_id', item.id))
  const inv = useQuery<any[]>(() => supabase.from('inventory_items').select('id, name_ar, name_en, unit, unit_cost').eq('active', true).order('name_ar'))
  const [add, setAdd] = useState({ inventory_item_id: '', qty_per_portion: '' })
  const cost = (lines.data || []).reduce((s, l) => s + Number(l.qty_per_portion) * Number(l.inventory_items.unit_cost), 0)
  const pct = item.price > 0 ? (cost / item.price) * 100 : 0
  const addLine = async () => {
    if (!add.inventory_item_id || !add.qty_per_portion) return
    const { error } = await supabase.from('recipe_lines').upsert({ menu_item_id: item.id, inventory_item_id: add.inventory_item_id, qty_per_portion: +add.qty_per_portion }, { onConflict: 'menu_item_id,inventory_item_id' })
    if (error) return toast.error(error.message)
    setAdd({ inventory_item_id: '', qty_per_portion: '' }); lines.refetch()
  }
  const update = async (id: string, q: number) => { await supabase.from('recipe_lines').update({ qty_per_portion: q }).eq('id', id); lines.refetch() }
  const remove = async (id: string) => { await supabase.from('recipe_lines').delete().eq('id', id); lines.refetch() }
  return (
    <Modal open onClose={onClose} wide title={<>{t('recipe')} · {pick(item, 'name')}</>}>
      <div className="mb-5 grid grid-cols-3 gap-3">
        <div className="rounded-2xl bg-blush-50 p-4"><div className="text-xs text-ink-500">{t('price')}</div><div className="mt-1 text-xl font-semibold num">{money(item.price, lang)}</div></div>
        <div className="rounded-2xl bg-blush-50 p-4"><div className="text-xs text-ink-500">{t('cost_portion')}</div><div className="mt-1 text-xl font-semibold num">{money(cost, lang)}</div></div>
        <div className={cx('rounded-2xl p-4', pct <= 30 ? 'bg-success-100' : pct <= 38 ? 'bg-warning-100' : 'bg-danger-100')}><div className="text-xs text-ink-500">{t('food_cost')}</div><div className="mt-1 text-xl font-semibold num">{num(pct, lang, 1)}%</div></div>
      </div>
      {lines.loading ? <SkeletonRows n={3} /> : (
        <Table head={[t('ingredient'), `${t('qty')} ${t('per_portion')}`, t('unit_cost'), t('cost_portion'), '']}>
          {(lines.data || []).map((l) => (
            <tr key={l.id}>
              <Td className="font-medium">{pick(l.inventory_items, 'name')}</Td>
              <Td>{canEdit ? <div className="flex items-center gap-2"><Input type="number" step="0.001" defaultValue={l.qty_per_portion} className="h-9 w-28" onBlur={(e) => +e.target.value !== +l.qty_per_portion && update(l.id, +e.target.value)} /><span className="text-xs text-ink-500">{l.inventory_items.unit}</span></div> : <span className="num">{l.qty_per_portion} {l.inventory_items.unit}</span>}</Td>
              <Td className="num">{money(l.inventory_items.unit_cost, lang)}</Td>
              <Td className="num font-medium">{money(l.qty_per_portion * l.inventory_items.unit_cost, lang)}</Td>
              <Td>{canEdit && <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => remove(l.id)} />}</Td>
            </tr>
          ))}
        </Table>
      )}
      {canEdit && (
        <div className="mt-4 grid grid-cols-[1fr_140px_auto] gap-2 rounded-2xl bg-blush-50 p-3">
          <Select value={add.inventory_item_id} onChange={(e) => setAdd({ ...add, inventory_item_id: e.target.value })}><option value="">{t('ingredient')}…</option>{(inv.data || []).map((i) => <option key={i.id} value={i.id}>{pick(i, 'name')} ({i.unit})</option>)}</Select>
          <Input type="number" step="0.001" placeholder={t('qty')} value={add.qty_per_portion} onChange={(e) => setAdd({ ...add, qty_per_portion: e.target.value })} />
          <Button icon={<Plus className="size-4" />} onClick={addLine}>{t('add_ingredient')}</Button>
        </div>
      )}
    </Modal>
  )
}

/** Caterer back office: create, update, delete and activate/deactivate categories. */
function CategoryManager({ cats, onClose, onChanged }: { cats: any[]; onClose: () => void; onChanged: () => void }) {
  const { t } = useI18n()
  const [rows, setRows] = useState<any[]>(cats)
  const [n, setN] = useState({ name_ar: '', name_en: '', icon: 'chef', device: 'kitchen' })
  const run = async (p: PromiseLike<{ error: any }>) => { const { error } = await p; if (error) toast.error(/foreign key/.test(error.message) ? t('err_category_in_use') : t(errKey(error))); else { toast.success(t('saved')); onChanged() } return !error }
  return (
    <Modal open onClose={onClose} title={t('categories')} wide>
      <p className="mb-3 text-sm text-ink-500">{t('category_device_hint')}</p>
      <div className="space-y-2">
        {rows.map((c, i) => (
          <div key={c.id} className="grid grid-cols-[1fr_1fr_130px_90px_60px_auto_auto] items-center gap-2">
            <Input value={c.name_ar} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, name_ar: e.target.value } : x))} onBlur={() => run(supabase.from('menu_categories').update({ name_ar: c.name_ar }).eq('id', c.id))} />
            <Input dir="ltr" value={c.name_en} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, name_en: e.target.value } : x))} onBlur={() => run(supabase.from('menu_categories').update({ name_en: c.name_en }).eq('id', c.id))} />
            <Select value={c.device || 'kitchen'} onChange={(e) => { const v = e.target.value; setRows(rows.map((x, j) => j === i ? { ...x, device: v } : x)); run(supabase.from('menu_categories').update({ device: v }).eq('id', c.id)) }}>
              <option value="kitchen">{t('device_kitchen')}</option><option value="bar">{t('device_bar')}</option>
            </Select>
            <Input dir="ltr" value={c.icon || ''} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, icon: e.target.value } : x))} onBlur={() => run(supabase.from('menu_categories').update({ icon: c.icon }).eq('id', c.id))} />
            <Input type="number" value={c.sort} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, sort: +e.target.value } : x))} onBlur={() => run(supabase.from('menu_categories').update({ sort: c.sort }).eq('id', c.id))} />
            <Toggle checked={c.active !== false} onChange={(v) => { setRows(rows.map((x, j) => j === i ? { ...x, active: v } : x)); run(supabase.from('menu_categories').update({ active: v }).eq('id', c.id)) }} />
            <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={async () => { if (await run(supabase.from('menu_categories').delete().eq('id', c.id))) setRows(rows.filter((x) => x.id !== c.id)) }} />
          </div>
        ))}
        <div className="grid grid-cols-[1fr_1fr_130px_90px_auto] items-center gap-2 border-t border-ink-100 pt-3">
          <Input placeholder={t('name_ar')} value={n.name_ar} onChange={(e) => setN({ ...n, name_ar: e.target.value })} />
          <Input dir="ltr" placeholder={t('name_en')} value={n.name_en} onChange={(e) => setN({ ...n, name_en: e.target.value })} />
          <Select value={n.device} onChange={(e) => setN({ ...n, device: e.target.value })}><option value="kitchen">{t('device_kitchen')}</option><option value="bar">{t('device_bar')}</option></Select>
          <Input dir="ltr" placeholder="icon" value={n.icon} onChange={(e) => setN({ ...n, icon: e.target.value })} />
          <Button icon={<Plus className="size-4" />} disabled={!n.name_ar || !n.name_en} onClick={async () => {
            const { data, error } = await supabase.from('menu_categories').insert({ ...n, sort: rows.length + 1 }).select().single()
            if (error) return toast.error(t(errKey(error)))
            setRows([...rows, data]); setN({ name_ar: '', name_en: '', icon: 'chef', device: 'kitchen' }); onChanged()
          }}>{t('add')}</Button>
        </div>
      </div>
    </Modal>
  )
}
