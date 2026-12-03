import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { QRCodeSVG } from 'qrcode.react'
import { Plus, Building2, MapPin, Pencil, Trash2, Power, QrCode, Nfc, RefreshCw, ArrowLeftRight, ExternalLink, Copy, Armchair, Layers, Boxes, Lock } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useAuth } from '../../lib/auth'
import { useQuery, useRealtime } from '../../lib/hooks'
import { fmtDateTime } from '../../lib/format'
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, SkeletonRows, Tabs, Toggle, cx } from '../../components/ui'

type Terminal = { id: string; code: string; name_ar: string; name_en: string; active: boolean }
type Lounge = { id: string; terminal_id: string; code: string; name_ar: string; name_en: string; crm_lounge_id: string | null; provider: 'new' | 'foodics'; active: boolean }
type Zone = { id: string; lounge_id: string; name_ar: string; name_en: string; sort: number }
type DTable = { id: string; zone_id: string; label: string; seats: number; code: string; code_issued_at: string; foodics_id: string | null; active: boolean }

/** Catering Portal — the new solution is the master for terminals, zones and tables. Scoped to the admin's terminals. */
export default function Lounges() {
  const { t, pick } = useI18n()
  const { profile } = useAuth()
  const [tab, setTab] = useState<'structure' | 'stock'>('structure')
  const terms = useQuery<Terminal[]>(() => supabase.from('terminals').select('*').order('code'))
  const lounges = useQuery<Lounge[]>(() => supabase.from('lounges').select('*').order('code'))
  const zones = useQuery<Zone[]>(() => supabase.from('zones').select('*').order('sort'))
  const tables = useQuery<DTable[]>(() => supabase.from('dining_tables').select('*').order('label'))
  const refetch = () => { terms.refetch(); lounges.refetch(); zones.refetch(); tables.refetch() }
  useRealtime(['dining_tables'], refetch, 'lounges')
  const [sel, setSel] = useState<string | null>(null)
  const term = (terms.data || []).find((x) => x.id === sel) || (terms.data || [])[0]
  const [edit, setEdit] = useState<{ kind: 'terminal' | 'lounge' | 'zone' | 'table'; row?: any; parent?: string } | null>(null)
  const [qr, setQr] = useState<DTable | null>(null)

  const run = async (p: PromiseLike<{ error: any }>, ok?: string) => {
    const { error } = await p
    if (error) { toast.error(t(errKey(error))); return false }
    if (ok) toast.success(ok)
    refetch(); return true
  }

  return (
    <div>
      <PageHeader title={t('nav_lounges')} sub={profile?.role === 'manager' ? t('scope_terminal_hint') : t('lounges_sub')}
        actions={<Tabs value={tab} onChange={setTab} items={[{ value: 'structure', label: t('structure') }, { value: 'stock', label: t('lounge_menu_stock') }]} />} />
      {terms.loading ? <Card><SkeletonRows /></Card> : (
        <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
          <div className="space-y-2">
            {(terms.data || []).map((x) => (
              <button key={x.id} onClick={() => setSel(x.id)} className={cx('flex w-full items-center gap-3 rounded-2xl border p-3.5 text-start transition', term?.id === x.id ? 'border-copper-500 bg-white shadow-[var(--shadow-card)]' : 'border-transparent bg-white/60 hover:bg-white')}>
                <span className={cx('grid size-10 place-items-center rounded-xl', x.active ? 'bg-ink-900 text-copper-300' : 'bg-ink-100 text-ink-400')}><Building2 className="size-5" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{pick(x, 'name')}</span><span className="text-xs text-ink-500">{x.code}</span></span>
                {!x.active && <Badge tone="neutral">{t('inactive')}</Badge>}
              </button>
            ))}
            <Button variant="outline" className="w-full" icon={<Plus className="size-4" />} onClick={() => setEdit({ kind: 'terminal' })}>{t('new_terminal')}</Button>
            {profile?.role === 'manager' && <div className="flex items-start gap-2 rounded-xl bg-blush-100 p-3 text-xs text-copper-800"><Lock className="mt-0.5 size-3.5 shrink-0" />{t('scope_terminal_hint')}</div>}
          </div>

          {term && tab === 'structure' && (
            <div className="space-y-5">
              <Card className="flex flex-wrap items-center gap-3 p-5">
                <div className="me-auto">
                  <div className="text-lg font-semibold">{pick(term, 'name')}</div>
                  <div className="text-sm text-ink-500">{term.code} · {(lounges.data || []).filter((l) => l.terminal_id === term.id).length} {t('lounges_n')}</div>
                </div>
                <Button size="sm" variant="outline" icon={<Pencil className="size-4" />} onClick={() => setEdit({ kind: 'terminal', row: term })}>{t('edit')}</Button>
                <Button size="sm" variant={term.active ? 'outline' : 'success'} icon={<Power className="size-4" />} onClick={() => run(supabase.from('terminals').update({ active: !term.active }).eq('id', term.id), t('saved'))}>{term.active ? t('deactivate') : t('activate')}</Button>
                <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => run(supabase.from('terminals').delete().eq('id', term.id))}>{t('delete')}</Button>
                <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setEdit({ kind: 'lounge', parent: term.id })}>{t('new_lounge')}</Button>
              </Card>

              {(lounges.data || []).filter((l) => l.terminal_id === term.id).map((l) => (
                <Card key={l.id} className="overflow-hidden">
                  <div className="hero-dark flex flex-wrap items-center gap-3 px-5 py-4 text-white">
                    <MapPin className="size-5 text-copper-400" />
                    <div className="me-auto">
                      <div className="font-semibold">{pick(l, 'name')}</div>
                      <div className="text-xs text-white/55">{l.code} · CRM <span className="num">{l.crm_lounge_id || '—'}</span></div>
                    </div>
                    <div className="flex items-center gap-2 rounded-full bg-white/10 p-1 text-xs">
                      {(['new', 'foodics'] as const).map((p) => (
                        <button key={p} onClick={() => l.provider !== p && run(supabase.rpc('set_lounge_provider', { p_lounge: l.id, p_provider: p }), p === 'new' ? t('cutover_new_done') : t('cutover_back_done'))}
                          className={cx('rounded-full px-3 py-1.5 font-medium transition', l.provider === p ? (p === 'new' ? 'bg-success-600' : 'bg-warning-600') : 'text-white/60')}>
                          {p === 'new' ? t('provider_new') : 'Foodics'}
                        </button>
                      ))}
                    </div>
                    <button onClick={() => setEdit({ kind: 'lounge', row: l, parent: term.id })} className="glass grid size-8 place-items-center rounded-full"><Pencil className="size-3.5" /></button>
                    <button onClick={() => setEdit({ kind: 'zone', parent: l.id })} className="glass inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs"><Plus className="size-3.5" />{t('new_zone')}</button>
                  </div>
                  <div className="divide-y divide-ink-100">
                    {(zones.data || []).filter((z) => z.lounge_id === l.id).map((z) => {
                      const zt = (tables.data || []).filter((x) => x.zone_id === z.id)
                      return (
                        <div key={z.id} className="p-5">
                          <div className="mb-3 flex items-center gap-2">
                            <Layers className="size-4 text-copper-600" /><span className="font-medium">{pick(z, 'name')}</span><Badge>{zt.length} {t('tables_n')}</Badge>
                            <span className="flex-1" />
                            <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEdit({ kind: 'zone', row: z, parent: l.id })}>{t('edit')}</Button>
                            <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => run(supabase.from('zones').delete().eq('id', z.id), t('deleted'))}>{t('delete')}</Button>
                            <Button size="sm" variant="outline" icon={<Plus className="size-3.5" />} onClick={() => setEdit({ kind: 'table', parent: z.id })}>{t('new_table')}</Button>
                          </div>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                            {zt.map((x) => (
                              <button key={x.id} onClick={() => setQr(x)} className={cx('group rounded-2xl border p-3 text-start transition hover:border-copper-400 hover:shadow-[var(--shadow-card)]', x.active ? 'border-ink-100 bg-blush-50' : 'border-dashed border-ink-200 bg-white opacity-60')}>
                                <div className="flex items-center justify-between"><span className="text-xl font-bold">{x.label}</span><QrCode className="size-4 text-ink-400 group-hover:text-copper-600" /></div>
                                <div className="mt-1 flex items-center gap-1 text-xs text-ink-500"><Armchair className="size-3" /><span className="num">{x.seats}</span> · <span className="font-mono">{x.code}</span></div>
                                {x.foodics_id && <div className="mt-1 truncate text-[10px] text-ink-400">Foodics {x.foodics_id}</div>}
                              </button>
                            ))}
                            {zt.length === 0 && <div className="col-span-full rounded-xl border border-dashed border-ink-200 p-4 text-center text-xs text-ink-400">{t('empty')}</div>}
                          </div>
                        </div>
                      )
                    })}
                    {(zones.data || []).filter((z) => z.lounge_id === l.id).length === 0 && <Empty text={t('empty')} />}
                  </div>
                </Card>
              ))}
            </div>
          )}
          {term && tab === 'stock' && <LoungeStock lounges={(lounges.data || []).filter((l) => l.terminal_id === term.id)} />}
        </div>
      )}
      <EditModal edit={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refetch() }} />
      <TableModal table={qr} zone={(zones.data || []).find((z) => z.id === qr?.zone_id)} onClose={() => setQr(null)} onChanged={(x) => { setQr(x); refetch() }} onEdit={() => { setEdit({ kind: 'table', row: qr, parent: qr!.zone_id }); setQr(null) }} />
    </div>
  )
}

