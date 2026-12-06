import { useI18n } from '../../lib/i18n'
import { supabase } from '../../lib/supabase'
import { useQuery } from '../../lib/hooks'
import { PageHeader, Card, SkeletonRows } from '../../components/ui'
import { LoungeStock } from './Lounges'

/** Caterer back office — menu activation and stock per lounge (scoped to the admin's terminals). */
export default function LoungeStockPage() {
  const { t } = useI18n()
  const lounges = useQuery<any[]>(() => supabase.from('lounges').select('*').order('code'))
  return (
    <div>
      <PageHeader title={t('nav_lounge_stock')} sub={t('lounge_stock_hint')} />
      {lounges.loading ? <Card><SkeletonRows /></Card> : <LoungeStock lounges={lounges.data || []} />}
    </div>
  )
}
