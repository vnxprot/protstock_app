// Weekly leader-screen market context and candidate table for the Relative Strength tab.
import { formatDate } from '../lib/date'
import { LEADER_CRITERIA, leaderStage, type LeaderEvidence, type LeaderKey, type MarketRecovery } from '../lib/leaderScreen'

export type Candidate = {
  symbol: string; symbolId: number; sector: string; evidence: LeaderEvidence; rs: number | null; early: boolean | null
  checks: Record<LeaderKey, boolean | null>; passed: number; applicable: number; trendTemplate: number
}
export type LeaderMarket = { recovery: MarketRecovery; drawdown: number | null; gateOpen: boolean; asOf: string }

const recoveryLabel = (state: MarketRecovery['state'], ftdDate: string | null) => state === 'FTD_CONFIRMED' ? `Đã có FTD ${formatDate(ftdDate)}`
  : state === 'RALLY_ATTEMPT' ? 'Đang thử hồi' : state === 'NEW_LOW' ? 'Đang lập đáy mới' : 'Chưa đủ dữ liệu'

export function LeaderCandidates({ candidates, sectors, market, minPassed, onMinPassed, onPick }: {
  candidates: Candidate[]; sectors: string[]; market: LeaderMarket; minPassed: number; onMinPassed: (value: number) => void; onPick: (symbol: string) => void
}) {
  const eligible = candidates.filter(item => item.passed >= minPassed)
  const sectorCount = new Map<string, number>()
  eligible.forEach(item => sectorCount.set(item.sector, (sectorCount.get(item.sector) ?? 0) + 1))
  const rows = eligible.map(item => ({
    ...item, stage: leaderStage({ earlyBreakout: item.early, trendTemplate: item.trendTemplate, sectorStrong: sectors.includes(item.sector), gateOpen: market.gateOpen, sectorCandidates: sectorCount.get(item.sector) ?? 0 }),
  })).sort((a, b) => b.passed - a.passed || (b.rs ?? -1) - (a.rs ?? -1) || a.symbol.localeCompare(b.symbol)).slice(0, 40)
  const stageLabel = { WAIT_FTD: 'Chờ FTD', IN_BASE: 'Chưa vượt nền', NEAR_BREAKOUT: 'Vượt nền, thiếu điều kiện', EARLY_BREAKOUT: 'Vượt nền sớm' } as const
  const mark = (value: boolean | null) => value === true ? '✓' : value === false ? '✗' : '—'
  return <section className="rs-leaders" aria-label="Ứng viên dẫn dắt">
    <div className="rs-leaders-head"><div><h3>Ứng viên dẫn dắt</h3><p className="rs-meta">Sàng lọc hằng tuần trên tuần đã đóng cửa. Điểm là số tiêu chí đạt, không phải xác suất tăng.</p></div>
      <div className="rs-chips" role="group" aria-label="Điểm tối thiểu">{[3, 4, 5].map(value => <button key={value} type="button" aria-pressed={minPassed === value} onClick={() => onMinPassed(value)}>Từ {value} điểm</button>)}</div></div>
    <dl className="rs-summary rs-market-strip">
      <div className="rs-stat"><dt>VN-Index cách đỉnh 52 tuần</dt><dd>{market.drawdown == null ? '—' : market.drawdown.toFixed(1)}%<small>{market.drawdown != null && market.drawdown >= 5 ? 'Thị trường đang điều chỉnh' : 'Không trong điều chỉnh từ 5%'}</small></dd></div>
      <div className="rs-stat"><dt>Hồi phục của VN-Index</dt><dd>{recoveryLabel(market.recovery.state, market.recovery.ftdDate)}<small>{market.recovery.rallyLowDate ? `Đáy hồi ${formatDate(market.recovery.rallyLowDate)}` : 'Cần ít nhất 35 phiên'}</small></dd></div>
      <div className="rs-stat"><dt>Bước 2 · Cổng mua</dt><dd>{market.gateOpen ? 'Mở' : 'Đóng'}<small>{market.gateOpen ? 'Đã có FTD hoặc thị trường cho phép' : 'Chỉ theo dõi, chưa chuyển sang bước 3'}</small></dd></div>
      <div className="rs-stat"><dt>Ứng viên</dt><dd>{eligible.length}/{candidates.length}<small>Tính đến {formatDate(market.asOf)}</small></dd></div>
    </dl>
    {rows.length ? <div className="rs-table-frame"><table className="rs-leaders-table">
      <thead><tr><th scope="col">Mã</th><th scope="col">Ngành</th><th scope="col">Điểm</th>{LEADER_CRITERIA.map(([key, label]) => <th key={key} scope="col" title={label}>{label}</th>)}<th scope="col">TT</th><th scope="col">RS</th><th scope="col">Bước 3</th></tr></thead>
      <tbody>{rows.map(item => <tr key={item.symbolId}>
        <th scope="row"><button type="button" className="rs-pick" onClick={() => onPick(item.symbol)}>{item.symbol}</button></th>
        <td>{item.sector}</td>
        <td><strong>{item.passed}/{item.applicable}</strong></td>
        {LEADER_CRITERIA.map(([key]) => <td key={key} data-mark={item.checks[key] == null ? 'none' : item.checks[key] ? 'pass' : 'fail'}>{mark(item.checks[key])}</td>)}
        <td>{item.trendTemplate}/8</td>
        <td>{item.rs == null ? '—' : item.rs.toFixed(0)}</td>
        <td><span className="rs-stage" data-stage={item.stage.stage} title={item.stage.reasons.join(' · ')}>{stageLabel[item.stage.stage]}</span></td>
      </tr>)}</tbody>
    </table></div> : <p className="market-empty" role="status">{candidates.length ? 'Không có mã đạt điểm tối thiểu trong phiên đã công bố.' : 'Chưa có dữ liệu sàng lọc. Dữ liệu được tính lại sau mỗi phiên EOD.'}</p>}
    <p className="rs-meta">Bước 3 cần: vượt đỉnh 10 tuần với khối lượng từ 1,5 lần trung bình 50 phiên, Trend Template từ 7 trong 8, ngành thuộc 3 nhóm sức khỏe cao nhất và có từ 2 mã ứng viên. RS là phân vị lợi suất 12 tháng trong Prot Universe. Lợi nhuận theo quy tắc C của CAN SLIM, nguồn VCI chưa kiểm chứng.</p>
  </section>
}