function EditModal({ edit, onClose, onSaved }: { edit: { kind: 'terminal' | 'lounge' | 'zone' | 'table'; row?: any; parent?: string } | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n()
  const [f, setF] = useState<any>({})
  const [busy, setBusy] = useState(false)
  const key = edit ? `${edit.kind}-${edit.row?.id || 'new'}` : ''
  useEffect(() => { setF(edit?.row ? { ...edit.row } : { seats: 4, active: true }) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!edit) return null
  const save = async () => {
    setBusy(true)
    const table = { terminal: 'terminals', lounge: 'lounges', zone: 'zones', table: 'dining_tables' }[edit.kind]
    const pick = (keys: string[]) => Object.fromEntries(keys.filter((k) => f[k] !== undefined).map((k) => [k, f[k] === '' ? null : f[k]]))
    const body: any = edit.kind === 'terminal' ? pick(['code', 'name_ar', 'name_en']) : edit.kind === 'lounge' ? { ...pick(['code', 'name_ar', 'name_en', 'crm_lounge_id']), terminal_id: edit.parent }
      : edit.kind === 'zone' ? { ...pick(['name_ar', 'name_en', 'sort']), lounge_id: edit.parent } : { ...pick(['label', 'seats', 'active']), zone_id: f.zone_id || edit.parent }
    const { error } = edit.row ? await supabase.from(table).update(body).eq('id', edit.row.id) : await supabase.from(table).insert(body)
    setBusy(false)
    if (error) return toast.error(t(errKey(error)))
    toast.success(edit.row ? t('saved') : edit.kind === 'table' ? t('table_created') : t('saved')); onSaved()
  }
  const I = (k: string, label: string, type = 'text') => <Field label={label}><Input type={type} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: type === 'number' ? +e.target.value : e.target.value })} /></Field>
  return (
    <Modal open onClose={onClose} title={`${edit.row ? t('edit') : t('add')} · ${t(`ent_${edit.kind}`)}`} footer={<Button loading={busy} onClick={save}>{t('save')}</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {edit.kind === 'table' ? <>
          {I('label', t('table_label'))}{I('seats', t('seats'), 'number')}
          <div className="flex items-center gap-3 sm:col-span-2"><Toggle checked={f.active !== false} onChange={(v) => setF({ ...f, active: v })} /><span className="text-sm">{t('active')}</span></div>
          {!edit.row && <div className="rounded-xl bg-blush-50 p-3 text-xs text-ink-600 sm:col-span-2">{t('table_code_auto')}</div>}
        </> : <>
          {edit.kind !== 'zone' && I('code', t('code'))}
          {edit.kind === 'lounge' && I('crm_lounge_id', t('crm_lounge_id'))}
          {I('name_ar', t('name_ar'))}{I('name_en', t('name_en'))}
          {edit.kind === 'zone' && I('sort', t('sort'), 'number')}
        </>}
      </div>
    </Modal>
  )
}

