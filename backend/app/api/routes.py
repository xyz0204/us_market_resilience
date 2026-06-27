"""
FastAPI route definitions.

Endpoints:
  GET  /api/snapshot                 - Current 6-dim state snapshot
  GET  /api/snapshot/{date}          - State snapshot at a specific date
  GET  /api/dimension/{id}/history   - Time series for one dimension (value + rank)
  GET  /api/historical-matches/{date} - Part-7: months with identical state
  POST /api/refresh                  - Trigger data refresh from FRED
  GET  /api/status                   - Protocol linter status
"""

from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

router = APIRouter(prefix="/api")


# ── Response models ─────────────────────────────────────────────────

class RankResultOut(BaseModel):
    level: Optional[str]
    percentile: Optional[float]
    current_value: Optional[float]
    history_count: int
    sentinel: Optional[str]


class TrendOut(BaseModel):
    delta_pct: Optional[float]        # Δpercentile vs 3 months ago (raw)
    prior_percentile: Optional[float]
    prior_value: Optional[float]


class DimensionSnapshotOut(BaseModel):
    dimension_id: str
    label_zh: str
    label_en: str
    unit: str
    rank_result: RankResultOut
    is_drag: Optional[bool]
    stale_warning: bool
    trend: Optional[TrendOut]
    trend_deteriorating: Optional[bool]


class SystemSnapshotOut(BaseModel):
    decision_date: str
    dimensions: list[DimensionSnapshotOut]
    drag_count: int
    favorable_count: int
    neutral_count: int
    unknown_count: int
    absent_count: int
    deteriorating_count: int


class VulnerabilitySignalOut(BaseModel):
    series_id: str
    label_zh: str
    label_en: str
    current_value: Optional[float]
    prior_value: Optional[float]
    delta: Optional[float]
    signal: str       # "stressed" / "neutral" / "loose" / "unknown"
    interpretation: str


class VulnerabilitySnapshotOut(BaseModel):
    decision_date: str
    nfci: VulnerabilitySignalOut
    nfci_leverage: VulnerabilitySignalOut
    baa_momentum: VulnerabilitySignalOut
    stress_count: int


class DimensionHistoryPoint(BaseModel):
    month: str
    value: Optional[float]
    percentile: Optional[float]
    level: Optional[str]


class HistoricalMatchMonth(BaseModel):
    month: str
    state: dict[str, Optional[str]]   # dim_id -> level / sentinel


class RefreshResult(BaseModel):
    series: dict[str, int]
    timestamp: str


# ── Helpers ─────────────────────────────────────────────────────────

def _parse_date(d: str) -> date:
    try:
        return date.fromisoformat(d)
    except ValueError:
        raise HTTPException(400, f"Invalid date format: {d}. Use YYYY-MM-DD.")


def _snap_to_out(snap) -> SystemSnapshotOut:
    dims = []
    for s in snap.dimensions:
        rr = s.rank_result
        tr = s.trend
        dims.append(DimensionSnapshotOut(
            dimension_id=s.dimension_id,
            label_zh=s.label_zh,
            label_en=s.label_en,
            unit=s.unit,
            rank_result=RankResultOut(
                level=rr.level.value if rr.level else None,
                percentile=rr.percentile,
                current_value=rr.current_value,
                history_count=rr.history_count,
                sentinel=rr.sentinel,
            ),
            is_drag=s.is_drag,
            stale_warning=s.stale_warning,
            trend=TrendOut(
                delta_pct=tr.delta_pct,
                prior_percentile=tr.prior_percentile,
                prior_value=tr.prior_value,
            ) if tr is not None else None,
            trend_deteriorating=s.trend_deteriorating,
        ))
    return SystemSnapshotOut(
        decision_date=str(snap.decision_date),
        dimensions=dims,
        drag_count=snap.drag_count,
        favorable_count=snap.favorable_count,
        neutral_count=snap.neutral_count,
        unknown_count=snap.unknown_count,
        absent_count=snap.absent_count,
        deteriorating_count=snap.deteriorating_count,
    )


