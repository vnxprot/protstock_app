import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ColorType, LineSeries, LineStyle, createChart, createSeriesMarkers, type Time } from 'lightweight-charts'
import { TrendingUp, X } from 'lucide-react'
import { formatDate } from '../lib/date'
import type { Config, PeriodRow } from '../lib/canslimWorkbench'
import { CANDIDATE_MIN_PASSED, earningsVerdict, indexDrawdown, leaderChecks, leaderScore, marketRecovery, strongSectors, type IndexBar, type LeaderEvidence, type SectorHealth } from '../lib/leaderScreen'
import { formatMarketPrice } from '../lib/marketUnits'
import { parseRsSeries, RS_EPISODE_WINDOWS, RS_RANGES, rsEpisodes, rsLine, rsSessions, rsSummary, RS_STATE_LABEL, rsWeekly, rsWindow, type RsEpisode, type RsPoint, type RsRange, type RsSummary, type RsWindowPoint } from '../lib/relativeStrength'
import { supabase } from '../lib/supabase'
import { useTheme } from '../lib/theme'
import { DateField } from './DateField'
import { LeaderCandidates, type Candidate, type LeaderMarket } from './LeaderCandidates'
import { SymbolAutocomplete } from './SymbolAutocomplete'
import './relative-strength.css'

type SymbolOption = { id: number; symbol: string; sector?: string | null }
const emptyWindow: RsWindowPoint[] = []
const emptyPoints: RsPoint[] = []
const signedPercent = (value: number | null | undefined, digits = 1) => value == null ? '—'
  : `${value > 0 ? '+' : ''}${(value * 100).toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`
