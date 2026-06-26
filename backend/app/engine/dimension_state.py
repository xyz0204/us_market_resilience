"""
Computes the six-dimension state snapshot for a given decision_date.
Maps each dimension to its series_id, direction, and display metadata.
"""

from dataclasses import dataclass
from datetime import date
from typing import Optional

from datetime import date as _date

from app.engine.pit_ranking import (
    Level, RankResult, TrendResult, NOT_CLASSIFIABLE, NOT_MEASURABLE,
    TREND_THRESHOLD, compute_rank, compute_trend, check_stale,
)

# Frozen mapping: dimension_id → (series_id, is_drag_when_high, label_zh, label_en, unit)
DIMENSION_MAP = {
    "interest_rate_policy": ("DGS2",            True,  "利率/政策",   "Interest Rate / Policy",    "percent"),
    "duration_supply":      ("THREEFYTP10",     True,  "久期供给",    "Duration Supply",            "percent"),
    "liquidity":            ("NET_LIQ_YOY",     False, "流动性",      "Liquidity",                  "% YoY"),
    "primary_supply":       ("PRIMARY_SUPPLY",  True,  "一级市场供给", "Primary Market Supply",      "bn USD"),
    "volatility_structure": ("HY_OAS",          True,  "风险溢价",    "Risk Premium / HY Spread",   "bps"),
    "inflation":            ("INFLATION_INDEX", True,  "通胀",        "Inflation",                  "pp vs 2%"),
}

# Per-dimension history window: restrict PIT ranking to post-regime data
# Rationale: pre-2000 inflation lived in a structurally different monetary regime
#            (pre-internet, pre-globalization, pre-Fed inflation-targeting credibility)
DIMENSION_MIN_DATE: dict[str, _date] = {
    "inflation": _date(2000, 1, 1),
}

DIMENSION_ORDER = [
    "interest_rate_policy",
    "duration_supply",
    "liquidity",
    "primary_supply",
    "volatility_structure",
    "inflation",
]


@dataclass
class DimensionSnapshot:
    dimension_id: str
    label_zh: str
    label_en: str
    unit: str
    series_id: str
    is_drag_when_high: bool

    rank_result: RankResult
    is_drag: Optional[bool]         # True=drag, False=favorable, None=unknown
    stale_warning: bool

    trend: Optional[TrendResult]    # None for PRIMARY_SUPPLY
    trend_deteriorating: Optional[bool]  # True=moving toward drag; False=improving; None=stable/unknown


@dataclass
class SystemSnapshot:
    decision_date: date
    dimensions: list[DimensionSnapshot]
    drag_count: int
    favorable_count: int
    neutral_count: int          # 平 (classified but neither drag nor favorable)
    unknown_count: int          # NOT_CLASSIFIABLE (insufficient history)
    absent_count: int           # NOT_MEASURABLE (primary supply)
    deteriorating_count: int    # dims trending toward drag direction


def _trend_deteriorating(trend: Optional[TrendResult], drag_when_high: bool) -> Optional[bool]:
    """
    True  = trending toward drag (bad direction)
    False = trending toward favorable (good direction)
    None  = stable or no trend data
    """
    if trend is None or trend.delta_pct is None:
        return None
    if abs(trend.delta_pct) < TREND_THRESHOLD:
        return None
    # For drag-when-high: delta_pct > 0 (percentile rising) = deteriorating
    # For drag-when-low (liquidity): delta_pct < 0 (percentile falling) = deteriorating
    if drag_when_high:
        return trend.delta_pct > 0
    else:
        return trend.delta_pct < 0


def _is_drag(level: Optional[Level], drag_when_high: bool) -> Optional[bool]:
    """
    True  = drag (上 in drag-oriented, 下 in favorable-oriented)
    False = favorable (下 in drag-oriented, 上 in favorable-oriented)
    None  = neutral (平) or unknown/absent
    """
    if level is None or level == Level.FLAT:
        return None   # 平 is neutral, not counted as either drag or favorable
    if drag_when_high:
        return level == Level.UP
    else:
        return level == Level.DOWN


def compute_snapshot(decision_date: date) -> SystemSnapshot:
    snapshots = []

    for dim_id in DIMENSION_ORDER:
        series_id, drag_when_high, label_zh, label_en, unit = DIMENSION_MAP[dim_id]

        min_date = DIMENSION_MIN_DATE.get(dim_id)

        if series_id == "PRIMARY_SUPPLY":
            rr = RankResult(
                level=None, percentile=None, current_value=None,
                history_count=0, sentinel=NOT_MEASURABLE
            )
            tr = None
        else:
            rr = compute_rank(series_id, decision_date, min_date=min_date)
            tr = compute_trend(series_id, decision_date, min_date=min_date)

        drag = _is_drag(rr.level, drag_when_high)
        trend_bad = _trend_deteriorating(tr, drag_when_high)

        snap = DimensionSnapshot(
            dimension_id=dim_id,
            label_zh=label_zh,
            label_en=label_en,
            unit=unit,
            series_id=series_id,
            is_drag_when_high=drag_when_high,
            rank_result=rr,
            is_drag=drag,
            stale_warning=False,
            trend=tr,
            trend_deteriorating=trend_bad,
        )
        snapshots.append(snap)

    drag_count = sum(1 for s in snapshots if s.is_drag is True)
    favorable_count = sum(1 for s in snapshots if s.is_drag is False)
    neutral_count = sum(
        1 for s in snapshots
        if s.is_drag is None
        and s.rank_result.level == Level.FLAT
    )
    unknown_count = sum(
        1 for s in snapshots
        if s.is_drag is None
        and s.rank_result.sentinel == NOT_CLASSIFIABLE
    )
    absent_count = sum(
        1 for s in snapshots if s.rank_result.sentinel == NOT_MEASURABLE
    )
    deteriorating_count = sum(
        1 for s in snapshots if s.trend_deteriorating is True
    )

    return SystemSnapshot(
        decision_date=decision_date,
        dimensions=snapshots,
        drag_count=drag_count,
        favorable_count=favorable_count,
        neutral_count=neutral_count,
        unknown_count=unknown_count,
        absent_count=absent_count,
        deteriorating_count=deteriorating_count,
    )
