import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Building, Palette } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useI18n } from '../../lib/i18n'
import { useQuery } from '../../lib/hooks'
import { Badge, Button, Card, Field, Input, PageHeader, Progress, Stat, Tabs, Toggle } from '../../components/ui'
import { Logo, Emblem } from '../../components/common'
import { Wallet } from 'lucide-react'

export default function Settings() {
  const { t } = useI18n()
  const [tab, setTab] = useState<'company' | 'ds'>('company')
  return (
    <div>
      <PageHeader title={t('nav_settings')} actions={<Tabs value={tab} onChange={setTab} items={[{ value: 'company', label: t('company') }, { value: 'ds', label: t('design_system') }]} />} />
      {tab === 'company' ? <Company /> : <DesignSystem />}
    </div>
  )
}

function Company() {
  const { t } = useI18n()
  const s = useQuery<any>(() => supabase.from('settings').select('*').eq('id', 1).single())
  const [f, setF] = useState<any>(null)
  useEffect(() => { if (s.data) setF(s.data) }, [s.data])
  if (!f) return null
  const save = async () => {
    const { id, updated_at, ...row } = f; void id; void updated_at
    const { error } = await supabase.from('settings').update({ ...row, vat_rate: +row.vat_rate }).eq('id', 1)
    if (error) toast.error(error.message); else toast.success(t('saved'))
  }
  const fields: [string, string][] = [['company_name_ar', 'name_ar'], ['company_name_en', 'name_en'], ['vat_number', 'vat_no'], ['cr_number', 'cr_no'], ['vat_rate', 'vat'], ['phone', 'phone'], ['address_ar', 'address'], ['address_en', 'address']]
  return (
    <Card className="max-w-3xl p-6">
      <h3 className="mb-5 flex items-center gap-2 font-semibold"><Building className="size-4 text-copper-600" />{t('company')}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(([k, l]) => <Field key={k} label={`${t(l)}${k.endsWith('_en') ? ' (EN)' : ''}`}><Input value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}
      </div>
      <div className="mt-6 flex justify-end"><Button onClick={save}>{t('save')}</Button></div>
    </Card>
  )
}

const palette = [
  ['ink-950', '#12181D'], ['ink-900', '#1C252C'], ['ink-800', '#293138'], ['ink-600', '#4B5660'], ['ink-400', '#949CA3'], ['ink-100', '#EFF0F1'],
  ['copper-800', '#813A1F'], ['copper-700', '#A25436'], ['copper-500', '#CE7A5B'], ['copper-400', '#D99478'], ['copper-300', '#E5B29D'], ['blush-100', '#F5EAE7'],
]
function DesignSystem() {
  const { t } = useI18n()
  const [tg, setTg] = useState(true)
  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h3 className="mb-4 flex items-center gap-2 font-semibold"><Palette className="size-4 text-copper-600" />{t('brand')}</h3>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="hero-dark grid h-36 place-items-center rounded-2xl"><Logo className="h-20" /></div>
          <div className="grid h-36 place-items-center rounded-2xl border border-ink-100 bg-white"><Logo light={false} className="h-20" /></div>
          <div className="brand-gradient grid h-36 place-items-center rounded-2xl"><Emblem className="h-14 brightness-0 invert" /></div>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-6">
          {palette.map(([n, h]) => (
            <div key={n}><div className="h-16 rounded-xl border border-ink-100" style={{ background: h }} /><div className="mt-1.5 text-xs font-medium">{n}</div><div className="text-[11px] text-ink-400" dir="ltr">{h}</div></div>
          ))}
        </div>
        <div className="mt-6 rounded-2xl bg-blush-50 p-5">
          <div className="text-4xl font-semibold">الفارق في كل ضيافة</div>
          <div className="mt-1 text-2xl font-light text-ink-500">The difference in every hospitality</div>
          <div className="mt-2 text-xs text-ink-400">Readex Pro 300 / 400 / 500 / 600 — substitute for URW Geometric Arabic (brand font)</div>
        </div>
      </Card>
      <Card className="p-6">
        <h3 className="mb-4 font-semibold">Components</h3>
        <div className="flex flex-wrap gap-2"><Button>Primary</Button><Button variant="dark">Dark</Button><Button variant="outline">Outline</Button><Button variant="ghost">Ghost</Button><Button variant="success">Success</Button><Button variant="danger">Danger</Button><Button loading>Loading</Button></div>
        <div className="mt-4 flex flex-wrap gap-2">{(['neutral', 'copper', 'success', 'warning', 'danger', 'info', 'dark'] as const).map((x) => <Badge key={x} tone={x} dot>{x}</Badge>)}</div>
        <div className="mt-4 grid max-w-2xl gap-3 sm:grid-cols-2"><Input placeholder="Input" /><div className="flex items-center gap-3"><Toggle checked={tg} onChange={setTg} /><Progress value={62} /></div></div>
        <div className="mt-4 max-w-xs"><Stat label="Stat card" value="12,480.00" icon={<Wallet className="size-5" />} /></div>
      </Card>
    </div>
  )
}
