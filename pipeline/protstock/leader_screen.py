"""Weekly leader-screen evidence for the investment module. Descriptive, never a signal."""
from __future__ import annotations

from statistics import mean
from typing import Sequence

from .price_basis import volume_window_is_comparable
from .vcp import _pivot_events

MIN_INDEX_DRAWDOWN_PCT = 5.0
SHALLOW_SHARE = 0.75
RS_SLOPE_WEEKS = 26
RS_MA_WEEKS = 20
LONG_MA_WEEKS = 40
CONTRACT_MAX_SHARE = 0.8
LAST_CONTRACT_MAX_PCT = 12.0
DRY_MAX_RATIO = 0.75
BASE_MAX_WIDTH_PCT = 20.0
FOOTPRINT_WEEKS = 13
UP_DOWN_MIN = 1.2
HEAVY_WEEK_MIN = 3
SELLOFF_DAY_PCT = -1.0
HOLD_MIN_RATIO = 0.7
HOLD_MIN_DAYS = 5
BREAKOUT_VOLUME_MIN = 1.5


def _sma(closes: Sequence[float], length: int) -> float | None:
    return mean(closes[-length:]) if len(closes) >= length else None


def _slope(values: Sequence[float]) -> float | None:
    size = len(values)
    if size < 2:
        return None
    mean_x = (size - 1) / 2
    mean_y = mean(values)
    denominator = sum((index - mean_x) ** 2 for index in range(size))
    if denominator <= 0:
        return None
    return sum((index - mean_x) * (value - mean_y) for index, value in enumerate(values)) / denominator


def _weekly_rs(closed: Sequence[dict], index_close: dict[str, float]) -> list[tuple[dict, float]]:
    """Weekly closes against the index close of the same session only."""
    return [(week, float(week["close"]) / index_close[week["date"]])
            for week in closed if week["date"] in index_close and index_close[week["date"]] > 0 and float(week["close"]) > 0]


def _shallow(stock_drawdown: float | None, index_drawdown: float | None, stock_return13: float | None, index_return13: float | None) -> bool | None:
    if index_drawdown is None or index_drawdown < MIN_INDEX_DRAWDOWN_PCT:
        return None
    if stock_drawdown is None or stock_return13 is None or index_return13 is None:
        return None
    return stock_drawdown <= SHALLOW_SHARE * index_drawdown and stock_return13 >= index_return13


def _rs_trend(pairs: Sequence[tuple[dict, float]]) -> tuple[bool | None, dict]:
    values = [rs for _, rs in pairs]
    slope = _slope(values[-RS_SLOPE_WEEKS:])
    average = _sma(values, RS_MA_WEEKS)
    metrics = {"rs_slope26_pct": None, "rs_vs_ma20_pct": None}
    if slope is None or average is None or not values[-1]:
        return None, metrics
    first = mean(values[-RS_SLOPE_WEEKS:]) - slope * ((RS_SLOPE_WEEKS - 1) / 2)
    metrics["rs_slope26_pct"] = round(slope * (RS_SLOPE_WEEKS - 1) / first * 100, 2) if first else None
    metrics["rs_vs_ma20_pct"] = round((values[-1] / average - 1) * 100, 2)
    return (slope >= 0 and values[-1] >= average), metrics


def _long_ma(closed: Sequence[dict]) -> tuple[bool | None, float | None]:
    closes = [float(week["close"]) for week in closed]
    current, prior = _sma(closes, LONG_MA_WEEKS), _sma(closes[:-4], LONG_MA_WEEKS)
    if current is None or prior is None or closes[-1] is None:
        return None, None
    return (closes[-1] > current > prior), round((closes[-1] / current - 1) * 100, 2)


