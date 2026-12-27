import assert from 'node:assert/strict'
import { test } from 'node:test'
import { earningsVerdict, indexDrawdown, leaderChecks, leaderScore, leaderStage, marketRecovery, strongSectors } from '../src/lib/leaderScreen.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`)

test('criteria without data stay unknown and leave the score', () => {
  const checks = leaderChecks({ available: true, criteria: { shallow: null, rs_trend: true, long_ma: false, contraction: true, footprint: null } }, true)
  assert.deepEqual(checks, { shallow: null, rs_trend: true, long_ma: false, contraction: true, footprint: null, earnings: true })
  assert.deepEqual(leaderScore(checks), { passed: 3, applicable: 4 })
  assert.equal(leaderChecks({ available: false }, null).rs_trend, null)
  assert.deepEqual(leaderScore(leaderChecks(null, null)), { passed: 0, applicable: 0 })
})

test('the index rally rule matches the pipeline: low in 30 sessions, then a 1% gain on rising volume from day 4', () => {
  const bars = Array.from({ length: 45 }, (_, index) => ({ trading_date: `2026-03-${String(index + 1).padStart(2, '0')}`, high: 1000, low: index === 30 ? 940 : 960 + index, close: index === 33 ? 975 : index === 32 ? 960 : 950 + index, volume: index === 33 ? 500 : 100 }))
  const recovery = marketRecovery(bars)
  assert.equal(recovery.rallyLowDate, '2026-03-31')
  assert.equal(recovery.ftdDate, '2026-03-34')
  assert.equal(recovery.state, 'FTD_CONFIRMED')
  assert.equal(marketRecovery(bars.slice(0, 20)).state, 'UNKNOWN')
  // Same closes without the volume expansion stay a rally attempt.
  assert.equal(marketRecovery(bars.map(bar => ({ ...bar, volume: 100 }))).state, 'RALLY_ATTEMPT')
  assert.equal(marketRecovery(bars.map((bar, index) => index === 44 ? { ...bar, low: 900 } : bar)).state, 'NEW_LOW')
})

test('the index drawdown is measured against the 252-session high', () => {
  const bars = Array.from({ length: 300 }, (_, index) => ({ trading_date: String(index), high: index === 100 ? 1200 : 1000, low: 900, close: 1000, volume: 1 }))
  near(indexDrawdown(bars), 100 * (1 - 1000 / 1200))
  assert.equal(indexDrawdown(bars.slice(0, 30)), null)
})

test('only sectors with a real sample and coverage can be the three strongest', () => {
  const sectors = [{ sector: 'A', sample_size: 6, coverage_ratio: 0.9, market_health_score: 70 }, { sector: 'B', sample_size: 4, coverage_ratio: 1, market_health_score: 90 }, { sector: 'C', sample_size: 7, coverage_ratio: 0.5, market_health_score: 80 }, { sector: 'D', sample_size: 8, coverage_ratio: 1, market_health_score: null }, { sector: 'E', sample_size: 5, coverage_ratio: 1, market_health_score: 55 }]
  assert.deepEqual(strongSectors(sectors), ['A', 'E'])
  assert.deepEqual(strongSectors([]), [])
})

test('step 3 opens only after the gate and needs price, template and sector', () => {
  const base = { earlyBreakout: true, trendTemplate: 7, sectorStrong: true, gateOpen: true, sectorCandidates: 2 }
  assert.equal(leaderStage(base).stage, 'EARLY_BREAKOUT')
  assert.equal(leaderStage({ ...base, gateOpen: false }).stage, 'WAIT_FTD')
  assert.equal(leaderStage({ ...base, earlyBreakout: false }).stage, 'IN_BASE')
  assert.equal(leaderStage({ ...base, earlyBreakout: null }).stage, 'IN_BASE')
  const near = leaderStage({ ...base, trendTemplate: 6, sectorStrong: false, sectorCandidates: 1 })
  assert.equal(near.stage, 'NEAR_BREAKOUT')
  assert.deepEqual(near.reasons, ['Trend Template 6/8', 'Ngành chưa có 2 mã ứng viên', 'Ngành không thuộc 3 nhóm khỏe nhất'])
})

test('earnings follow the saved CAN SLIM C rules and unknown data stays unknown', () => {
  const quarter = (year, quarter, eps, revenue) => ({ period: `Q${quarter} ${year}`, kind: 'quarter', year, quarter, eps, revenue })
  const fresh = new Date().toISOString()
  const passing = earningsVerdict([quarter(2023, 1, 10, 100), quarter(2024, 1, 13, 130)], undefined, 'READY', fresh)
  assert.equal(passing, 'PASS')
  assert.equal(earningsVerdict([quarter(2023, 1, 10, 100), quarter(2024, 1, 11, 130)], undefined, 'READY', fresh), 'FAIL')
  assert.equal(earningsVerdict([], undefined, 'READY', fresh), 'UNKNOWN')
  assert.equal(earningsVerdict([quarter(2023, 1, 10, 100), quarter(2024, 1, 13, 130)], undefined, 'READY', '2020-01-01T00:00:00.000Z'), 'STALE')
})
