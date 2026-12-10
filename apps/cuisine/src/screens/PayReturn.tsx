import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { XCircle, Lock } from 'lucide-react'
import { fn, rpc, errCode } from '../lib/sb'
import { getToken, saveCart } from '../lib/session'
import { useT } from '../lib/i18n'
import { Btn, Spinner } from '../ui/kit'
import { Center } from './Table'

/** HyperPay sends the guest here after the card form; we confirm on the server, then send the order to the kitchen. */
export default function PayReturn() {
  const [p] = useSearchParams()
  const nav = useNavigate()
  const { t } = useT()
  const pid = p.get('pid') || ''
  const code = p.get('code') || ''
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let stop = false
    ;(async () => {
      try {
        let s: any
        for (let i = 0; i < 8 && !stop; i++) {
          s = await fn('pay', { action: 'status', payment_id: pid })
          if (s.status !== 'pending') break
          await new Promise((r) => setTimeout(r, 1500))
        }
        if (s?.status !== 'paid') { setErr(s?.description || t('pay_failed')); return }
        const pending = JSON.parse(localStorage.getItem(`cx-pending-${pid}`) || 'null')
        const token = getToken(code)
        if (!pending || !token) { nav(`/t/${code}`, { replace: true }); return }
        const o = await rpc<any>('wl_place_order', { p_token: token, p: { ...pending.payload, payment_id: pid } })
        localStorage.removeItem(`cx-pending-${pid}`); saveCart(code, [])
        nav(`/t/${code}?placed=${encodeURIComponent(o.number)}`, { replace: true })
      } catch (e) { setErr(t(`e_${errCode(e)}`)) }
    })()
    return () => { stop = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Center>
      {err ? <>
        <XCircle className="size-14 text-copper-400" />
        <div className="mt-4 text-[20px] font-bold">{t('pay_failed')}</div>
        <div className="mt-1 max-w-xs text-[13px] text-white/55">{err}</div>
        <Btn className="mt-7 w-64" onClick={() => nav(`/t/${code}?cart=1`, { replace: true })}>{t('back')}</Btn>
      </> : <>
        <div className="grid size-20 place-items-center rounded-full glass"><Lock className="size-8 text-copper-300" /></div>
        <div className="mt-5 flex items-center gap-2 text-[18px] font-semibold"><Spinner className="size-5 text-copper-300" />{t('paying')}</div>
      </>}
    </Center>
  )
}
