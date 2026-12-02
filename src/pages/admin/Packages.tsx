import { useState } from 'react'
import { toast } from 'sonner'
import { Plus, Pencil, Users, PackageCheck } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { money } from '../../lib/format'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Textarea, Toggle, cx } from '../../components/ui'

export default function Packages() {
  const { t, lang, pick } = useI18n()
  const [edit, setEdit] = useState<any>(null)
  const pk = useQuery<any[]>(() => supabase.from('packages').select('*, package_items(menu_item_id, menu_items(name_ar, name_en))').order('price_per_person'))
  return (
    <div>
      <PageHeader title={t('nav_packages')} actions={<Button icon={<Plus className="size-4" />} onClick={() => setEdit({ name_ar: '', name_en: '', price_per_person: 100, min_guests: 20, active: true, package_items: [] })}>{t('add')}</Button>} />
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {(pk.data || []).map((p, i) => (
          <Card key={p.id} className={cx('overflow-hidden', !p.active && 'opacity-60')}>
            <div className={cx('relative p-6 text-white', i % 2 ? 'hero-dark' : 'brand-gradient')}>
              <PackageCheck className="mb-4 size-7 text-white/80" />
              <div className="text-xl font-semibold">{pick(p, 'name')}</div>
              <div className="mt-1 text-sm text-white/70">{pick(p, 'desc')}</div>
              <div className="mt-4 text-3xl font-semibold num">{money(p.price_per_person, lang)}<span className="text-sm font-normal text-white/60"> / {t('per_person')}</span></div>
              <button onClick={() => setEdit(p)} className="absolute end-4 top-4 rounded-full bg-white/15 p-2"><Pencil className="size-4" /></button>
            </div>
            <div className="p-5">
              <div className="mb-3 flex items-center gap-2 text-sm text-ink-500"><Users className="size-4" />{t('min_guests')}: <span className="num">{p.min_guests}</span></div>
              <div className="flex flex-wrap gap-1.5">{p.package_items.map((x: any) => <Badge key={x.menu_item_id} tone="copper">{pick(x.menu_items, 'name')}</Badge>)}</div>
            </div>
          </Card>
        ))}
      </div>
      {edit && <PackageForm pkg={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); pk.refetch() }} />}
    </div>
  )
}

function PackageForm({ pkg, onClose, onSaved }: { pkg: any; onClose: () => void; onSaved: () => void }) {
  const { t, pick } = useI18n()
  const items = useQuery<any[]>(() => supabase.from('menu_items').select('id, name_ar, name_en, category_id, menu_categories(name_ar, name_en, sort)').order('name_ar'))
  const [f, setF] = useState({ ...pkg })
  const [sel, setSel] = useState<string[]>(pkg.package_items.map((x: any) => x.menu_item_id))
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const row = { name_ar: f.name_ar, name_en: f.name_en, desc_ar: f.desc_ar, desc_en: f.desc_en, price_per_person: +f.price_per_person, min_guests: +f.min_guests, active: f.active }
    const r = pkg.id ? await supabase.from('packages').update(row).eq('id', pkg.id).select().single() : await supabase.from('packages').insert(row).select().single()
    if (r.error) { setBusy(false); return toast.error(r.error.message) }
    await supabase.from('package_items').delete().eq('package_id', r.data.id)
    if (sel.length) await supabase.from('package_items').insert(sel.map((m) => ({ package_id: r.data.id, menu_item_id: m })))
    setBusy(false); toast.success(t('saved')); onSaved()
  }
  return (
    <Modal open onClose={onClose} wide title={pkg.id ? t('edit') : t('add')} footer={<><Button variant="outline" onClick={onClose}>{t('cancel')}</Button><Button loading={busy} onClick={save}>{t('save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('name_ar')}><Input value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} /></Field>
        <Field label={t('name_en')}><Input dir="ltr" value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></Field>
        <Field label={`${t('description')} (AR)`}><Textarea value={f.desc_ar || ''} onChange={(e) => setF({ ...f, desc_ar: e.target.value })} /></Field>
        <Field label={`${t('description')} (EN)`}><Textarea dir="ltr" value={f.desc_en || ''} onChange={(e) => setF({ ...f, desc_en: e.target.value })} /></Field>
        <Field label={`${t('price')} / ${t('per_person')}`}><Input type="number" value={f.price_per_person} onChange={(e) => setF({ ...f, price_per_person: e.target.value })} /></Field>
        <Field label={t('min_guests')}><Input type="number" value={f.min_guests} onChange={(e) => setF({ ...f, min_guests: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} />{t('available')}</label>
      </div>
      <h4 className="mb-2 mt-6 font-semibold">{t('includes')} ({sel.length})</h4>
      <div className="grid gap-2 sm:grid-cols-3">
        {(items.data || []).map((m) => (
          <button key={m.id} onClick={() => setSel(sel.includes(m.id) ? sel.filter((x) => x !== m.id) : [...sel, m.id])}
            className={cx('rounded-xl border px-3 py-2 text-start text-sm transition', sel.includes(m.id) ? 'border-copper-500 bg-blush-100 text-copper-800' : 'border-ink-200 hover:border-ink-300')}>
            {pick(m, 'name')}<div className="text-[11px] text-ink-400">{pick(m.menu_categories, 'name')}</div>
          </button>
        ))}
      </div>
    </Modal>
  )
}
