import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Receipt, XCircle, MonitorPlay, ConciergeBell, ShieldOff, Hourglass, Coffee, CookingPot } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase, errKey } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery, useRealtime } from '../../lib/hooks'
import { money, fmtDateTime } from '../../lib/format'
import { Badge, Button, Card, Modal, PageHeader, SearchInput, SkeletonRows, Table, Tabs, Td, statusTone, Empty } from '../../components/ui'
import { CheckoutModal } from '../app/Waiter'
import { LateIcon } from './Dashboard'

export default function Orders() {
  const { t, lang } = useI18n()
  const [tab, setTab] = useState('active')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<any>(null)
  const [pay, setPay] = useState<any>(null)
  const data = useQuery<any[]>(() => supabase.from('orders')
    .select('*, profiles!orders_waiter_id_fkey(full_name), clients(name), events(title), invoices(id, number), order_items(*)')
    .order('created_at', { ascending: false }).limit(300))
  useRealtime(['orders', 'order_items'], () => data.refetch(), 'orders')
  const rows = useMemo(() => (data.data || []).filter((o) =>
    (tab === 'all' || (tab === 'late' ? o.kitchen_late : tab === 'active' ? ['pending', 'confirmed', 'preparing', 'ready', 'served'].includes(o.status) : o.status === tab)) &&
    (!q || `${o.number} ${o.table_label} ${o.clients?.name} ${o.profiles?.full_name}`.toLowerCase().includes(q.toLowerCase()))), [data.data, tab, q])
  const count = (s: string) => (data.data || []).filter((o) => s === 'late' ? o.kitchen_late : s === 'active' ? ['pending', 'confirmed', 'preparing', 'ready', 'served'].includes(o.status) : o.status === s).length
  const cancel = async (id: string) => { const { error } = await supabase.rpc('set_order_status', { p_order: id, p_status: 'cancelled' }); if (error) toast.error(t(errKey(error))); else { setSel(null); data.refetch() } }

  return (
    <div>
      <PageHeader title={t('nav_orders')} sub={`${(data.data || []).length} ${t('orders')}`}
        actions={<>
          <Link to="/app/waiter"><Button variant="outline" icon={<ConciergeBell className="size-4" />}>{t('new_order')}</Button></Link>
          <Link to="/kds"><Button variant="dark" icon={<MonitorPlay className="size-4" />}>{t('nav_kds')}</Button></Link>
        </>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} items={[
          { value: 'active', label: t('live'), count: count('active') }, { value: 'pending', label: t('st_pending'), count: count('pending') }, { value: 'late', label: <span className="inline-flex items-center gap-1"><Hourglass className="size-3.5" />{t('kitchen_late_tab')}</span> as any, count: count('late') },
          { value: 'completed', label: t('st_completed'), count: count('completed') }, { value: 'cancelled', label: t('st_cancelled'), count: count('cancelled') }, { value: 'all', label: t('all') },
        ]} />
        <SearchInput value={q} onChange={setQ} />
      </div>
      <Card>
        {data.loading ? <SkeletonRows /> : rows.length === 0 ? <Empty /> : (
          <Table head={['#', t('date'), t('type'), t('table'), t('client'), t('channel'), t('items'), t('total'), t('status')]}>
            {rows.map((o) => (
              <tr key={o.id} onClick={() => setSel(o)} className="cursor-pointer hover:bg-blush-50">
                <Td className="font-medium num"><span className="inline-flex items-center gap-1.5">{o.number}{o.kitchen_late && <LateIcon />}{o.guest_verified_by === 'bypass' && <span title={t('bypassed_guest')}><ShieldOff className="size-3.5 text-warning-600" /></span>}</span></Td>
                <Td className="text-ink-500 whitespace-nowrap">{fmtDateTime(o.created_at, lang)}</Td>
                <Td>{t(`ot_${o.order_type}`)}</Td>
                <Td>{o.table_label || o.events?.title || '—'}</Td>
                <Td>{o.clients?.name || '—'}</Td>
                <Td className="text-ink-500">{o.profiles?.full_name || t(`ch_${o.channel}`)}</Td>
                <Td className="num">{o.order_items.length}</Td>
                <Td className="font-medium num whitespace-nowrap">{money(o.total, lang)}</Td>
                <Td><Badge tone={statusTone(o.status)} dot>{t(`st_${o.status}`)}</Badge></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {sel && (
        <Modal open onClose={() => setSel(null)} title={<span className="num">{t('order')} {sel.number}</span>} wide
          footer={<>
            {!['completed', 'cancelled'].includes(sel.status) && <Button variant="outline" icon={<XCircle className="size-4" />} onClick={() => cancel(sel.id)}>{t('cancel_order')}</Button>}
            {sel.invoices?.length ? <a href={`/print/invoice/${sel.invoices[0].id}`} target="_blank"><Button variant="dark" icon={<Receipt className="size-4" />}>{t('invoice')} {sel.invoices[0].number}</Button></a>
              : ['ready', 'served', 'completed'].includes(sel.status) && <Button icon={<Receipt className="size-4" />} onClick={() => { setPay(sel); setSel(null) }}>{t('create_invoice')}</Button>}
          </>}>
          <div className="mb-4 flex flex-wrap gap-2"><Badge tone={statusTone(sel.status)} dot>{t(`st_${sel.status}`)}</Badge><Badge>{t(`ot_${sel.order_type}`)}</Badge><Badge tone="copper">{t(`ch_${sel.channel}`)}</Badge>{sel.table_label && <Badge tone="dark">{sel.table_label}</Badge>}{sel.guest_verified_by === 'bypass' && <Badge tone="warning"><ShieldOff className="me-1 inline size-3" />{t('bypassed_guest')}</Badge>}</div>
          {sel.kitchen_late && <div className="mb-4 flex items-center gap-3 rounded-2xl bg-danger-100 px-4 py-3 text-sm text-danger-600"><LateIcon className="bg-white" /><span>{t('kitchen_late_hint')}{sel.kitchen_accepted_at && <> · {t('accepted_after')} <b className="num">{Math.round((new Date(sel.kitchen_accepted_at).getTime() - new Date(sel.created_at).getTime()) / 60000)}</b> {t('minutes')}</>}</span></div>}
          <Table head={[t('item'), t('station'), t('qty'), t('price'), t('status')]}>
            {sel.order_items.map((i: any) => (
              <tr key={i.id}>
                <Td><div className="font-medium">{lang === 'ar' ? i.name_ar : i.name_en}</div>{i.modifiers?.length > 0 && <div className="text-xs text-copper-700">+ {i.modifiers.map((m: any) => lang === 'ar' ? m.name_ar : m.name_en).join('، ')}</div>}{i.notes && <div className="text-xs text-ink-500">{i.notes}</div>}</Td>
                <Td><span className="inline-flex items-center gap-1.5">{i.device === 'bar' ? <Coffee className="size-3.5 text-ink-400" /> : <CookingPot className="size-3.5 text-ink-400" />}{t(`device_${i.device || 'kitchen'}`)} · {t(`station_${i.station}`)}</span></Td><Td className="num">{i.qty}</Td><Td className="num">{money(i.unit_price * i.qty, lang)}</Td>
                <Td><Badge tone={statusTone(i.status)}>{t(`st_${i.status}`)}</Badge></Td>
              </tr>
            ))}
          </Table>
          <div className="ms-auto mt-4 max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-ink-500">{t('subtotal')}</span><span className="num">{money(sel.subtotal, lang)}</span></div>
            <div className="flex justify-between"><span className="text-ink-500">{t('vat')}</span><span className="num">{money(sel.vat, lang)}</span></div>
            <div className="flex justify-between border-t border-ink-100 pt-1 text-base font-semibold"><span>{t('total')}</span><span className="num">{money(sel.total, lang)}</span></div>
          </div>
        </Modal>
      )}
      <CheckoutModal order={pay} onClose={() => { setPay(null); data.refetch() }} />
    </div>
  )
}