const signedNumber = (value: number | null | undefined, digits = 1) => value == null ? '—'
  : `${value > 0 ? '+' : ''}${value.toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
const points = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const direction = (value: number | null | undefined) => value == null || value === 0 ? 0 : value > 0 ? 1 : -1
const dayLabel = (time: Time) => {
  if (typeof time === 'string') return `${time.slice(8, 10)}/${time.slice(5, 7)}`
  if (typeof time === 'object' && 'day' in time) return `${String(time.day).padStart(2, '0')}/${String(time.month).padStart(2, '0')}`
  return ''
}
const fullLabel = (time?: Time) => {
  if (time == null) return ''
  if (typeof time === 'string') return formatDate(time)
  if (typeof time === 'object' && 'day' in time) return `${String(time.day).padStart(2, '0')}/${String(time.month).padStart(2, '0')}/${time.year}`
  return ''
}
const episodeLabel: Record<RsEpisode['status'], string> = { ONGOING: 'Đang kéo dài', PRICE_BREAKOUT: 'Giá đã vượt đỉnh', RS_BROKEN: 'RS đã giảm quá 10%' }

function Chips({ label, options, value, onChange }: { label: string; options: readonly (readonly [string, string])[]; value: string; onChange: (next: string) => void }) {
  return <div className="rs-chips" role="group" aria-label={label}>{options.map(([key, text]) =>
    <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>,
  )}</div>
}

// Two panes on one time axis: price against the index above, Relative Strength below.
export function RsChart({ series, sessions, actualPrice, active, label, markers, reference }: {
  series: RsWindowPoint[]; sessions: string[]; actualPrice: boolean; active: boolean; label: string
  markers: string[]; reference: { price: number; date: string } | null
}) {
  const host = useRef<HTMLDivElement>(null)
  const [touchLocked, setTouchLocked] = useState(true)
  const theme = useTheme()
  useEffect(() => {
    const element = host.current
    if (!element || !active || series.length < 2) return
    const palette = getComputedStyle(element)
    const color = (name: string) => palette.getPropertyValue(name).trim()
    const line = color('--line')
    const chart = createChart(element, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: color('--surface') }, textColor: color('--muted'), fontFamily: 'Inter, sans-serif', fontSize: 12,
        panes: { enableResize: false, separatorColor: line, separatorHoverColor: line },
      },
      grid: { vertLines: { visible: false }, horzLines: { color: line } },
      rightPriceScale: { borderColor: line, scaleMargins: { top: 0.14, bottom: 0.14 } },
      timeScale: { borderColor: line, tickMarkFormatter: dayLabel },
      localization: { locale: 'vi-VN', timeFormatter: fullLabel },
    })
    const quiet = { priceLineVisible: false, lastValueVisible: false }
    const whole = { type: 'price' as const, precision: 1, minMove: 0.1 }
    const base = series[0].p
    const price = chart.addSeries(LineSeries, {
      ...quiet, color: color('--rs-price'), lineWidth: 2,
      priceFormat: actualPrice ? { type: 'price', precision: 0, minMove: 100 } : whole,
    })
    price.setData(rsLine(series, sessions, point => actualPrice ? point.p * 1000 : point.priceNorm))
    if (reference && reference.price > 0 && base > 0) price.createPriceLine({
      price: actualPrice ? reference.price * 1000 : reference.price / base * 100, color: color('--rs-price'), lineWidth: 1, lineStyle: LineStyle.Dashed,
      axisLabelVisible: false, title: 'Đỉnh cũ',
    })
    if (!actualPrice) chart.addSeries(LineSeries, { ...quiet, color: color('--rs-index'), lineWidth: 1, priceFormat: whole })
      .setData(series.map(point => ({ time: point.d, value: point.indexNorm })))
    chart.addPane()
    const rs = chart.addSeries(LineSeries, { ...quiet, color: color('--rs-rs'), lineWidth: 2, priceFormat: whole }, 1)
    rs.setData(rsLine(series, sessions, point => point.rs))
    rs.createPriceLine({ price: 100, color: line, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' })
    if (markers.length) createSeriesMarkers(rs, markers.map(time => ({ time, position: 'belowBar', shape: 'circle', color: color('--rs-price'), text: 'RS mới' })))
    chart.panes()[0].setStretchFactor(1.4)
    chart.panes()[1].setStretchFactor(1)
    chart.timeScale().fitContent()
    return () => chart.remove()
  }, [active, series, sessions, actualPrice, theme, markers, reference])
  return <div className="rs-chart" ref={host} role="img" aria-label={label}>
    <span className="rs-pane-tag">{actualPrice ? 'Giá đóng cửa' : 'Giá so với VN-Index'} · 100 = đầu kỳ</span>
    <span className="rs-pane-tag">RS chuẩn hoá · 100 = đầu kỳ</span>
    <div className={touchLocked ? 'rs-chart-lock locked' : 'rs-chart-lock'}>
      <button type="button" onClick={() => setTouchLocked(value => !value)}>{touchLocked ? '🔒 Khóa vuốt chart' : '🔓 Mở chart'}</button>
      <small>{touchLocked ? 'Cuộn trang an toàn' : 'Chạm/zoom biểu đồ đang bật'}</small>
    </div>
  </div>
}

function Stat({ title, children }: { title: string; children: ReactNode }) {
  return <div className="rs-stat"><dt>{title}</dt><dd>{children}</dd></div>
}

function RsSummaryStrip({ summary }: { summary: RsSummary }) {
  const stateDirection = summary.state === 'LEADING' ? 1 : summary.state === 'LAGGING' ? -1 : 0
  const gapNote = summary.missing > 0 ? `${summary.missing} phiên thiếu giá của mã` : summary.before > 0 ? `${summary.before} phiên trước khi mã có dữ liệu` : 'đủ phiên trong kỳ'
  return <dl className="rs-summary" aria-label="Chỉ số trong kỳ đã chọn">
    <Stat title="Giá đóng cửa">{formatMarketPrice(summary.lastPrice)}<small>{formatDate(summary.lastDate)}</small></Stat>
    <Stat title="VN-Index">{points(summary.lastIndex)}<small>{formatDate(summary.lastDate)}</small></Stat>
    <Stat title="RS chuẩn hoá">{summary.lastRs == null ? '—' : summary.lastRs.toFixed(1)}<small data-direction={stateDirection}>
      {summary.state === 'INSUFFICIENT' ? 'Chưa đủ dữ liệu' : RS_STATE_LABEL[summary.state]} · 100 = {formatDate(summary.baseDate)}</small></Stat>
    <Stat title="Hiệu suất trong kỳ">
      <ul className="rs-returns">
        <li>Mã <b data-direction={direction(summary.priceReturn)}>{signedPercent(summary.priceReturn)}</b></li>
        <li>VN-Index <b data-direction={direction(summary.indexReturn)}>{signedPercent(summary.indexReturn)}</b></li>
        <li>Tương đối <b data-direction={direction(summary.relativeReturn)}>{signedPercent(summary.relativeReturn)}</b></li>
      </ul>
    </Stat>
    <Stat title="Chênh 63 phiên"><span data-direction={direction(summary.gap63)}>{signedPercent(summary.gap63)}</span><small>Core Pack tham chiếu trên +5%</small></Stat>
    <Stat title="Phiên căn được">{summary.aligned}/{summary.expected}<small>{gapNote}</small></Stat>
  </dl>
}

type LeaderRow = { symbol_id: number; as_of_date: string; leaders: LeaderEvidence | null; rs: number | null; early: boolean | null }
type Breadth = { trading_date: string; pct_above_sma50: number | null; coverage_status: string; vnindex_trend_state: string | null; sector_breadth: SectorHealth[] | null }
type Financial = { symbol_id: number; financial: PeriodRow[] | null; status: string; fetched_at: string | null }
type LeaderContext = { rows: LeaderRow[]; breadth: Breadth | null; indexBars: IndexBar[]; earnings: Map<number, boolean | null>; asOf: string }

export function RelativeStrengthTab({ authenticated, active, tradingDates, symbols }: {
  authenticated: boolean; active: boolean; tradingDates: string[]; symbols: SymbolOption[]
}) {
  const latest = tradingDates.at(-1) ?? ''
  const earliest = tradingDates[0] ?? ''
  const codes = useMemo(() => new Set(symbols.map(item => item.symbol)), [symbols])
  const initialized = useRef(false)
  const [symbol, setSymbol] = useState('')
  const [priceMode, setPriceMode] = useState<'norm' | 'price'>('norm')
  const [range, setRange] = useState<RsRange>('1y')
  const [applied, setApplied] = useState({ start: '', end: '' })
  const [draft, setDraft] = useState({ start: '', end: '' })
  const [rangeOpen, setRangeOpen] = useState(false)
  const [episodeWeeks, setEpisodeWeeks] = useState(52)
  const [minPassed, setMinPassed] = useState(CANDIDATE_MIN_PASSED)
  useEffect(() => {
    if (!initialized.current && codes.size) {
      initialized.current = true
      const stored = localStorage.getItem('protstock-symbol')
      if (stored && codes.has(stored)) setSymbol(stored)
    }
    // Follow the symbol opened on Tổng quan or Phân tích mã, like the analysis page does.
    const follow = (event: Event) => {
      const next = String((event as CustomEvent).detail ?? '').toUpperCase()
      if (codes.has(next)) setSymbol(next)
    }
    addEventListener('protstock:symbol', follow)
    return () => removeEventListener('protstock:symbol', follow)
  }, [codes])
  const sessions = useMemo(() => rsSessions(tradingDates, range, applied), [tradingDates, range, applied])
  const query = useQuery({
    queryKey: ['rs-series', symbol, latest], enabled: active && authenticated && Boolean(supabase) && Boolean(symbol && latest), staleTime: 300_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase!.rpc('relative_strength_series', { p_symbol: symbol, p_to: latest }).abortSignal(signal)
      if (error) throw error
      return parseRsSeries(data)
    },
  })
  const series = query.data
  const window = useMemo(() => series ? rsWindow(series.points, sessions) : emptyWindow, [series, sessions])
  const summary = useMemo(() => series ? rsSummary(series, window, sessions) : null, [series, window, sessions])
  const weekly = useMemo(() => series ? rsWeekly(series.points) : emptyPoints, [series])
  const episodes = useMemo(() => rsEpisodes(weekly, { weeks: episodeWeeks }), [weekly, episodeWeeks])
  const markers = useMemo(() => episodes.map(item => item.start), [episodes])
  const reference = useMemo(() => {
    const last = [...episodes].reverse().find(item => item.start >= sessions[0])
    return last ? { price: last.priceHigh, date: last.priceHighDate } : null
  }, [episodes, sessions])
  const leaders = useQuery({
    queryKey: ['leader-context', latest], enabled: active && authenticated && Boolean(supabase && latest), staleTime: 300_000,
    queryFn: async ({ signal }) => {
      const index = await supabase!.from('market_indices').select('id').eq('code', 'VNINDEX').single()
      if (index.error) throw index.error
      const [rows, breadth, prices, financial, preferences] = await Promise.all([
        supabase!.from('investment_module_current').select('symbol_id,as_of_date,evidence').abortSignal(signal),
        supabase!.from('market_breadth_snapshots').select('trading_date,pct_above_sma50,coverage_status,vnindex_trend_state,sector_breadth').eq('trading_date', latest).abortSignal(signal).maybeSingle(),
        supabase!.from('market_index_prices').select('trading_date,high,low,close,volume').eq('index_id', index.data.id).lte('trading_date', latest).order('trading_date', { ascending: false }).limit(320).abortSignal(signal),
        supabase!.from('canslim_vci_data').select('symbol_id,financial,status,fetched_at').abortSignal(signal),
        supabase!.from('canslim_preferences').select('settings').limit(1).abortSignal(signal).maybeSingle(),
      ])
      const failure = rows.error || breadth.error || prices.error || financial.error || preferences.error
      if (failure) throw failure
      const config = (preferences.data?.settings ?? undefined) as Config | undefined
      const earnings = new Map<number, boolean | null>()
      for (const row of financial.data as Financial[]) {
        const verdict = earningsVerdict(row.financial ?? undefined, config, row.status, row.fetched_at)
        earnings.set(row.symbol_id, verdict === 'PASS' ? true : verdict === 'FAIL' ? false : null)
      }
      const moduleRows = (rows.data ?? []) as unknown as { symbol_id: number; as_of_date: string; evidence: Record<string, unknown> }[]
      return {
        rows: moduleRows.map(row => ({
          symbol_id: row.symbol_id, as_of_date: row.as_of_date,
          leaders: (row.evidence.leaders as LeaderEvidence | undefined) ?? null,
          rs: typeof row.evidence.rs_percentile === 'number' ? row.evidence.rs_percentile : null,
          early: typeof row.evidence.early_breakout === 'boolean' ? row.evidence.early_breakout : null,
        })),
        breadth: (breadth.data ?? null) as Breadth | null,
        indexBars: (prices.data as IndexBar[]).slice().reverse(),
        earnings, asOf: moduleRows[0]?.as_of_date ?? latest,
      }
    },
  })
  const leader = useMemo(() => {
    const data = leaders.data
    const byId = new Map(symbols.map(item => [item.id, item]))
    const candidates: Candidate[] = (data?.rows ?? []).flatMap(row => {
      const stock = byId.get(row.symbol_id)
      if (!stock || !row.leaders?.available) return []
      const checks = leaderChecks(row.leaders, data?.earnings.get(row.symbol_id) ?? null)
      const score = leaderScore(checks)
      return [{
        symbol: stock.symbol, symbolId: row.symbol_id, sector: stock.sector?.trim() || 'Chưa phân ngành', evidence: row.leaders,
        rs: row.rs, early: row.early, checks, passed: score.passed, applicable: score.applicable, trendTemplate: row.leaders.trend_template_passed ?? 0,
      }]
    })
    const indexBars = data?.indexBars ?? []
    const breadth = data?.breadth
    const recovery = marketRecovery(indexBars)
    const market: LeaderMarket = {
      recovery, drawdown: indexDrawdown(indexBars), asOf: data?.asOf ?? latest,
      gateOpen: recovery.state === 'FTD_CONFIRMED' || Boolean(breadth && breadth.coverage_status !== 'INCOMPLETE'
        && Number(breadth.pct_above_sma50) >= 40 && breadth.vnindex_trend_state !== 'DOWN'),
    }
    return { candidates, market, sectors: strongSectors(breadth?.sector_breadth ?? []) }
  }, [leaders.data, symbols, latest])
  const chooseRange = (next: string) => {
    if (next !== 'custom') { setRangeOpen(false); setRange(next as RsRange); return }
    setDraft(applied.start ? applied : { start: tradingDates.slice(-252)[0] ?? '', end: latest })
    setRangeOpen(true)
  }
  const rangeError = draft.start && draft.end && (draft.start > draft.end ? 'Ngày bắt đầu phải sớm hơn hoặc trùng ngày kết thúc.'
    : draft.start < earliest || draft.end > latest ? 'Chọn ngày trong phạm vi lịch giao dịch đã công bố.' : '')
  const functionMissing = query.error?.message.includes('relative_strength_series') ?? false
  const periodLabel = sessions.length ? `${formatDate(sessions[0])} – ${formatDate(sessions.at(-1))}` : '—'
  const episodeWindow = RS_EPISODE_WINDOWS.find(([weeks]) => weeks === episodeWeeks)?.[1] ?? ''

  return <section className="panel rs-panel" aria-labelledby="market-rs-title">
    <header className="rs-heading">
      <div className="rs-title"><span><TrendingUp size={22} aria-hidden="true"/></span><div><h2 id="market-rs-title">Sức mạnh dẫn dắt</h2><p>Relative Strength so với VN-Index · Prot Universe · dữ liệu từ 2021</p></div></div>
      <div className="rs-controls-group"><span className="rs-controls-label">Khung giá</span>
        <Chips label="Cách hiển thị giá" options={[['norm', 'Chuẩn hoá'], ['price', 'Giá đóng cửa']]} value={priceMode} onChange={next => setPriceMode(next as 'norm' | 'price')}/></div>
    </header>
    <div className="rs-controls">
      <div className="rs-controls-group rs-symbol">
        <SymbolAutocomplete label="Mã cổ phiếu" symbols={symbols} value={symbol}
          onChange={next => { const code = next.trim().toUpperCase(); if (codes.has(code)) setSymbol(code) }}/>
        {symbol && <button type="button" className="icon-button" aria-label="Bỏ chọn mã" onClick={() => setSymbol('')}><X size={16} aria-hidden="true"/></button>}
      </div>
      <div className="rs-controls-group"><span className="rs-controls-label">Kỳ</span>
        <Chips label="Kỳ so sánh" options={RS_RANGES} value={rangeOpen ? 'custom' : range} onChange={chooseRange}/></div>
    </div>
    {rangeOpen && <form className="rs-custom-dates" aria-label="Khoảng ngày so sánh" onSubmit={event => {
      event.preventDefault()
      if (!draft.start || !draft.end || rangeError) return
      setApplied(draft)
      setRange('custom')
      setRangeOpen(false)
    }}>
      <DateField label="Từ ngày" value={draft.start} min={earliest} max={latest} required onChange={start => setDraft(value => ({ ...value, start }))}/>
      <DateField label="Đến ngày" value={draft.end} min={earliest} max={latest} required onChange={end => setDraft(value => ({ ...value, end }))}/>
      <button type="submit" className="secondary-button" disabled={!draft.start || !draft.end || Boolean(rangeError)}>Áp dụng</button>
      {rangeError && <p className="rs-date-error" role="alert">{rangeError}</p>}
    </form>}

    {!latest && <p className="market-empty" role="status">Chưa có phiên đã công bố để tính Relative Strength.</p>}
    {latest && !symbol && <p className="market-empty" role="status">Chọn một mã trong Prot Universe để xem đường giá và RS so với VN-Index.</p>}
    {symbol && query.isError && <p className="market-error" role="alert">Không tải được chuỗi Relative Strength của {symbol}.
      {functionMissing && ' Hàm `relative_strength_series` chưa được cài trên cơ sở dữ liệu.'}
      <button type="button" className="secondary-button" onClick={() => void query.refetch()}>Thử lại</button></p>}
    {symbol && query.isPending && <p className="market-empty" role="status">Đang tải giá của {symbol} và VN-Index…</p>}
    {series && !query.isError && window.length < 2 && <p className="market-empty" role="status">
      {series.points.length ? 'Kỳ đã chọn chưa đủ hai phiên có giá của mã trùng với phiên VN-Index. Hãy chọn kỳ dài hơn.' : 'Mã này chưa có giá cùng ngày với VN-Index từ 2021 trong Prot Universe.'}
    </p>}

    {summary && window.length >= 2 && <>
      <RsSummaryStrip summary={summary}/>
      <div className="rs-chart-wrap">
        <div className="rs-chart-head"><div className="rs-legend">
          <span data-series="price">{series?.symbol} · {priceMode === 'norm' ? 'quy về 100' : 'đồng/cổ phiếu'}</span>
          {priceMode === 'norm' && <span data-series="index">VN-Index · quy về 100</span>}
          <span data-series="rs">RS chuẩn hoá</span>
        </div><p className="rs-meta">{periodLabel} · {summary.aligned}/{summary.expected} phiên</p></div>
        <RsChart series={window} sessions={sessions} actualPrice={priceMode === 'price'} active={active} markers={markers} reference={reference}
          label={`Biểu đồ giá so với VN-Index và RS chuẩn hoá của ${series?.symbol} từ ${formatDate(summary.baseDate)} đến ${formatDate(summary.lastDate)}`}/>
      </div>

      <section className="rs-episodes" aria-label="RS lập đỉnh mới trước giá">
        <div className="rs-leaders-head"><div><h3>RS lập đỉnh mới khi giá còn dưới đỉnh cũ</h3>
          <p className="rs-meta">Tính theo tuần đã đóng cửa. Mã giảm ít hơn VN-Index tính từ tuần lập đỉnh giá cũ. Dấu chấm trên đường RS là tuần bắt đầu mỗi đợt.</p></div>
          <Chips label="Kỳ xét đỉnh cũ" options={RS_EPISODE_WINDOWS.map(([weeks, label]) => [String(weeks), label])} value={String(episodeWeeks)} onChange={next => setEpisodeWeeks(Number(next))}/>
        </div>
        {weekly.length <= episodeWeeks ? <p className="market-empty" role="status">Mã chưa đủ {episodeWeeks} tuần dữ liệu cho kỳ {episodeWindow}.</p>
          : !episodes.length ? <p className="market-empty" role="status">Không có đợt RS lập đỉnh mới trước giá nào trong {episodeWindow} gần nhất.</p>
          : <div className="rs-table-frame"><table className="rs-episodes-table">
            <caption className="rs-meta">{episodes.length} đợt trong {episodeWindow} gần nhất · {episodes.filter(item => item.status === 'ONGOING').length} đợt đang kéo dài</caption>
            <thead><tr><th scope="col">Bắt đầu</th><th scope="col">Số tuần</th><th scope="col">Giá cách đỉnh cũ</th><th scope="col">VN-Index cách ngày lập đỉnh</th><th scope="col">RS hơn mức cũ</th><th scope="col">Trạng thái</th></tr></thead>
            <tbody>{episodes.slice(-8).reverse().map(item => <tr key={item.start}>
              <th scope="row">{formatDate(item.start)}</th><td>{item.weeks}</td>
              <td>{signedNumber(item.priceGapPct)}%</td><td>{signedNumber(item.indexGapPct)}%</td><td data-direction={1}>{signedNumber(item.rsGainPct)}%</td>
              <td>{episodeLabel[item.status]}</td>
            </tr>)}</tbody>
          </table></div>}
      </section>
    </>}

    {latest && <LeaderCandidates candidates={leader.candidates} sectors={leader.sectors} market={leader.market} minPassed={minPassed} onMinPassed={setMinPassed}
      onPick={next => { if (codes.has(next)) setSymbol(next) }}/>}
    {latest && leaders.isError && <p className="market-error" role="alert">Không tải được dữ liệu sàng lọc dẫn dắt. <button type="button" className="secondary-button" onClick={() => void leaders.refetch()}>Thử lại</button></p>}

    <details className="rs-method">
      <summary>Xem cách tính</summary>
      <p><strong>RS:</strong> giá đóng cửa của mã chia VN-Index tại cùng một phiên, quy về 100 tại phiên đầu kỳ có đủ cả hai giá. Đường giá và đường VN-Index cũng quy về 100 tại phiên đó, nên RS bằng tỷ số của hai đường này. RS tăng nghĩa là mã mạnh hơn VN-Index.</p>
      <p><strong>RS lập đỉnh mới trước giá:</strong> trong 52, 104 hoặc 156 tuần, RS tuần này cao hơn đỉnh RS cũ (không tính 4 tuần gần nhất, đỉnh cũ cách ít nhất 8 tuần) từ 0,5%, trong khi giá còn thấp hơn đỉnh giá cũ từ 2% đến 25%. Các tuần liên tiếp gộp thành một đợt. Đợt kết thúc khi giá vượt đỉnh cũ hoặc RS giảm hơn 10% so với đỉnh đợt đó.</p>
      <p><strong>Hiệu suất tương đối:</strong> (1 + hiệu suất mã) chia (1 + hiệu suất VN-Index) rồi trừ 1, bằng RS cuối kỳ chia 100 rồi trừ 1.</p>
      <p><strong>Chênh 63 phiên:</strong> hiệu suất 63 phiên của mã trừ hiệu suất 63 phiên của VN-Index, cùng cách với Core Pack Relative Strength Leader (ngưỡng trên 5%).</p>
      <p><strong>Ứng viên dẫn dắt:</strong> năm tiêu chí giá và khối lượng tính trên tuần đã đóng cửa. Giảm nông hơn chỉ áp dụng khi VN-Index dưới đỉnh 52 tuần từ 5%. Trend Template gồm tám điều kiện của Mark Minervini, điều kiện thứ tám dùng phân vị RS của Prot Universe.</p>
      <p><strong>Dữ liệu:</strong> giá điều chỉnh của mã trong <code>daily_prices</code> cùng phiên bản với trang Phân tích mã, ghép theo ngày với VN-Index trong <code>market_index_prices</code> từ 2021. Phiên không có giá của mã không có RS và đường bị ngắt tại đó.</p>
      <p>RS và sàng lọc mô tả tương quan giá và không phải tín hiệu mua bán.</p>
    </details>
    {series && summary && window.length >= 2 && <p className="rs-meta">Nguồn giá: {series.price_source ?? '—'} · VN-Index: {series.index_source ?? '—'}
      {series.stock_first && series.stock_first > '2021-01-01' ? ` · Mã có dữ liệu từ ${formatDate(series.stock_first)}` : ''}</p>}
  </section>
}
