from datetime import date, timedelta

from protstock.investment_modules import VERSION, leader_snapshot, rank_strength
from protstock.leader_screen import assess_leaders, early_breakout, set_strength_flag


def _days(count, start=date(2023, 1, 2)):
    days, current = [], start
    while len(days) < count:
        if current.weekday() < 5:
            days.append(current)
        current += timedelta(days=1)
    return days


def _bars(closes, volume=1000):
    return [{"date": day.isoformat(), "open": close, "high": close, "low": close, "close": close, "volume": volume}
            for day, close in zip(_days(len(closes)), closes)]


def _weeks(daily):
    weeks = {}
    for bar in daily:
        day = date.fromisoformat(bar["date"])
        weeks.setdefault(day - timedelta(days=day.weekday()), []).append(bar)
    return [{"date": rows[-1]["date"], "open": rows[0]["open"], "close": rows[-1]["close"],
             "high": max(row["high"] for row in rows), "low": min(row["low"] for row in rows),
             "volume": sum(row["volume"] for row in rows), "is_complete": True} for rows in weeks.values()]


def test_rising_stock_passes_seven_template_conditions_and_rising_rs():
    daily = _bars([100 * 1.002 ** index for index in range(430)])
    index = [{**bar, "high": bar["high"]} for bar in _bars([1000.0] * 430)]
    leaders = assess_leaders(daily, _weeks(daily), index)
    assert leaders["available"] is True
    assert leaders["trend_template"] == [True] * 7 + [None]
    assert leaders["trend_template_passed"] == 7
    assert leaders["correcting"] is False
    assert leaders["criteria"]["shallow"] is None
    assert leaders["criteria"]["rs_trend"] is True
    assert leaders["criteria"]["long_ma"] is True
    assert leaders["metrics"]["rs_slope26_pct"] > 0
    assert leaders["metrics"]["long_ma_gap_pct"] > 0


def test_leader_snapshot_keeps_only_what_the_tab_reads():
    rows = [{"symbol_id": 1, "as_of_date": "2026-12-26", "version": VERSION,
             "evidence": {"close": 50, "rs_percentile": 88.0, "early_breakout": True, "leaders": {"available": True}}}]
    assert leader_snapshot(rows) == {"as_of_date": "2026-12-26", "version": VERSION,
                                     "rows": [{"symbol_id": 1, "rs_percentile": 88.0, "early_breakout": True, "leaders": {"available": True}}]}
    assert leader_snapshot([])["rows"] == []


def test_leader_snapshot_uses_the_storage_endpoint_not_the_rest_prefix():
    import httpx
    from types import SimpleNamespace
    from protstock.investment_modules import publish_leader_snapshot
    from protstock.research_archive import ResearchArchive

    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        if request.url.path == "/rest/v1/rpc/protstock_storage_bytes":
            return httpx.Response(200, json=1000)
        assert request.headers["x-upsert"] == "true" and request.headers["Content-Type"] == "application/gzip"
        return httpx.Response(200, json={"Key": "leader-screen/leader-screen.json.gz"})

    archive = ResearchArchive("https://example.supabase.co", "service", transport=httpx.MockTransport(handler))
    try:
        publish_leader_snapshot(SimpleNamespace(_archive=lambda: archive), {"rows": [{"symbol_id": 1}]})
    finally:
        archive.client.close()
    assert seen[-1] == "https://example.supabase.co/storage/v1/object/leader-screen/leader-screen.json.gz"


def test_short_history_is_reported_as_unavailable():
    daily = _bars([100.0] * 40)
    assert assess_leaders(daily, _weeks(daily), daily) == {"available": False}


def test_universe_percentile_completes_the_eighth_condition():
    leaders = {"trend_template": [True] * 7 + [None], "trend_template_passed": 7}
    set_strength_flag(leaders, None)
    assert leaders["trend_template"][7] is None
    set_strength_flag(leaders, 85.0)
    assert leaders["trend_template"][7] is True and leaders["trend_template_passed"] == 8
    weak = {"quality": "VALID", "rs12m": 0.0, "leaders": {"trend_template": [True] * 7 + [None], "trend_template_passed": 7}}
    rows = [{"symbol_id": 1, "evidence": {"quality": "VALID", "rs12m": 30.0, "leaders": {"trend_template": [True] * 7 + [None], "trend_template_passed": 7}}}]
    rows += [{"symbol_id": index + 2, "evidence": dict(weak)} for index in range(20)]
    rank_strength(rows)
    assert rows[0]["evidence"]["leaders"]["trend_template"][8 - 1] is True
    assert rows[1]["evidence"]["leaders"]["trend_template"][7] is False


def test_early_breakout_needs_price_then_volume():
    leaders = {"pivot10w": 110.0}
    assert early_breakout(leaders, 108.0, 2.0) is False
    assert early_breakout(leaders, 112.0, None) is None
    assert early_breakout(leaders, 112.0, 1.6) is True
    assert early_breakout(leaders, 112.0, 1.2) is False


def test_stock_that_holds_on_sell_off_days_counts_every_session():
    index_closes = [985.0 if index % 9 == 0 else 1000.0 for index in range(430)]
    daily = _bars([100.0] * 430)
    leaders = assess_leaders(daily, _weeks(daily), [{**bar, "high": bar["high"]} for bar in _bars(index_closes)])
    assert leaders["metrics"]["selloff_days"] >= 5
    assert leaders["metrics"]["selloff_hold"] == 1.0
