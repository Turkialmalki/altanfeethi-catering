import { GUEST_APP } from '../lib/format'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { Smartphone, ChefHat, Coffee, Footprints, LayoutDashboard, BookOpen, Hand, Crown, QrCode, ExternalLink, Printer, Monitor, ArrowLeft, Sparkles, UtensilsCrossed, BellRing, PackageCheck, BarChart3 } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { Logo, LangToggle } from '../components/common'
import { cx } from '../components/ui'

type Screen = {
  key: string; icon: typeof Hand; accent: string; device: 'phone' | 'screen'
  title: [string, string]; who: [string, string]; does: [string, string]; path: string
}

const SCREENS: Screen[] = [
  { key: 'guest', icon: Smartphone, accent: '#CE7A5B', device: 'phone', path: GUEST_APP + '/t/ruh-a1?guest=0555000222',
    title: ['تطبيق الضيف — كوزين', 'Guest app — Cuisine'], who: ['ريم العنزي · ضيف · طاولة A1', 'Reem · guest · table A1'], does: ['أصناف مدفوعة للضيوف + دفع HyperPay، الحساسية، العدّ التنازلي', 'Paid items for guests + HyperPay, allergies, countdown'] },
  { key: 'member', icon: Crown, accent: '#8a6a2a', device: 'phone', path: GUEST_APP + '/t/ruh-a1?guest=0501234567',
    title: ['العضو مع المرافقين', 'Member with companions'], who: ['سعود · GVIP · نوف وعبدالرحمن', 'Saud · GVIP · Nouf & Abdulrahman'], does: ['يطلب لكل مرافق، ترتيب التقديم، حساسية المكسرات', 'Orders per companion, serving order, nut allergy'] },
  { key: 'royal', icon: Crown, accent: '#1C252C', device: 'phone', path: GUEST_APP + '/t/ruh-a1?guest=0555000777',
    title: ['عضو ملكي', 'Royal member'], who: ['فيصل الشمري · FR-300001', 'Faisal · FR-300001'], does: ['كل الأصناف ضيافة عدا ما يُدفع من الجميع', 'All complimentary except items paid by everyone'] },
  { key: 'guest-call', icon: Hand, accent: '#A25436', device: 'phone', path: GUEST_APP + '/t/ruh-a1?guest=0555000555&call=1',
    title: ['الضيف — نداء النادل', 'Guest — call the waiter'], who: ['هند الدوسري · طاولة A1', 'Hind · table A1'], does: ['يرسل نداء نادل فور الفتح', 'Sends a waiter call as it opens'] },
  { key: 'waiter', icon: Footprints, accent: '#1C252C', device: 'phone', path: '/login?as=waiter2&next=/app/waiter',
    title: ['النادل', 'Waiter'], who: ['سارة · كل مناطق الرياض', 'Sara · all Riyadh zones'], does: ['بحث الضيف بـ FR/الجوال، أطباق الترحيب، التفضيلات، تحصيل الدفع', 'Find guest by FR/mobile, welcome dishes, preferences, take payment'] },
  { key: 'kitchen', icon: ChefHat, accent: '#3E9A72', device: 'screen', path: '/login?as=chef&next=/kds',
    title: ['شاشة المطبخ', 'Kitchen screen'], who: ['خالد · الرياض', 'Khalid · Riyadh'], does: ['ترتيب التقديم ومجموعات الأطباق، قبول خلال 3 دقائق', 'Serving order and courses, accept within 3 min'] },
  { key: 'bar', icon: Coffee, accent: '#7A5BCE', device: 'screen', path: '/login?as=bar&next=/bar',
    title: ['شاشة البار', 'Bar screen'], who: ['بدر · باريستا', 'Badr · barista'], does: ['المشروبات فقط، مع ترتيب التقديم', 'Drinks only, with serving order'] },
  { key: 'caterer', icon: BookOpen, accent: '#5b6b78', device: 'screen', path: '/login?as=caterer&next=/admin/menu',
    title: ['المكتب الخلفي — القائمة', 'Back office — menu'], who: ['لمى', 'Lama'], does: ['صنف مدفوع: السعر وفئات العضوية، صنف مميّز', 'Paid item: price and membership types, focus item'] },
  { key: 'admin', icon: LayoutDashboard, accent: '#A25436', device: 'screen', path: '/login?as=manager&next=/admin',
    title: ['مدير التموين — اللوحة', 'Catering admin — dashboard'], who: ['نورة · الرياض', 'Noura · Riyadh'], does: ['الأداء، التصعيدات (ورسائل SMS للمدير)، الصلاحية', 'Performance, escalations (SMS to the manager), expiry'] },
  { key: 'cards', icon: Printer, accent: '#5b6b78', device: 'screen', path: '/login?as=manager&next=/print/tables',
    title: ['بطاقات QR للطاولات', 'Table QR cards'], who: ['للطباعة', 'Printable'], does: ['كل بطاقة تفتح تطبيق كوزين على طاولتها', 'Each card opens the Cuisine app at its table'] },
]

const STORY: { icon: typeof Hand; t: [string, string] }[] = [
  { icon: UtensilsCrossed, t: ['الضيف يطلب', 'Guest orders'] },
  { icon: ChefHat, t: ['المطبخ والبار يقبلان', 'Kitchen & bar accept'] },
  { icon: PackageCheck, t: ['النادل: الطلب جاهز', 'Waiter: order ready'] },
  { icon: BellRing, t: ['الضيف ينادي النادل', 'Guest calls waiter'] },
  { icon: BarChart3, t: ['المدير يتابع اللوحة', 'Admin watches dashboard'] },
]

/**
 * Demo control center: every screen of the demo opens in one click (each browser tab keeps its own sign-in),
 * and phone screens can be opened by scanning their QR code.
 */
