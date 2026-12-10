import { useParams } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { fmtDateTime, fmtTime, hijri } from '../../lib/format'
import { Button, SkeletonRows } from '../../components/ui'

/** Banquet Event Order — the operational sheet the kitchen and floor team work from. */
export default function BeoPrint() {
  const { id } = useParams()
  const { t, lang, pick } = useI18n()
  const e = useQuery<any>(() => supabase.from('events').select('*, clients(*), venues(*), packages(*, package_items(menu_items(name_ar, name_en, station, allergens, prep_minutes)))').eq('id', id!).single(), [id])
  const staff = useQuery<any[]>(() => supabase.from('event_staff').select('role_label, profiles(full_name, phone, role)').eq('event_id', id!), [id])
  const req = useQuery<any[]>(() => supabase.rpc('event_requirements', { p_event: id }), [id])
  const ev = e.data
  if (!ev) return <SkeletonRows n={10} />
  const items = (ev.packages?.package_items || []).map((x: any) => x.menu_items)
  const byStation = items.reduce((m: Record<string, any[]>, i: any) => ({ ...m, [i.station]: [...(m[i.station] || []), i] }), {})
  const start = new Date(ev.starts_at).getTime()
  const timeline = [
    [-6, 'بدء التحضير في المطبخ المركزي', 'Kitchen production starts'], [-4, 'تحميل المعدات والأطعمة', 'Load equipment & food'], [-3, 'وصول الطاقم وتجهيز الموقع', 'Team arrival & setup'],
    [-1, 'جاهزية البوفيه وركن القهوة', 'Buffet & coffee station ready'], [0, 'وصول الضيوف — بدء الضيافة', 'Guests arrive — service starts'], [1, 'تقديم الأطباق الرئيسية', 'Main course service'],
    [2.5, 'الحلويات والقهوة', 'Desserts & coffee'], [4, 'الانتهاء والتنظيف', 'Wrap-up & breakdown'],
  ] as const
  return (
    <div className="min-h-full bg-ink-100 py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-4xl justify-end px-4"><Button icon={<Printer className="size-4" />} onClick={() => window.print()}>{t('print')}</Button></div>
      <div className="mx-auto max-w-4xl space-y-6 rounded-2xl bg-white p-8 shadow-[var(--shadow-pop)] print:rounded-none print:p-0 print:shadow-none">
        <div className="flex items-start justify-between border-b-4 border-copper-500 pb-5">
          <div>
            <div className="text-xs font-medium tracking-widest text-copper-700">BANQUET EVENT ORDER · أمر تشغيل مناسبة</div>
            <h1 className="mt-1 text-3xl font-semibold">{ev.title}</h1>
            <div className="mt-1 text-ink-500 num">{ev.number} · {ev.clients?.name}</div>
          </div>
          <img src="/brand/cuisine-ar-dark.png" className="h-16" alt="" />
        </div>
        <div className="grid grid-cols-4 gap-3 text-sm">
          {[[t('starts_at'), `${fmtDateTime(ev.starts_at, lang)}`, hijri(ev.starts_at)], [t('guests'), ev.guests, ev.service_style], [t('venue'), ev.venues?.name || ev.venue_text || '—', ev.venues?.address], [t('package'), pick(ev.packages, 'name') || '—', ev.clients?.contact_person]].map(([a, b, c], i) => (
            <div key={i} className="rounded-xl bg-blush-50 p-3 print:[print-color-adjust:exact]"><div className="text-xs text-ink-500">{a}</div><div className="mt-1 font-semibold num">{b}</div><div className="text-xs text-ink-400">{c}</div></div>
          ))}
        </div>
        {ev.notes && <div className="rounded-xl border-s-4 border-warning-600 bg-warning-100 p-3 text-sm print:[print-color-adjust:exact]">{ev.notes}</div>}
        <div className="grid grid-cols-2 gap-6">
          <section>
            <h2 className="mb-2 font-semibold">{t('menu')}</h2>
            {Object.entries(byStation).map(([st, list]: any) => (
              <div key={st} className="mb-3">
                <div className="mb-1 text-xs font-medium text-copper-700">{t(`station_${st}`)}</div>
                {list.map((m: any, i: number) => <div key={i} className="flex justify-between border-b border-dashed border-ink-200 py-1 text-sm"><span>{pick(m, 'name')}</span><span className="text-xs text-warning-600">{m.allergens?.join(', ')}</span></div>)}
              </div>
            ))}
          </section>
          <section>
            <h2 className="mb-2 font-semibold">Timeline · الجدول الزمني</h2>
            {timeline.map(([h, ar, en]) => (
              <div key={h} className="flex gap-3 border-b border-dashed border-ink-200 py-1.5 text-sm">
                <span className="w-14 shrink-0 font-semibold num">{fmtTime(new Date(start + h * 3600e3), lang)}</span><span>{lang === 'ar' ? ar : en}</span>
              </div>
            ))}
            <h2 className="mb-2 mt-5 font-semibold">{t('assigned_staff')}</h2>
            {(staff.data || []).map((s, i) => <div key={i} className="flex justify-between border-b border-dashed border-ink-200 py-1 text-sm"><span>{s.profiles.full_name}</span><span className="text-ink-500">{s.role_label}</span></div>)}
          </section>
        </div>
        <section>
          <h2 className="mb-2 font-semibold">{t('requirements')} — Pull sheet</h2>
          <table className="w-full text-sm">
            <thead><tr className="border-y border-ink-200 text-xs text-ink-500"><th className="py-1.5 text-start">{t('ingredient')}</th><th className="text-end">{t('required')}</th><th className="text-end">{t('on_hand')}</th><th className="w-20 text-center">✓</th></tr></thead>
            <tbody>{(req.data || []).map((r) => (
              <tr key={r.item_id} className="border-b border-ink-100"><td className="py-1">{pick(r, 'name')}</td><td className="text-end num">{Number(r.required).toFixed(2)} {r.unit}</td><td className={`text-end num ${Number(r.shortage) > 0 ? 'font-semibold text-danger-600' : ''}`}>{Number(r.on_hand).toFixed(2)}</td><td className="text-center">☐</td></tr>
            ))}</tbody>
          </table>
        </section>
        <div className="grid grid-cols-3 gap-6 pt-6 text-xs text-ink-500">
          {['مدير العمليات / Ops manager', 'رئيس الطهاة / Head chef', 'العميل / Client'].map((x) => <div key={x} className="border-t border-ink-300 pt-2">{x}</div>)}
        </div>
      </div>
    </div>
  )
}
