import { useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { Printer } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { fmtDateTime, fmtDate } from '../../lib/format'
import { Button, SkeletonRows } from '../../components/ui'

const n2 = (v: any) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Bilingual simplified tax invoice with ZATCA phase-1 TLV QR. */
export default function InvoicePrint() {
  const { id } = useParams()
  const { t, lang } = useI18n()
  const inv = useQuery<any>(() => supabase.from('invoices').select('*, invoice_items(*), clients(*), payments(*), events(title, number), orders(number, table_label)').eq('id', id!).single(), [id])
  const s = useQuery<any>(() => supabase.from('settings').select('*').eq('id', 1).single())
  const i = inv.data, c = s.data
  if (!i || !c) return <SkeletonRows n={10} />
  return (
    <div className="min-h-full bg-ink-100 py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-3xl justify-end gap-2 px-4"><Button icon={<Printer className="size-4" />} onClick={() => window.print()}>{t('print')}</Button></div>
      <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-pop)] print:rounded-none print:shadow-none">
        <div className="hero-dark flex items-center justify-between px-8 py-6 text-white print:[print-color-adjust:exact]">
          <img src="/brand/cuisine-ar-light.png" className="h-14" alt="" />
          <div className="text-end">
            <div className="text-xl font-semibold">فاتورة ضريبية مبسطة</div>
            <div className="text-sm text-white/60">Simplified Tax Invoice</div>
            <div className="mt-1 font-semibold text-copper-300 num">{i.number}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-6 px-8 py-6 text-sm">
          <div>
            <div className="text-xs text-ink-400">المورد / Seller</div>
            <div className="mt-1 font-semibold">{c.company_name_ar}</div><div>{c.company_name_en}</div>
            <div className="mt-1 text-ink-500">{c.address_ar} · {c.phone}</div>
            <div className="mt-1 num">الرقم الضريبي / VAT: {c.vat_number}</div>
            <div className="num">س.ت / CR: {c.cr_number}</div>
          </div>
          <div>
            <div className="text-xs text-ink-400">العميل / Customer</div>
            <div className="mt-1 font-semibold">{i.clients?.name || 'عميل نقدي / Cash customer'}</div>
            {i.clients?.vat_number && <div className="num">VAT: {i.clients.vat_number}</div>}
            {i.clients?.address && <div className="text-ink-500">{i.clients.address}</div>}
            <div className="mt-2 num">تاريخ الإصدار / Issued: {fmtDateTime(i.issued_at, lang)}</div>
            {i.events && <div>المناسبة / Event: {i.events.title}</div>}
            {i.orders && <div className="num">الطلب / Order: {i.orders.number}{i.orders.table_label ? ` · ${i.orders.table_label}` : ''}</div>}
          </div>
        </div>
        <div className="px-8">
          <table className="w-full text-sm">
            <thead><tr className="border-y border-ink-200 bg-blush-50 text-xs text-ink-500 print:[print-color-adjust:exact]">
              <th className="px-3 py-2 text-start">البيان / Description</th><th className="px-3 py-2 text-center">الكمية / Qty</th><th className="px-3 py-2 text-end">السعر / Price</th><th className="px-3 py-2 text-end">المبلغ / Amount</th>
            </tr></thead>
            <tbody className="divide-y divide-ink-100">
              {i.invoice_items.map((x: any) => (
                <tr key={x.id}><td className="px-3 py-2">{x.description}</td><td className="px-3 py-2 text-center num">{Number(x.qty)}</td><td className="px-3 py-2 text-end num">{n2(x.unit_price)}</td><td className="px-3 py-2 text-end num">{n2(x.line_total)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-end justify-between gap-6 px-8 py-6">
          <div className="text-center">
            {i.qr_tlv && <QRCodeSVG value={i.qr_tlv} size={132} level="M" fgColor="#1C252C" />}
            <div className="mt-2 max-w-40 text-[10px] text-ink-400">{t('zatca_note')}</div>
          </div>
          <div className="w-72 space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-ink-500">الإجمالي قبل الضريبة / Subtotal</span><span className="num">{n2(i.subtotal)}</span></div>
            {Number(i.discount) > 0 && <div className="flex justify-between"><span className="text-ink-500">الخصم / Discount</span><span className="num">-{n2(i.discount)}</span></div>}
            <div className="flex justify-between"><span className="text-ink-500">ضريبة القيمة المضافة 15٪ / VAT</span><span className="num">{n2(i.vat)}</span></div>
            <div className="flex justify-between rounded-xl brand-gradient px-3 py-2 text-base font-semibold text-white print:[print-color-adjust:exact]"><span>الإجمالي / Total (SAR)</span><span className="num">{n2(i.total)}</span></div>
            <div className="flex justify-between pt-1"><span className="text-ink-500">المدفوع / Paid</span><span className="num">{n2(i.paid)}</span></div>
            <div className="flex justify-between font-medium"><span>المتبقي / Balance</span><span className="num">{n2(i.total - i.paid)}</span></div>
          </div>
        </div>
        {i.payments?.length > 0 && (
          <div className="border-t border-ink-100 px-8 py-4 text-xs text-ink-500">
            {i.payments.map((p: any) => <div key={p.id} className="num">✓ {fmtDate(p.paid_at, lang)} · {p.method} · {n2(p.amount)} {p.reference ? `· ${p.reference}` : ''}</div>)}
          </div>
        )}
        <div className="bg-blush-50 px-8 py-3 text-center text-[11px] text-ink-400 print:[print-color-adjust:exact]">شكراً لاختياركم التنفيذي · Thank you for choosing Altanfeethi</div>
      </div>
    </div>
  )
}