function TableModal({ table, zone, onClose, onChanged, onEdit }: { table: DTable | null; zone?: Zone; onClose: () => void; onChanged: (x: DTable) => void; onEdit: () => void }) {
  const { t, pick, lang } = useI18n()
  if (!table) return null
  const link = `${window.location.origin}/t/${table.code}`
  const reissue = async () => {
    const { data, error } = await supabase.rpc('issue_table_code', { p_table: table.id })
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('code_reissued')); onChanged({ ...table, code: data as string, code_issued_at: new Date().toISOString() })
  }
  const del = async () => {
    const { error } = await supabase.from('dining_tables').delete().eq('id', table.id)
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('deleted')); onClose(); onChanged(table)
  }
  return (
    <Modal open onClose={onClose} title={`${t('table')} ${table.label} · ${pick(zone, 'name')}`}
      footer={<>
        <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={del}>{t('delete')}</Button>
        <Button variant="outline" icon={<Pencil className="size-4" />} onClick={onEdit}>{t('edit')}</Button>
        <Button icon={<RefreshCw className="size-4" />} onClick={reissue}>{t('reissue_code')}</Button>
      </>}>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div className="rounded-3xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-ink-100"><QRCodeSVG value={link} size={176} fgColor="#1c252c" /></div>
        <div className="min-w-0 flex-1 space-y-3 text-sm">
          <div><div className="text-xs text-ink-500">{t('table_code')} (NFC / QR)</div><div className="font-mono text-2xl font-bold tracking-wider">{table.code}</div><div className="text-xs text-ink-400">{t('issued')} {fmtDateTime(table.code_issued_at, lang)}</div></div>
          <div className="flex items-center gap-2 rounded-xl bg-blush-50 p-2.5"><Nfc className="size-4 shrink-0 text-copper-600" /><span className="truncate font-mono text-xs" dir="ltr">{link}</span>
            <button onClick={() => { navigator.clipboard?.writeText(link); toast.success(t('copied')) }} className="ms-auto text-ink-500"><Copy className="size-4" /></button>
            <a href={link} target="_blank" className="text-ink-500"><ExternalLink className="size-4" /></a></div>
          {table.foodics_id && <div className="flex items-center gap-2 text-xs text-ink-500"><ArrowLeftRight className="size-3.5" />{t('foodics_mapped')} <span className="font-mono">{table.foodics_id}</span></div>}
          <div className="text-xs text-ink-500">{t('reissue_hint')}</div>
        </div>
      </div>
    </Modal>
  )
}

