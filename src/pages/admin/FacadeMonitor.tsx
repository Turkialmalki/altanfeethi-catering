import { useEffect } from 'react'
import { CheckCircle2, XCircle, Clock3, PlugZap } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { fmtDateTime } from '../../lib/format'
import { Badge, Card, Stat, Table, Td, cx } from '../../components/ui'

const STEP: Record<string, [string, string]> = {
  confirmed: ['قبله المطبخ', 'Kitchen accepted'], preparing: ['قيد التحضير', 'In progress'], ready: ['جاهز', 'Ready'],
  served: ['تم التسليم', 'Delivered'], completed: ['مغلق', 'Closed'], cancelled: ['ملغي', 'Cancelled'],
}
const CALL: Record<string, [string, string]> = {
  'category/listcategories': ['قائمة التصنيفات', 'Categories'], 'category/categorybyid': ['تصنيف', 'One category'],
  'product/listproducts': ['قائمة الأطباق', 'Dishes'], 'product/productbyid': ['طبق', 'One dish'],
  'modifieroptions/modifieroptions': ['الإضافات', 'Extras'], 'modifieroptions/modifieroptionsbyid': ['إضافة', 'One extra'],
  'table/tablebyid': ['طاولة', 'Table'], 'table/listtables': ['الطاولات', 'Tables'],
  'branch/listbranches': ['الصالات', 'Lounges'], 'branch/branchbyid': ['صالة', 'One lounge'], 'order/createorder': ['طلب جديد', 'New order'],
}

