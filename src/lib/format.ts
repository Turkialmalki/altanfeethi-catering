import type { Lang } from './i18n'

export const money = (v: number | string | null | undefined, lang: Lang, withCur = true) => {
  const n = Number(v || 0)
  const s = n.toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return withCur ? (lang === 'ar' ? `${s} ر.س` : `SAR ${s}`) : s
}
export const num = (v: number | string | null | undefined, lang: Lang, digits = 0) =>
  Number(v || 0).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { maximumFractionDigits: digits })

const loc = (lang: Lang) => (lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB')
export const fmtDate = (d: string | Date | null | undefined, lang: Lang) =>
  d ? new Date(d).toLocaleDateString(loc(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Riyadh' }) : '—'
export const fmtDateTime = (d: string | Date | null | undefined, lang: Lang) =>
  d ? new Date(d).toLocaleString(loc(lang), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : '—'
export const fmtTime = (d: string | Date | null | undefined, lang: Lang) =>
  d ? new Date(d).toLocaleTimeString(loc(lang), { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : '—'
export const hijri = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' }) : ''
export const minsSince = (d: string) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000))
export const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`)

/** Avatar initials: Arabic names use the first two joined letters (a lone "أ" reads like a Latin "i"). */
export const initials = (name: string) => {
  const w = (name || '').trim().split(/\s+/)
  if (/[؀-ۿ]/.test(w[0] || '')) return (w[0] || '').slice(0, 2)
  return ((w[0]?.[0] || '') + (w[1]?.[0] || '')).toUpperCase()
}

/** The guest app (ALTANFEETHI Cuisine) — table QR codes and shared links open here. */
export const GUEST_APP: string = (import.meta.env.VITE_GUEST_APP_URL as string) || 'https://altanfeethi-cuisine.vercel.app'
