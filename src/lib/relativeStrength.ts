// Relative Strength of one Prot Universe symbol against VN-Index.
// relative_strength_series() returns only date-matched closes; every number below is derived here.

export type RsPoint = { d: string; p: number; i: number }
export type RsSeries = {
  symbol: string | null
  company_name: string | null
  sector: string | null
  exchange: string | null
  stock_first: string | null
  revision: string | null
  price_source: string | null
  index_source: string | null
  points: RsPoint[]
  missing: string[]
}
export type RsRange = '3m' | '6m' | '1y' | 'ytd' | 'all' | 'custom'
export const RS_RANGES: readonly (readonly [RsRange, string])[] = [
  ['3m', '3 tháng'], ['6m', '6 tháng'], ['1y', '1 năm'], ['ytd', 'YTD'], ['all', 'Từ 2021'], ['custom', 'Tuỳ chọn'],
]
const rangeSessions: Record<string, number> = { '3m': 63, '6m': 126, '1y': 252 }

export type RsWindowPoint = RsPoint & { priceNorm: number; indexNorm: number; rs: number }
export type RsState = 'LEADING' | 'LAGGING' | 'NEUTRAL' | 'INSUFFICIENT'
export const RS_STATE_LABEL: Record<RsState, string> = {
  LEADING: 'Dẫn dắt', LAGGING: 'Đi sau', NEUTRAL: 'Chưa rõ', INSUFFICIENT: 'Chưa đủ dữ liệu',
}
export type RsSummary = {
  baseDate: string | null
  lastDate: string | null
  lastPrice: number | null
  lastIndex: number | null
  lastRs: number | null
  priceReturn: number | null
  indexReturn: number | null
  relativeReturn: number | null
  gap63: number | null
  expected: number
  aligned: number
  before: number
  missing: number
  state: RsState
}

const text = (value: unknown) => typeof value === 'string' && value ? value : null

export function parseRsSeries(raw: unknown): RsSeries {
  const value = (raw ?? {}) as Record<string, unknown>
  const dates = Array.isArray(value.d) ? value.d.map(String) : []
  const positive = (item: unknown) => typeof item === 'number' && Number.isFinite(item) && item > 0 ? item : null
  const prices = Array.isArray(value.p) ? value.p : []
  const index = Array.isArray(value.i) ? value.i : []
  const points: RsPoint[] = []
  dates.forEach((day, position) => {
    const p = positive(prices[position])
    const i = positive(index[position])
    if (p != null && i != null) points.push({ d: day, p, i })
  })
  points.sort((a, b) => a.d.localeCompare(b.d))
  return {
    symbol: text(value.symbol), company_name: text(value.company_name), sector: text(value.sector), exchange: text(value.exchange),
    stock_first: text(value.stock_first), revision: text(value.revision), price_source: text(value.price_source), index_source: text(value.index_source),
    points,
    missing: Array.isArray(value.missing) ? value.missing.map(String) : [],
  }
}

// Counted in published VN-Index sessions, the same calendar the Radar period chips use.
export function rsSessions(tradingDates: string[], range: RsRange, custom?: { start: string; end: string }): string[] {
  if (range === 'custom') {
    const start = custom?.start ?? ''
    const end = custom?.end ?? ''
    return tradingDates.filter(day => day >= start && day <= end)
  }
  if (range === 'ytd') return tradingDates.filter(day => day.startsWith(tradingDates.at(-1)?.slice(0, 4) ?? ''))
  if (range === 'all') return tradingDates.slice()
  return tradingDates.slice(-(rangeSessions[range] ?? 0))
}

// Normalize every line at the first session in the window where both prices exist.
export function rsWindow(points: RsPoint[], sessions: string[]): RsWindowPoint[] {
  const first = sessions[0]
  const last = sessions.at(-1)
  if (!first || !last) return []
  const inRange = points.filter(point => point.d >= first && point.d <= last)
  const base = inRange[0]
  if (!base) return []
  return inRange.map(point => {
    const priceNorm = point.p / base.p * 100
    const indexNorm = point.i / base.i * 100
    return { ...point, priceNorm, indexNorm, rs: priceNorm / indexNorm * 100 }
  })
}

// One entry per window session; sessions without a matched price stay blank so the line breaks there.
export function rsLine(window: RsWindowPoint[], sessions: string[], pick: (point: RsWindowPoint) => number): { time: string; value?: number }[] {
  const byDate = new Map(window.map(point => [point.d, pick(point)]))
  return sessions.map(time => {
    const value = byDate.get(time)
    return value == null ? { time } : { time, value }
  })
}