/** Live view of the Foodics facade: what the ALTANFEETHI API asked for, and every status sent back to CRM. */
export default function FacadeMonitor() {
  const { lang } = useI18n()
  const L = lang === 'ar' ? 0 : 1
  const calls = useQuery<any[]>(() => supabase.from('fx_request_log').select('*').order('id', { ascending: false }).limit(60))
  const updates = useQuery<any[]>(() => supabase.from('fx_webhook_outbox').select('*, orders(number, table_label)').order('id', { ascending: false }).limit(60))
  const settings = useQuery<any>(() => supabase.from('fx_settings').select('*').maybeSingle())
  useEffect(() => { const x = setInterval(() => { calls.refetch(); updates.refetch() }, 10000); return () => clearInterval(x) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const today = new Date().toDateString()
  const todays = (calls.data || []).filter((c) => new Date(c.at).toDateString() === today)
  const orders = todays.filter((c) => c.method === 'POST' && c.ok)
  const sent = (updates.data || []).filter((u) => u.last_status >= 200 && u.last_status < 300)
  const failed = (updates.data || []).filter((u) => !u.sent_at && !u.superseded && u.attempts > 0 && !(u.last_status >= 200 && u.last_status < 300))
  const callName = (p: string) => { const k = p.toLowerCase().replace(/^\/?api\//, ''); return CALL[k]?.[L] || p }
  const on = settings.data?.webhook_enabled

  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center gap-4 p-5">
        <span className={cx('grid size-12 place-items-center rounded-2xl', on ? 'bg-success-100 text-success-600' : 'bg-ink-100 text-ink-500')}><PlugZap className="size-6" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-lg font-semibold">{L ? 'Foodics facade' : 'بديل Foodics'}</div>
          <div className="text-sm text-ink-500">{L ? 'The ALTANFEETHI API calls this platform instead of Foodics. Status updates go back to CRM through the Foodics webhook.' : 'يستدعي تطبيق التنفيذي هذه المنصة بدلاً من Foodics، وتعود تحديثات الحالة إلى CRM عبر Webhook الخاص بـ Foodics.'}</div>
        </div>
        <Badge tone={on ? 'success' : 'neutral'}>{on ? (L ? 'Updates to CRM: on' : 'التحديثات إلى CRM: مفعّلة') : (L ? 'Updates to CRM: off' : 'التحديثات إلى CRM: متوقفة')}</Badge>
      </Card>

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label={L ? 'Calls today' : 'الاستدعاءات اليوم'} value={todays.length} />
        <Stat label={L ? 'Orders received today' : 'الطلبات المستلمة اليوم'} value={orders.length} />
        <Stat label={L ? 'Updates accepted by CRM' : 'تحديثات قبلها CRM'} value={sent.length} />
        <Stat label={L ? 'Updates failing' : 'تحديثات متعثرة'} value={failed.length} />
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-3">
          <div className="font-semibold">{L ? 'Status updates sent to CRM' : 'تحديثات الحالة المرسلة إلى CRM'}</div>
          <div className="text-xs text-ink-500">{L ? 'A green 200 means the webhook accepted the update.' : 'الرمز 200 باللون الأخضر يعني أن الـ Webhook قَبِل التحديث.'}</div>
        </div>
        <Table head={[L ? 'Time' : 'الوقت', L ? 'Order' : 'الطلب', L ? 'Step' : 'الخطوة', L ? 'Reply' : 'الرد', L ? 'Tries' : 'المحاولات']}>
          {(updates.data || []).map((u) => {
            const ok = u.last_status >= 200 && u.last_status < 300
            return (
              <tr key={u.id}>
                <Td className="whitespace-nowrap text-xs">{fmtDateTime(u.last_attempt_at || u.created_at, lang)}</Td>
                <Td><span className="font-medium">{u.orders?.number}</span> <span className="text-xs text-ink-400">{u.orders?.table_label}</span></Td>
                <Td>{STEP[u.order_status]?.[L] || u.order_status}</Td>
                <Td>
                  {ok ? <span className="inline-flex items-center gap-1 text-success-600"><CheckCircle2 className="size-4" />{u.last_status}</span>
                    : u.last_status ? <span className="inline-flex items-center gap-1 text-danger-600"><XCircle className="size-4" />{u.last_status}</span>
                    : <span className="inline-flex items-center gap-1 text-ink-400"><Clock3 className="size-4" />{L ? 'waiting' : 'بالانتظار'}</span>}
                  {u.last_error && !ok && <div className="mt-0.5 max-w-xs truncate text-[11px] text-ink-400" title={u.last_error}>{u.last_error}</div>}
                </Td>
                <Td className="num">{u.attempts}</Td>
              </tr>
            )
          })}
        </Table>
        {!updates.loading && !(updates.data || []).length && <div className="p-6 text-center text-sm text-ink-400">{L ? 'No updates yet' : 'لا توجد تحديثات بعد'}</div>}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-3">
          <div className="font-semibold">{L ? 'Calls from the ALTANFEETHI API' : 'استدعاءات تطبيق التنفيذي'}</div>
          <div className="text-xs text-ink-500">{L ? 'Every request the API made to the facade, newest first.' : 'كل طلب أرسله التطبيق إلى البديل، الأحدث أولاً.'}</div>
        </div>
        <Table head={[L ? 'Time' : 'الوقت', L ? 'Call' : 'الاستدعاء', L ? 'Result' : 'النتيجة', 'ms']}>
          {(calls.data || []).map((c) => (
            <tr key={c.id}>
              <Td className="whitespace-nowrap text-xs">{fmtDateTime(c.at, lang)}</Td>
              <Td><span className="font-medium">{callName(c.path)}</span> <span className="font-mono text-[11px] text-ink-400" dir="ltr">{c.method} {c.path}</span></Td>
              <Td>{c.ok ? <span className="inline-flex items-center gap-1 text-success-600"><CheckCircle2 className="size-4" />{c.http_status}</span>
                : <span className="inline-flex items-center gap-1 text-danger-600"><XCircle className="size-4" />{c.http_status}<span className="ms-1 max-w-xs truncate text-[11px]" title={c.error}>{c.error}</span></span>}</Td>
              <Td className="num text-xs">{c.ms}</Td>
            </tr>
          ))}
        </Table>
        {!calls.loading && !(calls.data || []).length && <div className="p-6 text-center text-sm text-ink-400">{L ? 'No calls yet' : 'لا توجد استدعاءات بعد'}</div>}
      </Card>
    </div>
  )
}