def _contraction(closed: Sequence[dict], volume_comparable: bool) -> tuple[bool | None, dict]:
    metrics: dict = {"depths_pct": [], "dry_ratio": None, "base_width_pct": None}
    pivots = _pivot_events(closed[-30:]) if len(closed) >= 30 else []
    pairs = [(first, second) for first, second in zip(pivots, pivots[1:])
             if first[0] == "H" and second[0] == "L" and first[2] > second[2] and (first[2] - second[2]) / first[2] >= .02]
    depths = [round((first[2] - second[2]) / first[2] * 100, 2) for first, second in pairs[-3:]]
    metrics["depths_pct"] = depths
    narrowing = len(depths) >= 2 and depths[-1] <= LAST_CONTRACT_MAX_PCT and all(depths[index] <= CONTRACT_MAX_SHARE * depths[index - 1] for index in range(1, len(depths)))
    recent = closed[-13:]
    width = (max(float(week["high"]) for week in recent) / min(float(week["low"]) for week in recent) - 1) * 100
    metrics["base_width_pct"] = round(width, 2)
    if not volume_comparable or len(closed) < 24:
        return None, metrics
    dry = mean(float(week["volume"]) for week in closed[-4:]) / mean(float(week["volume"]) for week in closed[-24:-4])
    metrics["dry_ratio"] = round(dry, 3)
    return (narrowing and dry <= DRY_MAX_RATIO and width <= BASE_MAX_WIDTH_PCT), metrics


def _footprint(closed: Sequence[dict], daily: Sequence[dict], benchmark: Sequence[dict], volume_comparable: bool) -> tuple[bool | None, dict]:
    metrics: dict = {"up_down_volume": None, "heavy_up_weeks": None, "selloff_hold": None, "selloff_days": 0}
    recent = closed[-FOOTPRINT_WEEKS:]
    up = [float(week["volume"]) for index, week in enumerate(recent) if index and float(week["close"]) > float(recent[index - 1]["close"])]
    down = [float(week["volume"]) for index, week in enumerate(recent) if index and float(week["close"]) < float(recent[index - 1]["close"])]
    if volume_comparable and up and down:
        metrics["up_down_volume"] = round(sum(up) / sum(down), 2)
    if volume_comparable and len(closed) >= FOOTPRINT_WEEKS + 10:
        heavy = 0
        for position in range(len(closed) - FOOTPRINT_WEEKS, len(closed)):
            baseline = mean(float(week["volume"]) for week in closed[position - 10:position])
            if baseline > 0 and float(closed[position]["volume"]) > 1.2 * baseline and position and float(closed[position]["close"]) > float(closed[position - 1]["close"]):
                heavy += 1
        metrics["heavy_up_weeks"] = heavy
    index_rows = benchmark[-253:]
    stock_close = {row["date"]: float(row["close"]) for row in daily}
    held = days = 0
    for current, previous in zip(index_rows[1:], index_rows):
        index_return = float(current["close"]) / float(previous["close"]) - 1
        if index_return * 100 > SELLOFF_DAY_PCT:
            continue
        now, before = stock_close.get(current["date"]), stock_close.get(previous["date"])
        if now is None or before is None:
            continue
        days += 1
        held += now / before - 1 > index_return
    metrics["selloff_days"] = days
    if days >= HOLD_MIN_DAYS:
        metrics["selloff_hold"] = round(held / days, 2)
    if metrics["up_down_volume"] is None or metrics["heavy_up_weeks"] is None or metrics["selloff_hold"] is None:
        return None, metrics
    return (metrics["up_down_volume"] >= UP_DOWN_MIN and metrics["heavy_up_weeks"] >= HEAVY_WEEK_MIN and metrics["selloff_hold"] >= HOLD_MIN_RATIO), metrics


