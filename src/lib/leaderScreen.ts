// Weekly leader screen: six descriptive criteria and the three-step process. Never a buy signal.
import { defaultConfig, evaluateRule, groupVerdict, type Config, type PeriodRow } from './canslimWorkbench.ts'

export type LeaderKey = 'shallow' | 'rs_trend' | 'long_ma' | 'contraction' | 'footprint' | 'earnings'
export const LEADER_CRITERIA: readonly (readonly [LeaderKey, string])[] = [
  ['shallow', 'Giảm nông hơn'], ['rs_trend', 'RS đi lên'], ['long_ma', 'Trên MA40 tuần'],
  ['contraction', 'Nền co hẹp'], ['footprint', 'Dấu ấn KL'], ['earnings', 'Lợi nhuận'],
]
export const CANDIDATE_MIN_PASSED = 4
export type LeaderEvidence = {
  available: boolean
  week?: string
  correcting?: boolean
  index_drawdown_pct?: number | null
  stock_drawdown_pct?: number | null
  criteria?: Partial<Record<LeaderKey, boolean | null>>
  trend_template?: (boolean | null)[]
  trend_template_passed?: number
}

export function leaderChecks(evidence: LeaderEvidence | null | undefined, earnings: boolean | null): Record<LeaderKey, boolean | null> {
  const criteria = evidence?.available ? evidence.criteria ?? {} : {}
  const check = (key: LeaderKey) => criteria[key] === true ? true : criteria[key] === false ? false : null
  return {
    shallow: check('shallow'), rs_trend: check('rs_trend'), long_ma: check('long_ma'),
    contraction: check('contraction'), footprint: check('footprint'), earnings,
  }
}

export function leaderScore(checks: Record<LeaderKey, boolean | null>) {
  const values = Object.values(checks).filter((value): value is boolean => value !== null)
  return { passed: values.filter(Boolean).length, applicable: values.length }
}

// The user's CAN SLIM C rules decide the earnings criterion; VCI financials stay unverified.
export function earningsVerdict(financial: PeriodRow[] | undefined, config: Config | undefined, status: string | undefined, fetchedAt: string | null | undefined) {
  const stale = status === 'ERROR' || Boolean(fetchedAt && Date.now() - Date.parse(fetchedAt) > 7 * 86_400_000)
  const verdict = groupVerdict(((config ?? defaultConfig()).rules ?? []).filter(rule => rule.group === 'C').map(rule => evaluateRule(financial ?? [], rule).status))
  return stale && verdict !== 'OFF' ? 'STALE' : verdict
}

export type IndexBar = { trading_date: string; high: number; low: number; close: number; volume: number | null }
export type MarketRecovery = { state: 'UNKNOWN' | 'NEW_LOW' | 'RALLY_ATTEMPT' | 'FTD_CONFIRMED'; rallyLowDate: string | null; ftdDate: string | null }

// Same rule as recovery_status() in the pipeline: a rally low in the last 30 sessions, then from day 4
// a close up at least 1% on volume above the previous session.
export function marketRecovery(bars: IndexBar[]): MarketRecovery {
  const unknown: MarketRecovery = { state: 'UNKNOWN', rallyLowDate: null, ftdDate: null }
  if (bars.length < 35) return unknown
  const start = Math.max(0, bars.length - 30)
  let low = start
  for (let index = start; index < bars.length; index += 1) if (bars[index].low < bars[low].low) low = index
  let ftdDate: string | null = null
  for (let index = low + 3; index < bars.length; index += 1) {
    const current = bars[index]
    const prior = bars[index - 1]
    if (current.close >= prior.close * 1.01 && (current.volume ?? 0) > (prior.volume ?? 0) && (prior.volume ?? 0) > 0) { ftdDate = current.trading_date; break }
  }
  return {
    state: ftdDate ? 'FTD_CONFIRMED' : bars.length - low >= 2 ? 'RALLY_ATTEMPT' : 'NEW_LOW',
    rallyLowDate: bars[low].trading_date, ftdDate,
  }
}

export function indexDrawdown(bars: IndexBar[]): number | null {
  const year = bars.slice(-252)
  if (year.length < 60) return null
  const high = Math.max(...year.map(bar => bar.high || bar.close))
  return high > 0 ? (1 - bars[bars.length - 1].close / high) * 100 : null
}

export type SectorHealth = { sector: string; sample_size?: number | null; coverage_ratio?: number | null; market_health_score?: number | null }
export function strongSectors(sectors: SectorHealth[]): string[] {
  return sectors
    .filter(item => (item.sample_size ?? 0) >= 5 && (item.coverage_ratio ?? 0) >= 0.8 && item.market_health_score != null)
    .sort((a, b) => (b.market_health_score ?? 0) - (a.market_health_score ?? 0))
    .slice(0, 3).map(item => item.sector)
}

export type LeaderStage = 'WAIT_FTD' | 'EARLY_BREAKOUT' | 'NEAR_BREAKOUT' | 'IN_BASE'
export type StageInput = {
  earlyBreakout: boolean | null; trendTemplate: number; sectorStrong: boolean; gateOpen: boolean; sectorCandidates: number
}
export function leaderStage(input: StageInput): { stage: LeaderStage; reasons: string[] } {
  if (!input.gateOpen) return { stage: 'WAIT_FTD', reasons: ['Chờ FTD của VN-Index hoặc cổng thị trường'] }
  if (input.earlyBreakout !== true) {
    return { stage: 'IN_BASE', reasons: [input.earlyBreakout === false ? 'Chưa vượt đỉnh 10 tuần' : 'Khối lượng không so được'] }
  }
  const missing = [
    ...(input.trendTemplate < 7 ? [`Trend Template ${input.trendTemplate}/8`] : []),
    ...(input.sectorCandidates < 2 ? ['Ngành chưa có 2 mã ứng viên'] : []),
    ...(!input.sectorStrong ? ['Ngành không thuộc 3 nhóm khỏe nhất'] : []),
  ]
  return missing.length ? { stage: 'NEAR_BREAKOUT', reasons: missing } : { stage: 'EARLY_BREAKOUT', reasons: [] }
}
