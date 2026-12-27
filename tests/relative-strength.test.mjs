import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRsSeries, rsEpisodes, rsLine, rsSessions, rsSummary, rsWeekly, rsWindow } from '../src/lib/relativeStrength.ts'

const point = (d, p, i) => ({ d, p, i })
const near = (actual, expected, message = '') => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} ≠ ${expected}`)
const series = (points, stockFirst = null) => ({ stock_first: stockFirst, points, missing: [] })
// Every weekday from 2024-01-01, as an ascending list of ISO sessions.
const sessions = (() => {
  const days = []
  for (let step = 0; days.length < 300; step += 1) {
    const day = new Date(Date.UTC(2024, 0, 1 + step))
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.push(day.toISOString().slice(0, 10))
  }
  return days
})()

test('every line is normalized to 100 at the first session where both prices exist', () => {
  const points = [point('2025-01-02', 100, 1000), point('2025-01-03', 110, 1010), point('2025-01-06', 120, 1100)]
  const window = rsWindow(points, ['2025-01-02', '2025-01-03', '2025-01-06'])
  assert.equal(window[0].priceNorm, 100)
  assert.equal(window[0].indexNorm, 100)
  assert.equal(window[0].rs, 100)
  near(window[2].priceNorm, 120, 'price')
  near(window[2].indexNorm, 110, 'index')
  // RS is exactly the ratio of the two normalized lines.
  window.forEach(item => near(item.rs, item.priceNorm / item.indexNorm * 100, 'rs'))
})

test('the base follows the selected period instead of the first stored session', () => {
  const points = [point('2025-01-02', 100, 1000), point('2025-01-03', 110, 1010), point('2025-01-06', 120, 1100)]
  const window = rsWindow(points, ['2025-01-03', '2025-01-06'])
  assert.deepEqual(window.map(item => item.d), ['2025-01-03', '2025-01-06'])
  assert.equal(window[0].rs, 100)
  near(window[1].rs, (120 / 110) / (1100 / 1010) * 100)
  assert.deepEqual(rsWindow(points, []), [])
})

test('a stock up 20% against an index up 10% reads 109,1 and beats the index by 9,1%', () => {
  const summary = rsSummary(series([point('2025-01-02', 100, 1000), point('2025-01-03', 120, 1100)]),
    rsWindow([point('2025-01-02', 100, 1000), point('2025-01-03', 120, 1100)], ['2025-01-02', '2025-01-03']),
    ['2025-01-02', '2025-01-03'])
  near(summary.priceReturn, 0.2, 'price return')
  near(summary.indexReturn, 0.1, 'index return')
  near(summary.lastRs, 109.0909090909, 'rs')
  near(summary.relativeReturn, 0.0909090909, 'relative return')
  near(summary.gap63, 0.1, '63-session difference')
  assert.equal(summary.lastPrice, 120)
  assert.equal(summary.lastIndex, 1100)
  assert.equal(summary.expected, 2)
  assert.equal(summary.aligned, 2)
  assert.equal(summary.missing, 0)
  assert.equal(summary.before, 0)
})

test('sessions without a stock price break the line and are counted as missing after the first bar', () => {
  const points = [point('2025-01-03', 50, 1000), point('2025-01-07', 55, 1020)]
  const dates = ['2025-01-02', '2025-01-03', '2025-01-06', '2025-01-07']
  const window = rsWindow(points, dates)
  const summary = rsSummary(series(points, '2025-01-03'), window, dates)
  assert.equal(summary.before, 1)
  assert.equal(summary.aligned, 2)
  assert.equal(summary.expected, 4)
  assert.equal(summary.missing, 1)
  assert.equal(summary.baseDate, '2025-01-03')
  assert.deepEqual(rsLine(window, dates, item => item.rs), [
    { time: '2025-01-02' }, { time: '2025-01-03', value: 100 },
    { time: '2025-01-06' }, { time: '2025-01-07', value: 55 / 50 * 100 / (1020 / 1000 * 100) * 100 },
  ])
  assert.equal(rsSummary(series(points, '2025-01-03'), window, dates).lastDate, '2025-01-07')
})

test('a symbol without any usable price reports every session as before its data', () => {
  const summary = rsSummary(series([], null), [], ['2025-01-02', '2025-01-03'])
  assert.equal(summary.expected, 2)
  assert.equal(summary.before, 2)
  assert.equal(summary.missing, 0)
  assert.equal(summary.state, 'INSUFFICIENT')
  assert.equal(summary.gap63, null)
})

test('the state names leaders and laggards against the session 20 points earlier', () => {
  const dates = sessions.slice(0, 22)
  const build = prices => rsSummary(series(prices.map((price, index) => point(dates[index], price, 1000)), dates[0]),
    rsWindow(prices.map((price, index) => point(dates[index], price, 1000)), dates), dates)
  assert.equal(build(Array.from({ length: 22 }, (_, index) => 100 + index)).state, 'LEADING')
  assert.equal(build(Array.from({ length: 22 }, (_, index) => 100 - index)).state, 'LAGGING')
  // Above 100 but no longer rising.
  assert.equal(build(Array.from({ length: 22 }, (_, index) => index === 0 ? 100 : 130 - (index - 1))).state, 'NEUTRAL')
  const short = dates.slice(0, 20)
  assert.equal(rsSummary(series(short.map((day, index) => point(day, 100 + index, 1000)), short[0]),
    rsWindow(short.map((day, index) => point(day, 100 + index, 1000)), short), short).state, 'INSUFFICIENT')
})

test('the 63-session difference matches the pipeline relative_strength() on the last 64 matched sessions', () => {
  const dates = sessions.slice(0, 70)
  const points = dates.map((day, index) => point(day, 100 + index, 1000))
  const summary = rsSummary(series(points, dates[0]), rsWindow(points, dates), dates)
  near(summary.gap63, 169 / 106 - 1)
  // Same numbers as tests/test_analysis.py: relative_strength([10, 30], [100, 110]).
  const pair = [point(dates[0], 10, 100), point(dates[1], 30, 110)]
  near(rsSummary(series(pair, dates[0]), rsWindow(pair, dates.slice(0, 2)), dates.slice(0, 2)).gap63, 1.9)
})

test('period chips count published VN-Index sessions', () => {
  const latest = sessions.at(-1)
  assert.deepEqual(rsSessions(sessions, '3m'), sessions.slice(-63))
  assert.deepEqual(rsSessions(sessions, '6m'), sessions.slice(-126))
  assert.deepEqual(rsSessions(sessions, '1y'), sessions.slice(-252))
  assert.deepEqual(rsSessions(sessions, 'all'), sessions)
  assert.deepEqual(rsSessions(sessions, 'ytd'), sessions.filter(day => day.startsWith(latest.slice(0, 4))))
  assert.deepEqual(rsSessions(sessions, 'custom', { start: sessions[10], end: sessions[12] }), sessions.slice(10, 13))
})

test('the database answer becomes sorted points with only rows where both closes are positive', () => {
  const parsed = parseRsSeries({
    symbol: 'FPT', exchange: 'HOSE', stock_first: '2025-01-03', revision: 'R2',
    d: ['2025-01-07', '2025-01-03', '2025-01-06'], p: [108, 102, 0], i: [1120, 1105, 1110], missing: ['2025-01-06'],
  })
  assert.deepEqual(parsed.points.map(item => [item.d, item.p, item.i]), [['2025-01-03', 102, 1105], ['2025-01-07', 108, 1120]])
  assert.deepEqual(parsed.missing, ['2025-01-06'])
  assert.equal(parsed.symbol, 'FPT')
  assert.equal(parsed.revision, 'R2')
  assert.deepEqual(parseRsSeries(null).points, [])
})

const fridays = (count) => Array.from({ length: count }, (_, index) => new Date(Date.UTC(2024, 0, 5 + index * 7)).toISOString().slice(0, 10))

test('weekly points keep the last matched session of each week and drop the running week', () => {
  const days = ['2024-01-01', '2024-01-02', '2024-01-05', '2024-01-08', '2024-01-10']
  const weekly = rsWeekly(days.map((d, index) => point(d, 100 + index, 1000)))
  // The running week (Wednesday) is left out.
  assert.deepEqual(weekly.map(item => [item.d, item.p]), [['2024-01-05', 102]])
  // A Friday close completes the week.
  assert.deepEqual(rsWeekly(days.slice(0, 3).map((d, index) => point(d, 100 + index, 1000))).map(item => item.d), ['2024-01-05'])
})

test('a new RS high below the old price high becomes one episode that ends when price breaks out', () => {
  const dates = fridays(60)
  const weekly = dates.map((d, k) => {
    const p = k <= 10 ? 100 + 2 * k : k >= 40 ? 130 : 120 - (k - 10)
    const rs = k <= 10 ? 0.12 : k < 18 ? 0.118 : 0.121 + 0.0003 * (k - 18)
    return point(d, p, p / rs)
  })
  const episodes = rsEpisodes(weekly, { weeks: 10 })
  assert.equal(episodes.length, 1)
  const [episode] = episodes
  assert.equal(episode.start, dates[18])
  assert.equal(episode.last, dates[22])
  assert.equal(episode.weeks, 5)
  assert.equal(episode.priceHigh, 120)
  assert.equal(episode.priceHighDate, dates[10])
  near(episode.priceGapPct, -100 * 8 / 120)
  near(episode.indexGapPct, (112 / 0.121 / 1000 - 1) * 100)
  near(episode.rsGainPct, 100 * (0.121 / 0.12 - 1))
  assert.equal(episode.status, 'PRICE_BREAKOUT')
  // Not enough history for the longer lookbacks.
  assert.deepEqual(rsEpisodes(weekly, { weeks: 104 }), [])
})