def _vuln_to_out(v) -> VulnerabilitySnapshotOut:
    def sig(s) -> VulnerabilitySignalOut:
        return VulnerabilitySignalOut(
            series_id=s.series_id,
            label_zh=s.label_zh,
            label_en=s.label_en,
            current_value=s.current_value,
            prior_value=s.prior_value,
            delta=s.delta,
            signal=s.signal,
            interpretation=s.interpretation,
        )
    return VulnerabilitySnapshotOut(
        decision_date=str(v.decision_date),
        nfci=sig(v.nfci),
        nfci_leverage=sig(v.nfci_leverage),
        baa_momentum=sig(v.baa_momentum),
        stress_count=v.stress_count,
    )


# ── Routes ──────────────────────────────────────────────────────────

@router.get("/snapshot", response_model=SystemSnapshotOut)
def get_current_snapshot():
    from app.engine.dimension_state import compute_snapshot
    snap = compute_snapshot(date.today())
    return _snap_to_out(snap)


@router.get("/snapshot/{as_of}", response_model=SystemSnapshotOut)
def get_snapshot_at(as_of: str):
    d = _parse_date(as_of)
    from app.engine.dimension_state import compute_snapshot
    snap = compute_snapshot(d)
    return _snap_to_out(snap)


@router.get("/dimension/{dimension_id}/history", response_model=list[DimensionHistoryPoint])
def get_dimension_history(
    dimension_id: str,
    start: Optional[str] = Query(None, description="YYYY-MM-DD"),
    end: Optional[str] = Query(None, description="YYYY-MM-DD"),
):
    from app.engine.dimension_state import DIMENSION_MAP
    from app.engine.pit_ranking import compute_rank, NOT_CLASSIFIABLE, NOT_MEASURABLE
    from app.data.vintage_store import get_monthly_series
    import pandas as pd

    if dimension_id not in DIMENSION_MAP:
        raise HTTPException(404, f"Unknown dimension: {dimension_id}")

    series_id, _, _, _, _ = DIMENSION_MAP[dimension_id]

    if series_id == "PRIMARY_SUPPLY":
        return []

    end_date = _parse_date(end) if end else date.today()
    start_date = _parse_date(start) if start else None

    df = get_monthly_series(series_id, decision_date=end_date, start_date=start_date)
    if df.empty:
        return []

    results = []
    for _, row in df.iterrows():
        month_date = date.fromisoformat(row["month"] + "-01")
        rr = compute_rank(series_id, month_date)
        results.append(DimensionHistoryPoint(
            month=row["month"],
            value=row["value"],
            percentile=rr.percentile,
            level=rr.level.value if rr.level else rr.sentinel,
        ))

    return results


@router.get("/historical-matches/{as_of}", response_model=list[HistoricalMatchMonth])
def get_historical_matches(as_of: str):
    """
    Part-7: find all historical months with the exact same 6-dimension state
    as the state at as_of date. Returns raw list, zero aggregation.
    """
    from app.engine.dimension_state import compute_snapshot, DIMENSION_ORDER

    target_date = _parse_date(as_of)
    target_snap = compute_snapshot(target_date)

    # Build target state signature
    target_state = {
        s.dimension_id: (s.rank_result.level.value if s.rank_result.level else s.rank_result.sentinel)
        for s in target_snap.dimensions
    }

    # Scan historical months — check each month going back
    # For efficiency, we only scan months where we have data
    from app.data.vintage_store import get_monthly_series
    from app.engine.dimension_state import DIMENSION_MAP

    # Use DGS2 as the backbone calendar
    backbone = get_monthly_series("DGS2", decision_date=target_date)
    if backbone.empty:
        return []

    matches = []
    for _, row in backbone.iterrows():
        month_date = date.fromisoformat(row["month"] + "-01")
        if month_date >= date(target_date.year, target_date.month, 1):
            continue

        hist_snap = compute_snapshot(month_date)
        hist_state = {
            s.dimension_id: (s.rank_result.level.value if s.rank_result.level else s.rank_result.sentinel)
            for s in hist_snap.dimensions
        }

        if hist_state == target_state:
            matches.append(HistoricalMatchMonth(
                month=row["month"],
                state=hist_state,
            ))

    return matches