export function rsSummary(series: RsSeries, window: RsWindowPoint[], sessions: string[]): RsSummary {
  const first = window[0]
  const last = window.at(-1)
  const expected = sessions.length
  // Sessions before the symbol's first usable bar are not gaps in its own history.
  const firstData = series.stock_first ?? series.points[0]?.d ?? null
  const before = firstData ? sessions.filter(day => day < firstData).length : expected
  const recent = last ? series.points.filter(point => point.d <= last.d).slice(-64) : []
  const newest = recent.at(-1)
  return {
    baseDate: first?.d ?? null,
    lastDate: last?.d ?? null,
    lastPrice: last?.p ?? null,
    lastIndex: last?.i ?? null,
    lastRs: last?.rs ?? null,
    priceReturn: first && last ? last.p / first.p - 1 : null,
    indexReturn: first && last ? last.i / first.i - 1 : null,
    relativeReturn: last ? last.rs / 100 - 1 : null,
    // The Core Pack metric: the same 63-session return difference as pipeline indicators.relative_strength().
    gap63: recent.length > 1 && newest ? (newest.p / recent[0].p - 1) - (newest.i / recent[0].i - 1) : null,
    expected,
    aligned: window.length,
    before,
    missing: Math.max(0, expected - window.length - before),
    state: rsState(window),
  }
}

function rsState(window: RsWindowPoint[]): RsState {
  const last = window.at(-1)
  const prior = window.length > 20 ? window[window.length - 21] : undefined
  if (!last || !prior) return 'INSUFFICIENT'
  if (last.rs > 100 && last.rs > prior.rs) return 'LEADING'
  if (last.rs < 100 && last.rs < prior.rs) return 'LAGGING'
  return 'NEUTRAL'
}

// One point per ISO week (its last matched session). The running week counts once it reaches Friday.
export function rsWeekly(points: RsPoint[]): RsPoint[] {
  const weeks = new Map<string, RsPoint>()
  for (const point of points) {
    const day = new Date(`${point.d}T00:00:00Z`)
    day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7)
    weeks.set(day.toISOString().slice(0, 10), point)
  }
  const list = [...weeks.values()]
  const lastDay = points.at(-1)?.d
  if (lastDay && new Date(`${lastDay}T00:00:00Z`).getUTCDay() !== 5) list.pop()
  return list
}

export type RsEpisode = {
  start: string
  last: string
  weeks: number
  priceHigh: number
  priceHighDate: string
  priceGapPct: number
  indexGapPct: number
  rsGainPct: number
  status: 'ONGOING' | 'PRICE_BREAKOUT' | 'RS_BROKEN'
}
export const RS_EPISODE_WINDOWS: readonly (readonly [number, string])[] = [[52, '1 năm'], [104, '2 năm'], [156, '3 năm']]
export type RsEpisodeOptions = { weeks: number; tolerance?: number; exclude?: number; minAge?: number; belowMin?: number; belowMax?: number }

// RS makes a new high while the price is still below its old high: the stock held up better than the index.
export function rsEpisodes(weekly: RsPoint[], options: RsEpisodeOptions): RsEpisode[] {
  const { weeks, tolerance = 0.005, exclude = 4, minAge = 8, belowMin = 0.02, belowMax = 0.25 } = options
  const rs = weekly.map(point => point.p / point.i)
  const size = weekly.length
  const events: { t: number; priceHigh: number; priceHighAt: number; rsMax: number }[] = []
  for (let t = weeks; t < size; t += 1) {
    let rsMax = -Infinity
    let rsMaxAt = -1
    let priceHigh = -Infinity
    let priceHighAt = -1
    for (let k = t - weeks; k < t - exclude; k += 1) {
      if (rs[k] > rsMax) { rsMax = rs[k]; rsMaxAt = k }
      if (weekly[k].p > priceHigh) { priceHigh = weekly[k].p; priceHighAt = k }
    }
    if (rsMax <= 0 || priceHigh <= 0 || t - rsMaxAt < minAge || rs[t] < rsMax * (1 + tolerance)) continue
    const ratio = weekly[t].p / priceHigh
    if (ratio > 1 - belowMin || ratio < 1 - belowMax) continue
    events.push({ t, priceHigh, priceHighAt, rsMax })
  }
  const episodes: RsEpisode[] = []
  let cursor = 0
  while (cursor < events.length) {
    const first = events[cursor]
    let lastEvent = first.t
    let status: RsEpisode['status'] = 'ONGOING'
    let peak = 0
    let next = cursor
    for (let k = first.t; k < size; k += 1) {
      peak = Math.max(peak, rs[k])
      if (k > first.t && weekly[k].p > first.priceHigh) { status = 'PRICE_BREAKOUT'; break }
      if (rs[k] < peak * 0.9) { status = 'RS_BROKEN'; break }
      if (next < events.length && events[next].t === k) { lastEvent = k; next += 1 }
    }
    cursor = next
    const gain = (value: number, base: number) => base > 0 ? (value / base - 1) * 100 : 0
    episodes.push({
      start: weekly[first.t].d, last: weekly[lastEvent].d, weeks: lastEvent - first.t + 1,
      priceHigh: first.priceHigh, priceHighDate: weekly[first.priceHighAt].d,
      priceGapPct: gain(weekly[first.t].p, first.priceHigh),
      indexGapPct: gain(weekly[first.t].i, weekly[first.priceHighAt].i),
      rsGainPct: gain(rs[first.t], first.rsMax), status,
    })
  }
  return episodes
}