def _trend_template(daily: Sequence[dict]) -> list[bool | None]:
    closes = [float(row["close"]) for row in daily]
    close = closes[-1]
    sma50, sma150, sma200 = _sma(closes, 50), _sma(closes, 150), _sma(closes, 200)
    sma200_prior = _sma(closes[:-21], 200)
    year = daily[-252:] if len(daily) >= 252 else []
    low52 = min(float(row["low"]) for row in year) if year else None
    high52 = max(float(row["high"]) for row in year) if year else None
    return [
        close > sma150 and close > sma200 if sma150 is not None and sma200 is not None else None,
        sma150 > sma200 if sma150 is not None and sma200 is not None else None,
        sma200 > sma200_prior if sma200 is not None and sma200_prior is not None else None,
        sma50 > sma150 and sma50 > sma200 if None not in (sma50, sma150, sma200) else None,
        close > sma50 if sma50 is not None else None,
        close >= 1.3 * low52 if low52 else None,
        close >= .75 * high52 if high52 else None,
        None,  # Relative strength percentile is filled once the universe is ranked.
    ]


def assess_leaders(daily: Sequence[dict], weekly: Sequence[dict], benchmark: Sequence[dict]) -> dict:
    """Measure the six leader criteria on closed weekly bars and date-matched index rows."""
    if len(daily) < 60 or len(benchmark) < 60:
        return {"available": False}
    closed = [week for week in weekly if week.get("is_complete")]
    index_close = {row["date"]: float(row["close"]) for row in benchmark}
    index_year = benchmark[-252:]
    index_high = max(float(row.get("high") or row["close"]) for row in index_year)
    index_drawdown = (1 - float(benchmark[-1]["close"]) / index_high) * 100
    year = daily[-252:]
    stock_drawdown = (1 - float(daily[-1]["close"]) / max(float(row["high"]) for row in year)) * 100
    pairs = _weekly_rs(closed, index_close)
    index_weekly = [(week, index_close[week["date"]]) for week in closed if week["date"] in index_close]
    stock_return13 = index_return13 = None
    if len(index_weekly) >= 14:
        stock_return13 = (float(closed[-1]["close"]) / float(closed[-14]["close"]) - 1) * 100
        index_return13 = (index_weekly[-1][1] / index_weekly[-14][1] - 1) * 100
    volume_ok = volume_window_is_comparable(daily[-115:])
    rs_trend, rs_metrics = _rs_trend(pairs)
    long_ma, ma_gap = _long_ma(closed)
    contraction, contraction_metrics = _contraction(closed, volume_ok)
    footprint, footprint_metrics = _footprint(closed, daily, benchmark, volume_ok)
    template = _trend_template(daily)
    prior_weeks = closed[-11:-1] if len(closed) >= 11 else []
    pivot = max(float(week["high"]) for week in prior_weeks) if prior_weeks else None
    return {
        "available": True,
        "week": closed[-1]["date"],
        "correcting": index_drawdown >= MIN_INDEX_DRAWDOWN_PCT,
        "index_drawdown_pct": round(index_drawdown, 2),
        "stock_drawdown_pct": round(stock_drawdown, 2),
        "return13_stock_pct": round(stock_return13, 2) if stock_return13 is not None else None,
        "return13_index_pct": round(index_return13, 2) if index_return13 is not None else None,
        "criteria": {
            "shallow": _shallow(stock_drawdown, index_drawdown, stock_return13, index_return13),
            "rs_trend": rs_trend,
            "long_ma": long_ma,
            "contraction": contraction,
            "footprint": footprint,
        },
        "metrics": {**rs_metrics, "long_ma_gap_pct": ma_gap, **contraction_metrics, **footprint_metrics},
        "trend_template": template,
        "trend_template_passed": sum(1 for flag in template if flag is True),
        "pivot10w": round(pivot, 4) if pivot else None,
    }


def set_strength_flag(leaders: dict, percentile: float | None) -> None:
    """The eighth Trend Template condition is the universe RS percentile."""
    flags = leaders.get("trend_template")
    if not flags or percentile is None:
        return
    flags[7] = percentile >= 70
    leaders["trend_template_passed"] = sum(1 for flag in flags if flag is True)


def early_breakout(leaders: dict, close: float, volume_ratio: float | None) -> bool | None:
    pivot = leaders.get("pivot10w")
    if not pivot:
        return None
    if close <= pivot:
        return False
    return None if volume_ratio is None else volume_ratio >= BREAKOUT_VOLUME_MIN