@router.get("/vulnerability", response_model=VulnerabilitySnapshotOut)
def get_current_vulnerability():
    from app.engine.vulnerability import compute_vulnerability
    v = compute_vulnerability(date.today())
    return _vuln_to_out(v)


@router.get("/vulnerability/{as_of}", response_model=VulnerabilitySnapshotOut)
def get_vulnerability_at(as_of: str):
    d = _parse_date(as_of)
    from app.engine.vulnerability import compute_vulnerability
    v = compute_vulnerability(d)
    return _vuln_to_out(v)


class BacktestDimData(BaseModel):
    percentile: Optional[float]
    value: Optional[float]
    is_drag: Optional[bool]


class BacktestRow(BaseModel):
    month: str
    dims: dict[str, BacktestDimData]


class BacktestResult(BaseModel):
    event_month: str
    rows: list[BacktestRow]
    dim_order: list[str]
    dim_labels: dict[str, str]


@router.get("/backtest/{year_month}", response_model=BacktestResult)
def get_backtest(year_month: str):
    """
    Return PIT percentiles for 5 visible dims over 4 months (t-3, t-2, t-1, t).
    year_month format: YYYY-MM
    """
    import calendar as _cal
    from app.engine.dimension_state import compute_snapshot, DIMENSION_MAP

    try:
        year = int(year_month[:4])
        month = int(year_month[5:7])
    except (ValueError, IndexError):
        raise HTTPException(400, "Format must be YYYY-MM")

    # Build 6 decision dates: t-3, t-2, t-1, t, t+1, t+2
    decision_dates: list[date] = []
    for delta in range(3, -3, -1):
        m = month - delta
        y = year
        while m <= 0:
            m += 12
            y -= 1
        while m > 12:
            m -= 12
            y += 1
        last_day = _cal.monthrange(y, m)[1]
        decision_dates.append(date(y, m, last_day))

    dim_order = [
        "interest_rate_policy", "duration_supply", "liquidity",
        "volatility_structure", "inflation",
    ]
    dim_labels = {d: DIMENSION_MAP[d][2] for d in dim_order}  # label_zh

    rows = []
    for d in decision_dates:
        snap = compute_snapshot(d)
        dims_data: dict[str, BacktestDimData] = {}
        for s in snap.dimensions:
            if s.dimension_id in dim_order:
                dims_data[s.dimension_id] = BacktestDimData(
                    percentile=s.rank_result.percentile,
                    value=s.rank_result.current_value,
                    is_drag=s.is_drag,
                )
        rows.append(BacktestRow(
            month=f"{d.year}-{d.month:02d}",
            dims=dims_data,
        ))

    return BacktestResult(
        event_month=year_month,
        rows=rows,
        dim_order=dim_order,
        dim_labels=dim_labels,
    )


@router.post("/refresh", response_model=RefreshResult)
def trigger_refresh(force: bool = Query(False)):
    from app.data.fred_client import refresh_all
    results = refresh_all(force=force)
    return RefreshResult(
        series=results,
        timestamp=datetime.now().isoformat(),
    )


@router.get("/status")
def get_status():
    import sys, os
    sys.path.insert(0, str(__file__).split("/backend")[0])
    try:
        import importlib.util
        linter_path = os.path.join(
            os.path.dirname(__file__), "..", "..", "..", "protocol_linter.py"
        )
        spec = importlib.util.spec_from_file_location("protocol_linter", linter_path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mod.run_linter()
        return {"status": "ok", "message": "Protocol linter passed"}
    except Exception as e:
        return {"status": "error", "message": str(e)}
