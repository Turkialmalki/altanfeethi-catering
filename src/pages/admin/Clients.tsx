import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Landmark, Building2, User, Phone, Mail } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { money } from '../../lib/format'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, SearchInput, Select, Tabs, Textarea } from '../../components/ui'

const icons: Record<string, any> = { government: Landmark, corporate: Building2, individual: User }
const label: Record<string, [string, string]> = { government: ['جهة حكومية', 'Government'], corporate: ['شركة', 'Corporate'], individual: ['فرد', 'Individual'] }

export default function Clients() {
  const { t, lang } = useI18n()
  const [type, setType] = useState('all')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<any>(null)
  const data = useQuery<any[]>(() => supabase.from('clients').select('*, events(count), invoices(total, paid, status)').order('name'))
  const rows = useMemo(() => (data.data || []).filter((c) => (type === 'all' || c.client_type === type) && (!q || `${c.name} ${c.contact_person} ${c.phone}`.toLowerCase().includes(q.toLowerCase()))), [data.data, type, q])
  const save = async () => {
    const row = { name: edit.name, client_type: edit.client_type, contact_person: edit.contact_person, phone: edit.phone, email: edit.email, vat_number: edit.vat_number, address: edit.address, notes: edit.notes }
    const r = edit.id ? await supabase.from('clients').update(row).eq('id', edit.id) : await supabase.from('clients').insert(row)
    if (r.error) return toast.error(r.error.message)
    setEdit(null); data.refetch(); toast.success(t('saved'))
  }
  return (
    <div>
      <PageHeader title={t('nav_clients')} sub={`${(data.data || []).length}`} actions={<Button icon={<Plus className="size-4" />} onClick={() => setEdit({ name: '', client_type: 'corporate' })}>{t('add')}</Button>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={type} onChange={setType} items={[{ value: 'all', label: t('all') }, ...Object.keys(label).map((k) => ({ value: k, label: label[k][lang === 'ar' ? 0 : 1] }))]} />
        <SearchInput value={q} onChange={setQ} />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((c) => {
          const I = icons[c.client_type]
          const billed = (c.invoices || []).filter((i: any) => i.status !== 'void').reduce((s: number, i: any) => s + +i.total, 0)
          const due = (c.invoices || []).filter((i: any) => i.status !== 'void').reduce((s: number, i: any) => s + (+i.total - +i.paid), 0)
          return (
            <Card key={c.id} className="cursor-pointer p-5 transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-pop)]" onClick={() => setEdit(c)}>
              <div className="flex items-start gap-3">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-ink-900 text-copper-400"><I className="size-5" /></div>
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{c.name}</div><div className="text-sm text-ink-500">{c.contact_person}</div></div>
                <Badge tone={c.client_type === 'government' ? 'dark' : c.client_type === 'corporate' ? 'copper' : 'neutral'}>{label[c.client_type][lang === 'ar' ? 0 : 1]}</Badge>
              </div>
              <div className="mt-3 space-y-1 text-xs text-ink-500">{c.phone && <div className="flex items-center gap-1.5" dir="ltr"><Phone className="size-3.5" />{c.phone}</div>}{c.email && <div className="flex items-center gap-1.5"><Mail className="size-3.5" />{c.email}</div>}</div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-ink-100 pt-3 text-center">
                <div><div className="text-xs text-ink-400">{t('events')}</div><div className="font-semibold num">{c.events?.[0]?.count || 0}</div></div>
                <div><div className="text-xs text-ink-400">{t('total')}</div><div className="text-sm font-semibold num">{money(billed, lang, false)}</div></div>
                <div><div className="text-xs text-ink-400">{t('balance')}</div><div className={`text-sm font-semibold num ${due > 0 ? 'text-warning-600' : ''}`}>{money(due, lang, false)}</div></div>
              </div>
            </Card>
          )
        })}
      </div>
      {edit && (
        <Modal open onClose={() => setEdit(null)} wide title={edit.id ? t('edit') : t('add')} footer={<Button onClick={save}>{t('save')}</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('name')}><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label={t('type')}><Select value={edit.client_type} onChange={(e) => setEdit({ ...edit, client_type: e.target.value })}>{Object.keys(label).map((k) => <option key={k} value={k}>{label[k][lang === 'ar' ? 0 : 1]}</option>)}</Select></Field>
            {[['contact_person', 'full_name'], ['phone', 'phone'], ['email', 'email'], ['vat_number', 'vat_no'], ['address', 'address']].map(([k, l]) => (
              <Field key={k} label={t(l)}><Input value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>
            ))}
            <Field label={t('notes')} className="sm:col-span-2"><Textarea value={edit.notes || ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  )
}