/** Caterer back office: activate/deactivate items and set stock per lounge (null = not counted per lounge). */
function LoungeStock({ lounges }: { lounges: Lounge[] }) {
  const { t, pick } = useI18n()
  const [lid, setLid] = useState<string>('')
  const l = lounges.find((x) => x.id === lid) || lounges[0]
  const items = useQuery<any[]>(() => supabase.from('menu_items').select('id, name_ar, name_en, available, category_id, menu_categories(name_ar, name_en, active)').order('name_ar'))
  const lm = useQuery<any[]>(() => l ? supabase.from('lounge_menu').select('*').eq('lounge_id', l.id) : Promise.resolve({ data: [], error: null }) as any, [l?.id])
  useRealtime(['lounge_menu'], () => lm.refetch(), 'lm')
  const [q, setQ] = useState('')
  if (!l) return <Card><Empty /></Card>
  const row = (id: string) => (lm.data || []).find((x) => x.menu_item_id === id)
  const upsert = async (id: string, patch: any) => {
    const cur = row(id) || { active: true, stock_qty: null }
    const { error } = await supabase.from('lounge_menu').upsert({ lounge_id: l.id, menu_item_id: id, active: cur.active, stock_qty: cur.stock_qty, ...patch })
    if (error) toast.error(t(errKey(error))); else lm.refetch()
  }
  const list = (items.data || []).filter((i) => !q || `${i.name_ar} ${i.name_en}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 p-4">
        <Boxes className="size-5 text-copper-600" />
        <div className="flex gap-1 rounded-full bg-ink-100 p-1">
          {lounges.map((x) => <button key={x.id} onClick={() => setLid(x.id)} className={cx('rounded-full px-3 py-1.5 text-sm', l.id === x.id ? 'bg-white shadow-sm' : 'text-ink-500')}>{pick(x, 'name')}</button>)}
        </div>
        <span className="flex-1" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="h-10 max-w-xs rounded-full" />
      </div>
      <div className="px-4 py-2 text-xs text-ink-500">{t('lounge_stock_hint')}</div>
      <div className="divide-y divide-ink-100">
        {list.map((i) => {
          const r = row(i.id); const active = r ? r.active : true
          const off = !i.available || i.menu_categories?.active === false
          return (
            <div key={i.id} className={cx('flex items-center gap-4 px-4 py-2.5', (!active || off) && 'bg-ink-100/40')}>
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{pick(i, 'name')}</div><div className="text-xs text-ink-500">{pick(i.menu_categories, 'name')}{off && <> · <span className="text-danger-600">{t('inactive_global')}</span></>}</div></div>
              <input type="number" min={0} placeholder="∞" defaultValue={r?.stock_qty ?? ''} key={`${i.id}-${r?.stock_qty}`}
                onBlur={(e) => { const v = e.target.value === '' ? null : Math.max(0, +e.target.value); if (v !== (r?.stock_qty ?? null)) upsert(i.id, { stock_qty: v }) }}
                className={cx('h-9 w-24 rounded-lg border px-2 text-center text-sm num outline-none focus:border-copper-500', r?.stock_qty === 0 ? 'border-danger-600 text-danger-600' : 'border-ink-200')} />
              <Toggle checked={active} onChange={(v) => upsert(i.id, { active: v })} />
            </div>
          )
        })}
      </div>
    </Card>
  )
}