export default function Demo() {
  const { lang } = useI18n()
  const L = lang === 'ar' ? 0 : 1
  const [qr, setQr] = useState<string | null>(null)
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return (
    <div className="min-h-dvh bg-[#f4f1ee]">
      <header className="hero-dark relative overflow-hidden px-5 pb-10 pt-[max(env(safe-area-inset-top),1.25rem)] text-white md:px-10">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Logo className="h-12" />
          <div className="flex items-center gap-2"><Link to="/login" className="glass rounded-full px-3 py-1.5 text-[12px]">{L ? 'Sign-in page' : 'صفحة الدخول'}</Link><LangToggle dark /></div>
        </div>
        <div className="relative z-10 mx-auto mt-8 max-w-6xl">
          <div className="inline-flex items-center gap-2 rounded-full glass px-3 py-1 text-[12px] text-copper-300"><Sparkles className="size-3.5" />{L ? 'Demo mode' : 'وضع العرض'}</div>
          <h1 className="mt-3 text-[34px] font-bold leading-tight tracking-tight md:text-[44px]">{L ? 'Demo control center' : 'مركز العرض التجريبي'}<span className="text-copper-400">.</span></h1>
          <p className="mt-2 max-w-2xl text-[15px] text-white/65">{L
            ? 'Open each screen in one click — no passwords, no codes. Every tab keeps its own sign-in, so kitchen, bar and admin run side by side. Scan the QR to open phone screens on a phone.'
            : 'افتح كل شاشة بنقرة واحدة — بدون كلمات مرور أو رموز. كل تبويب يحتفظ بدخوله الخاص، فتعمل شاشة المطبخ والبار والمدير جنباً إلى جنب. امسح رمز QR لفتح شاشات الجوال على الجوال.'}</p>
          <ol className="mt-7 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {STORY.map((s, i) => (
              <li key={i} className="flex items-center gap-2.5 rounded-2xl glass px-3 py-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full brand-gradient text-[13px] font-bold num">{i + 1}</span>
                <span className="min-w-0"><s.icon className="mb-0.5 size-4 text-copper-300" /><span className="block text-[12px] font-medium leading-tight">{s.t[L]}</span></span>
              </li>
            ))}
          </ol>
        </div>
        <div className="pointer-events-none absolute -end-24 -top-24 size-80 rounded-full border border-copper-500/20" />
      </header>

      <main className="mx-auto -mt-4 max-w-6xl px-4 pb-16 md:px-10">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SCREENS.map((s) => {
            const url = s.path.startsWith('http') ? s.path : origin + s.path
            const open = qr === s.key
            return (
              <div key={s.key} className="anim-pop overflow-hidden rounded-[24px] bg-white shadow-[0_1px_2px_rgb(0,0,0,.05),0_10px_30px_rgb(28_37_44/.06)]">
                <div className="flex items-start gap-3 p-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl text-white shadow-md" style={{ background: s.accent }}><s.icon className="size-6" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-400">{s.device === 'phone' ? <Smartphone className="size-3.5" /> : <Monitor className="size-3.5" />}{s.device === 'phone' ? (L ? 'Phone' : 'جوال') : (L ? 'Screen / laptop' : 'شاشة / حاسوب')}</div>
                    <div className="text-[16px] font-bold leading-snug">{s.title[L]}</div>
                    <div className="text-[13px] text-ink-500">{s.who[L]}</div>
                    <div className="mt-1 text-[12px] text-ink-400">{s.does[L]}</div>
                  </div>
                </div>
                {open && (
                  <div className="anim-fade flex flex-col items-center gap-2 border-t border-ink-100 bg-blush-50/60 p-4">
                    <div className="rounded-2xl bg-white p-3 shadow-sm"><QRCodeSVG value={url} size={168} level="M" fgColor="#1C252C" marginSize={0} /></div>
                    <div className="text-[11px] text-ink-500">{L ? 'Scan with the phone camera' : 'امسحه بكاميرا الجوال'}</div>
                  </div>
                )}
                <div className="flex gap-2 border-t border-ink-100 p-3">
                  <a href={s.path} target="_blank" rel="noopener" className="press flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-ink-900 text-[14px] font-semibold text-white">
                    <ExternalLink className="size-4" />{L ? 'Open' : 'فتح'}
                  </a>
                  <button onClick={() => setQr(open ? null : s.key)} className={cx('press flex h-11 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold', open ? 'brand-gradient text-white' : 'bg-blush-100 text-copper-800')}>
                    <QrCode className="size-4" />QR
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-3">
          {[
            [L ? 'Tap each screen once' : 'المس كل شاشة مرة واحدة', L ? 'Browsers allow the bell sound only after a tap.' : 'المتصفح يسمح بصوت الجرس بعد أول لمسة.'],
            [L ? 'Waiter alerts with screen off' : 'تنبيهات النادل والشاشة مطفأة', L ? 'On the waiter phone tap “Turn on alerts” once.' : 'على جوال النادل اضغط «فعّل التنبيهات» مرة واحدة.'],
            [L ? 'Start over' : 'البدء من جديد', L ? 'Open a guest card again — it signs in fresh every time.' : 'افتح بطاقة الضيف مرة أخرى — يبدأ دخولاً جديداً في كل مرة.'],
          ].map(([h, b], i) => (
            <div key={i} className="rounded-2xl bg-white/70 p-4 text-[13px]"><div className="font-semibold">{h}</div><div className="mt-0.5 text-ink-500">{b}</div></div>
          ))}
        </div>
        <Link to="/login" className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-medium text-copper-700"><ArrowLeft className="size-4 rtl:rotate-180" />{L ? 'Back to sign-in' : 'العودة لصفحة الدخول'}</Link>
      </main>
    </div>
  )
}
