import { Link } from 'react-router-dom'
import { QrCode, Sparkles, ArrowLeft, ArrowRight, Hand } from 'lucide-react'
import { useT } from '../lib/i18n'
import { MotionLogo } from '../ui/motion'
import { DEMO_GUESTS } from './Welcome'

/** The app's front door: guests normally arrive by scanning their table, so this explains that and offers demo tables. */
export default function Home() {
  const { t, lang, setLang } = useT()
  const Fwd = lang === 'ar' ? ArrowLeft : ArrowRight
  return (
    <div className="min-h-dvh bg-ink-50">
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 safe-t safe-b">
        <div className="flex justify-end pt-1"><button onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} className="press rounded-full bg-white px-3 py-1.5 text-[13px] hair">{lang === 'ar' ? 'English' : 'العربية'}</button></div>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <MotionLogo className="w-48" />
          <div className="a-up mt-10 grid size-20 place-items-center rounded-[24px] bg-white" style={{ animationDelay: '.08s' }}><QrCode className="size-10" /></div>
          <h1 className="a-up mt-5 text-[26px] font-bold" style={{ animationDelay: '.12s' }}>{t('scan_title')}</h1>
          <p className="a-up mt-1.5 max-w-xs text-[15px] text-ink-500" style={{ animationDelay: '.16s' }}>{t('scan_sub')}</p>
        </div>
        <div className="a-up rounded-[24px] bg-white p-2" style={{ animationDelay: '.22s' }}>
          <div className="flex items-center gap-2 px-3 pb-1 pt-2 text-[13px] font-semibold"><Sparkles className="size-4 text-copper-500" />{lang === 'ar' ? 'جرّب العرض — طاولة A1، الرياض' : 'Try the demo — table A1, Riyadh'}</div>
          <div className="divide-y divide-ink-100">
            <Link to="/t/ruh-a1" className="press flex items-center gap-3 p-3"><span className="grid size-9 place-items-center rounded-full bg-ink-50"><QrCode className="size-4.5" /></span><span className="flex-1 text-[15px] font-medium">{lang === 'ar' ? 'افتح الطاولة كما يراها الضيف' : 'Open the table as a guest sees it'}</span><Fwd className="size-4 text-ink-400" /></Link>
            {DEMO_GUESTS.slice(0, 3).map((g) => (
              <Link key={g.phone} to={`/t/ruh-a1?guest=${g.phone}&name=${encodeURIComponent(g.name)}`} className="press flex items-center gap-3 p-3">
                <span className="grid size-9 place-items-center rounded-full bg-ink-900 text-[14px] font-bold text-white">{g.name.slice(0, 1)}</span>
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{g.name}</span><span className="block text-[12px] text-ink-500">{g.note[lang === 'ar' ? 0 : 1]}</span></span><Fwd className="size-4 text-ink-400" />
              </Link>
            ))}
            <Link to="/t/ruh-a1?intent=call" className="press flex items-center gap-3 p-3"><span className="grid size-9 place-items-center rounded-full bg-ink-50"><Hand className="size-4.5" /></span><span className="flex-1 text-[15px] font-medium">{t('call_waiter')}</span><Fwd className="size-4 text-ink-400" /></Link>
          </div>
        </div>
      </div>
    </div>
  )
}
