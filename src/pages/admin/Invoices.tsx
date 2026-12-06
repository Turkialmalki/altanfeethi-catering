import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Printer, CreditCard, Wallet, FileCheck2, AlertCircle } from 'lucide-react'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { money, fmtDate } from '../../lib/format'
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, SkeletonRows, Stat, Table, Tabs, Td, statusTone } from '../../components/ui'

export default function Invoices() {
  const { t, lang } = useI18n()
  const [tab, setTab] = useState('all')
  const [q, setQ] = useState('')
  const [pay, setPay] = useState<any>(null)
  const data = useQuery<any[]>(() => supabase.from('invoices').select('*, clients(name), orders(number), events(title)').order('issued_at', { ascending: false }).limit(500))
  const rows = useMemo(() => (data.data || []).filter((i) => (tab === 'all' || i.status === tab) && (!q || `${i.number} ${i.clients?.name} ${i.events?.title}`.toLowerCase().includes(q.toLowerCase()))), [data.data, tab, q])
  const all = data.data || []
  const sum = (f: (i: any) => number) => all.filter((i) => i.status !== 'void').reduce((s, i) => s + f(i), 0)
  return (
    <div>
      <PageHeader title={t('nav_invoices')} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t('total')} value={money(sum((i) => +i.total), lang)} icon={<FileCheck2 className="size-5" />} tone="dark" />
        <Stat label={t('paid')} value={money(sum((i) => +i.paid), lang)} icon={<Wallet className="size-5" />} tone="success" />
        <Stat label={t('balance')} value={money(sum((i) => +i.total - +i.paid), lang)} icon={<AlertCircle className="size-5" />} tone="warning" />
        <Stat label={t('vat')} value={money(sum((i) => +i.vat), lang)} icon={<CreditCard className="size-5" />} />
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} items={['all', 'issued', 'partially_paid', 'paid', 'void'].map((s) => ({ value: s, label: s === 'all' ? t('all') : t(`inv_${s}`) }))} />
        <SearchInput value={q} onChange={setQ} />
      </div>
      <Card>
        {data.loading ? <SkeletonRows /> : rows.length === 0 ? <Empty /> : (
          <Table head={['#', t('date'), t('client'), t('event') + ' / ' + t('order'), t('total'), t('paid'), t('balance'), t('status'), '']}>
            {rows.map((i) => (
              <tr key={i.id} className="hover:bg-blush-50">
                <Td className="font-medium num">{i.number}</Td><Td className="text-ink-500">{fmtDate(i.issued_at, lang)}</Td>
                <Td>{i.clients?.name || '—'}</Td><Td className="text-ink-500">{i.events?.title || i.orders?.number || '—'}</Td>
                <Td className="font-medium num">{money(i.total, lang)}</Td><Td className="num text-success-600">{money(i.paid, lang)}</Td>
                <Td className="num">{money(i.total - i.paid, lang)}</Td>
                <Td><Badge tone={statusTone(i.status)}>{t(`inv_${i.status}`)}</Badge></Td>
                <Td><div className="flex justify-end gap-1">
                  {['issued', 'partially_paid'].includes(i.status) && <Button size="sm" variant="outline" onClick={() => setPay(i)}>{t('record_payment')}</Button>}
                  <a href={`/print/invoice/${i.id}`} target="_blank"><Button size="sm" variant="ghost" icon={<Printer className="size-4" />} /></a>
                </div></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {pay && <PaymentModal inv={pay} onClose={() => { setPay(null); data.refetch() }} />}
    </div>
  )
}

function PaymentModal({ inv, onClose }: { inv: any; onClose: () => void }) {
  const { t, lang } = useI18n()
  const [f, setF] = useState({ amount: String((inv.total - inv.paid).toFixed(2)), method: 'bank_transfer', ref: '' })
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('record_payment', { p_invoice: inv.id, p_amount: +f.amount, p_method: f.method, p_ref: f.ref || null })
    setBusy(false)
    if (error) return toast.error(t(errKey(error)))
    toast.success(t('saved')); onClose()
  }
  return (
    <Modal open onClose={onClose} title={<span className="num">{t('record_payment')} · {inv.number}</span>} footer={<Button loading={busy} onClick={go}>{t('save')}</Button>}>
      <div className="mb-4 rounded-xl bg-blush-50 p-3 text-sm">{t('balance')}: <span className="font-semibold num">{money(inv.total - inv.paid, lang)}</span></div>
      <div className="space-y-4">
        <Field label={t('amount')}><Input type="number" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label={t('method')}><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="bank_transfer">تحويل بنكي / Bank transfer</option><option value="sadad">سداد / SADAD</option><option value="mada">مدى / mada</option><option value="card">Card</option><option value="cash">نقداً / Cash</option></Select></Field>
        <Field label="Reference"><Input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}
