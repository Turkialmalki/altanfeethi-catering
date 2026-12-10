import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Heart } from 'lucide-react'
import { rpc } from '../lib/sb'
import { useT } from '../lib/i18n'
import { Logo, bell, Spinner } from '../ui/kit'
import { RateForm } from './Tracker'

/** The page the feedback email links to: /f/<token>[?r=5]. No sign-in needed. */
export default function Feedback() {
  const { token = '' } = useParams()
  const [p] = useSearchParams()
  const { t, lang } = useT()
  const [info, setInfo] = useState<any>(null)
  const [done, setDone] = useState(false)
  const [bad, setBad] = useState(false)
  useEffect(() => { rpc('feedback_info', { p_token: token }).then((d) => { if (!d) setBad(true); else { setInfo(d); setDone(d.done) } }).catch(() => setBad(true)) }, [token])

  return (
    <div className="min-h-dvh bg-cream">
      <div className="ink-hero relative overflow-hidden px-6 pb-20 pt-10 text-center text-white safe-t">
        <div className="arch -end-24 -top-28 size-72" /><div className="arch -bottom-40 -start-28 size-80" />
        <Logo dark className="mx-auto h-28 w-auto" />
        {info && <>
          <div className="mt-7 text-[13px] uppercase tracking-[.22em] text-copper-300">{lang === 'ar' ? info.lounge_ar : info.lounge_en}</div>
          <h1 className="mt-2 text-[28px] font-bold">{lang === 'ar' ? `شكراً ${info.first_name || ''}` : `Thank you ${info.first_name || ''}`}</h1>
          <div className="mt-1 text-[13px] text-white/55 num">{info.order_number}</div>
        </>}
      </div>
      <div className="relative mx-auto -mt-12 max-w-lg px-5 pb-10">
        <div className="card overflow-hidden">
          {bad ? <div className="p-10 text-center text-ink-500">—</div>
            : !info ? <div className="grid place-items-center p-16 text-copper-500"><Spinner /></div>
            : done ? (
              <div className="a-pop p-10 text-center">
                <span className="mx-auto grid size-20 place-items-center rounded-full copper text-white"><Heart className="size-9 fill-white" /></span>
                <div className="mt-5 text-[24px] font-bold">{t('thanks')}</div>
                <div className="mt-2 text-[15px] text-ink-500">{t('thanks_sub')}</div>
              </div>
            ) : (<>
              {info.items?.length > 0 && (
                <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-4">
                  {info.items.map((i: any, k: number) => (
                    <div key={k} className="flex shrink-0 items-center gap-2 rounded-full bg-blush-50 py-1 pe-3 ps-1 text-[12px]">
                      {i.image_url ? <img src={i.image_url} alt="" className="size-7 rounded-full object-cover" /> : null}{i.qty}× {lang === 'ar' ? i.name_ar : i.name_en}
                    </div>
                  ))}
                </div>
              )}
              <RateForm initial={Number(p.get('r')) || 0} onSubmit={async (v) => {
                await rpc('submit_feedback', { p_token: token, p_rating: v.rating, p_food: v.food, p_speed: v.speed, p_service: v.service, p_liked: v.liked, p_comment: v.comment, p_source: 'email' })
                bell(); setDone(true)
              }} />
            </>)}
        </div>
      </div>
    </div>
  )
}
