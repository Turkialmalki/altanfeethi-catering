import { GUEST_APP } from '../../lib/format'
import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { ScanLine, UtensilsCrossed, ConciergeBell, Nfc, Printer } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Row = { id: string; label: string; code: string; name_ar: string | null; name_en: string | null; zones: { name_ar: string; name_en: string; lounges: { name_ar: string; name_en: string } } }

/** One table tent card: scan (or tap NFC) → menu → order → served. Bilingual, brand colours, emblem in the QR. */
export function TableTent({ row, origin = GUEST_APP }: { row: Pick<Row, 'label' | 'code'> & Partial<Row>; origin?: string }) {
  const link = `${origin}/t/${row.code}`
  return (
    <div className="tent relative flex flex-col overflow-hidden rounded-[22px] bg-[#1C252C] text-white" style={{ width: '95mm', height: '135mm' }}>
      <div className="pointer-events-none absolute -end-16 -top-16 size-48 rounded-full border border-[#CE7A5B]/25" />
      <div className="pointer-events-none absolute -end-6 -top-6 size-28 rounded-full border border-[#CE7A5B]/20" />
      <div className="flex items-center justify-between px-5 pt-5">
        <img src="/brand/cuisine-ar-light.png" alt="Altanfeethi" style={{ height: '11mm' }} />
        <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-wide">{row.zones ? row.zones.name_ar : ''}</span>
      </div>
      <div className="mt-4 px-5">
        <div className="text-[22px] font-bold leading-tight">امسح لتطلب</div>
        <div className="text-[12px] font-medium tracking-[.14em] text-[#E5B29D]">SCAN TO ORDER</div>
      </div>
      <div className="mx-auto mt-4 rounded-[18px] bg-white p-3 shadow-[0_8px_30px_rgba(0,0,0,.35)]">
        <QRCodeSVG value={link} size={150} level="H" fgColor="#1C252C" marginSize={0}
          imageSettings={{ src: '/brand/icon-192.png', height: 34, width: 34, excavate: true }} />
      </div>
      <div className="mt-3 text-center">
        <div className="text-[11px] text-white/55">طاولة · TABLE</div>
        <div className="text-[34px] font-bold leading-none tracking-tight">{row.label}</div>
      </div>
      <div className="mt-auto grid grid-cols-3 gap-1 border-t border-white/10 px-4 py-3 text-center">
        {([[ScanLine, 'امسح', 'Scan'], [UtensilsCrossed, 'اطلب', 'Order'], [ConciergeBell, 'نخدمك', 'Served']] as const).map(([I, ar, en]) => (
          <div key={en}><I className="mx-auto size-4 text-[#CE7A5B]" /><div className="mt-1 text-[11px] font-semibold">{ar}</div><div className="text-[9px] text-white/45">{en}</div></div>
        ))}
      </div>
      <div className="flex items-center justify-center gap-1.5 bg-[#CE7A5B] py-2 text-[10.5px] font-semibold">
        <Nfc className="size-3.5" />أو قرّب جوالك من الشريحة · No app needed
      </div>
    </div>
  )
}

/** /print/tables?zone=… or ?table=… — A4 sheets with four tent cards each, ready to print and cut. */
export default function TableCardsPrint() {
  const [rows, setRows] = useState<Row[] | null>(null)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    let q = supabase.from('dining_tables').select('id, label, code, name_ar, name_en, zones(name_ar, name_en, lounges(name_ar, name_en))').eq('active', true).order('label')
    if (p.get('table')) q = q.eq('id', p.get('table')!)
    if (p.get('zone')) q = q.eq('zone_id', p.get('zone')!)
    q.then(({ data }) => setRows((data as any) || []))
  }, [])
  useEffect(() => { if (rows?.length) setTimeout(() => window.print(), 900) }, [rows])
  if (!rows) return <div className="grid min-h-dvh place-items-center text-ink-500">…</div>
  const pages: Row[][] = []
  for (let i = 0; i < rows.length; i += 4) pages.push(rows.slice(i, i + 4))
  return (
    <div className="min-h-dvh bg-ink-100 py-6 print:bg-white print:py-0" dir="rtl">
      <style>{`@page { size: A4; margin: 8mm } @media print { .noprint { display: none } .sheet { box-shadow: none !important; margin: 0 !important; page-break-after: always } }`}</style>
      <div className="noprint mx-auto mb-4 flex max-w-[210mm] items-center justify-between px-2">
        <div className="text-sm text-ink-600">{rows.length} بطاقة · {pages.length} صفحة A4</div>
        <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-full bg-ink-900 px-4 py-2 text-sm font-semibold text-white"><Printer className="size-4" />طباعة</button>
      </div>
      {pages.map((pg, i) => (
        <div key={i} className="sheet mx-auto mb-6 grid grid-cols-2 place-items-center gap-[6mm] bg-white p-[6mm] shadow-lg" style={{ width: '210mm', minHeight: '297mm' }}>
          {pg.map((r) => <TableTent key={r.id} row={r} />)}
        </div>
      ))}
    </div>
  )
}
