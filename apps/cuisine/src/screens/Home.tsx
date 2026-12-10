import { Link } from 'react-router-dom'
import { QrCode, Sparkles, ArrowLeft, ArrowRight, Hand } from 'lucide-react'
import { useT } from '../lib/i18n'
import { Logo } from '../ui/kit'
import { DEMO_GUESTS } from './Welcome'

/** The app's front door: guests normally arrive by scanning their table, so this explains that and offers demo tables. */
export default function Home() {
  const { t, lang, setLang } = useT()
  const Fwd = lang === 'ar' ? ArrowLeft : ArrowRight
  return (
    <div className="ink-hero relative min-h-dvh overflow-hidden text-white">
      <div className="arch -end-40 -top-40 size-[440px]" /><div className="arch -bottom-60 -start-40 size-[520px]" />
      <div className="relative mx-auto flex min-h-dvh max-w-lg flex-col px-6 safe-t safe-b">
        <div className="flex justify-end pt-2"><button onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} className="press glass rounded-full px-3 py-1.5 text-[13px]">{lang === 'ar' ? 'English' : 'العربية'}</button></div>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <Logo dark className="a-up h-40 w-auto" />
          <div className="a-up mt-12 grid size-24 place-items-center rounded-[28px] glass" style={{ animationDelay: '.1s' }}><QrCode className="size-12 text-copper-300" /></div>
          <h1 className="a-up mt-6 text-[28px] font-bold" style={{ animationDelay: '.15s' }}>{t('scan_title')}</h1>
          <p className="a-up mt-2 max-w-xs text-[15px] text-white/60" style={{ animationDelay: '.2s' }}>{t('scan_sub')}</p>
        </div>
        <div className="a-up rounded-[26px] glass p-4" style={{ animationDelay: '.3s' }}>
          <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-copper-300"><Sparkles className="size-4" />{lang === 'ar' ? 'جرّب العرض — طاولة A1، الرياض' : 'Try the demo — table A1, Riyadh'}</div>
          <div className="space-y-2">
            <Link to="/t/ruh-a1" className="press flex items-center gap-3 rounded-2xl bg-white/10 p-3"><QrCode className="size-5 text-copper-300" /><span className="flex-1 text-[15px] font-medium">{lang === 'ar' ? 'افتح الطاولة كما يراها الضيف' : 'Open the table as a guest sees it'}</span><Fwd className="size-4 opacity-60" /></Link>
            {DEMO_GUESTS.slice(0, 3).map((g) => (
              <Link key={g.phone} to={`/t/ruh-a1?guest=${g.phone}&name=${encodeURIComponent(g.name)}`} className="press flex items-center gap-3 rounded-2xl bg-white/10 p-3">
                <span className="grid size-8 place-items-center rounded-full copper text-[13px] font-bold">{g.name.slice(0, 1)}</span>
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{g.name}</span><span className="block text-[11px] text-white/50">{g.note[lang === 'ar' ? 0 : 1]}</span></span><Fwd className="size-4 opacity-60" />
              </Link>
            ))}
            <Link to="/t/ruh-a1?intent=call" className="press flex items-center gap-3 rounded-2xl bg-white/10 p-3"><Hand className="size-5 text-copper-300" /><span className="flex-1 text-[15px] font-medium">{t('call_waiter')}</span><Fwd className="size-4 opacity-60" /></Link>
          </div>
        </div>
      </div>
    </div>
  )
}
