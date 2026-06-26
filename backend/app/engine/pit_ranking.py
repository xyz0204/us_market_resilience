"""
PIT (Point-In-Time) full-history percentile ranking engine.

Rules from frozen_spec_v6:
  - percentile_rank_t = 100 * count(history < v_t) / count(history)
  - history = values strictly before month t, as_of_date <= decision_date
  - boundary_lower = 33.333333
  - boundary_upper = 66.666667
  - min_history = 36 months
"""

import calendar
from dataclasses import dataclass
from datetime import date
from enum import Enum
from typing import Optional

NOT_CLASSIFIABLE = "NOT_CLASSIFIABLE"
NOT_MEASURABLE = "PRIMARY_SUPPLY_NOT_MEASURABLE"

BOUNDARY_LOWER = 33.333333
BOUNDARY_UPPER = 66.666667
MIN_HISTORY_MONTHS = 36

# Stale signal: same classification for N consecutive months
STALE_SIGNAL_THRESHOLD = 12


class Level(str, Enum):
    UP = "上"
    FLAT = "平"
    DOWN = "下"


@dataclass
class RankResult:
    level: Optional[Level]          # None if NOT_CLASSIFIABLE / NOT_MEASURABLE
    percentile: Optional[float]     # 0-100
    current_value: Optional[float]
    history_count: int
    sentinel: Optional[str]         # NOT_CLASSIFIABLE / NOT_MEASURABLE / None
    stale_warning: bool = False


def classify_rank(percentile: float) -> Level:
    if percentile <= BOUNDARY_LOWER:
        return Level.DOWN
    elif percentile <= BOUNDARY_UPPER:
        return Level.FLAT
    else:
        return Level.UP


def compute_rank(
    series_id: str,
    decision_date: date,
    min_date: Optional[date] = None,
) -> RankResult:
    """
    Compute the PIT rank as of decision_date.

    Finds the most recently available monthly value visible as of decision_date
    (handles release-lag: CPI for month T released in T+1 is correctly used
    as the 'current' value when running the display in T+1).

    Anti-lookahead: enforced by as_of_date <= decision_date filters in vintage_store.
    min_date: restrict history window to this start date (regime window restriction).
    """
    from app.data.vintage_store import get_most_recent_value_as_of, get_history_as_of

    # Step 1: find most recent visible value
    current_val, ref_date = get_most_recent_value_as_of(series_id, decision_date)
    if current_val is None or ref_date is None:
        return RankResult(
            level=None, percentile=None, current_value=None,
            history_count=0, sentinel=NOT_CLASSIFIABLE
        )

    # Step 2: get all monthly values strictly before ref_date, visible as of decision_date
    history = get_history_as_of(
        series_id, before_month=ref_date, decision_date=decision_date, min_date=min_date
    )

    if len(history) < MIN_HISTORY_MONTHS:
        return RankResult(
            level=None, percentile=None, current_value=current_val,
            history_count=len(history), sentinel=NOT_CLASSIFIABLE
        )

    # percentile_rank = 100 * count(v in history where v < current_val) / count(history)
    below_count = sum(1 for v in history if v < current_val)
    percentile = 100.0 * below_count / len(history)

    level = classify_rank(percentile)
    return RankResult(
        level=level,
        percentile=round(percentile, 2),
        current_value=current_val,
        history_count=len(history),
        sentinel=None,
    )


TREND_THRESHOLD = 5.0   # pp change over 3 months counts as directional movement


def _months_ago(d: date, n: int) -> date:
    """Return the date n months before d, clamped to valid month-end if needed."""
    month = d.month - n
    year = d.year
    while month <= 0:
        month += 12
        year -= 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(d.day, last_day))


@dataclass
class TrendResult:
    delta_pct: Optional[float]        # Δpercentile: current - 3mo ago (raw, not direction-adjusted)
    prior_percentile: Optional[float]
    prior_value: Optional[float]


def compute_trend(
    series_id: str, decision_date: date, min_date: Optional[date] = None
) -> TrendResult:
    """
    Compute 3-month change in PIT percentile.
    delta_pct > 0 means percentile moved UP.
    Caller applies drag direction to determine if UP is good or bad.
    """
    current = compute_rank(series_id, decision_date, min_date=min_date)
    prior_date = _months_ago(decision_date, 3)
    prior = compute_rank(series_id, prior_date, min_date=min_date)

    if current.percentile is None or prior.percentile is None:
        return TrendResult(delta_pct=None, prior_percentile=prior.percentile, prior_value=prior.current_value)

    delta = round(current.percentile - prior.percentile, 1)
    return TrendResult(
        delta_pct=delta,
        prior_percentile=prior.percentile,
        prior_value=prior.current_value,
    )


def compute_rank_series(
    series_id: str,
    decision_dates: list[date],
) -> list[tuple[date, RankResult]]:
    """Compute PIT ranks for a list of decision_dates (one rank per date)."""
    return [(d, compute_rank(series_id, d)) for d in decision_dates]


def check_stale(level_series: list[Optional[Level]]) -> bool:
    """Return True if the last STALE_SIGNAL_THRESHOLD values are all the same non-None level."""
    recent = [l for l in level_series[-STALE_SIGNAL_THRESHOLD:] if l is not None]
    if len(recent) < STALE_SIGNAL_THRESHOLD:
        return False
    return len(set(recent)) == 1 and recent[0] in (Level.UP, Level.DOWN)
