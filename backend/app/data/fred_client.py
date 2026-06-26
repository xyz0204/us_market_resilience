"""
FRED data fetcher with release-timing-aware as_of_date assignment.

For each series, we apply the as_of_date rule from frozen_spec_v6:
  - DGS2, THREEFYTP10, VIXCLS: as_of_date = observation_date (real-time daily)
  - WALCL, WTREGEN, RRPTTLD:   as_of_date = Thursday following the Wednesday reference date
  - CPILFESL:                  as_of_date = BLS release date (approx. day 12 of following month)
"""

from datetime import date, timedelta
from typing import Optional

import pandas as pd

from app.config import settings
from app.data.vintage_store import get_last_fetched, log_fetch, upsert_records


def _fred():
    from fredapi import Fred
    if not settings.FRED_API_KEY:
        raise RuntimeError(
            "FRED_API_KEY not set. Add it to .env file.\n"
            "Get a free key at: https://fred.stlouisfed.org/docs/api/api_key.html"
        )
    return Fred(api_key=settings.FRED_API_KEY)


# ── Release-timing helpers ──────────────────────────────────────────

def _next_thursday(d: date) -> date:
    """Return the Thursday on or after date d."""
    days_ahead = (3 - d.weekday()) % 7  # Thursday = weekday 3
    return d + timedelta(days=days_ahead if days_ahead else 7)


def _cpi_release_date(reference_month: date) -> date:
    """
    Approximate BLS CPI release date: ~12th of the month following reference_month.
    BLS typically releases between the 10th and 15th.
    """
    if reference_month.month == 12:
        return date(reference_month.year + 1, 1, 12)
    return date(reference_month.year, reference_month.month + 1, 12)


def _end_of_month(d: date) -> date:
    """Last day of the month containing d."""
    if d.month == 12:
        return date(d.year + 1, 1, 1) - timedelta(days=1)
    return date(d.year, d.month + 1, 1) - timedelta(days=1)


# ── Per-series fetch logic ──────────────────────────────────────────

def fetch_daily_eom(series_id: str, start: str = "1950-01-01") -> int:
    """
    Fetch a daily FRED series, resample to end-of-month.
    as_of_date = actual last observation date in that month (not the period-end index date),
    so in-progress months (where month-end is in the future) are still visible today.
    Used for: DGS2, THREEFYTP10.
    """
    fred = _fred()
    raw: pd.Series = fred.get_series(series_id, observation_start=start)
    raw = raw.dropna()

    # Group by month: value = last value, actual_last_date = last observation's real date
    df = raw.resample("ME").last().dropna()
    # Build a map from period-end → actual last observation date in that month
    last_obs_date = raw.resample("ME").apply(lambda x: x.index[-1].date() if len(x) > 0 else None)

    records = []
    for dt, val in df.items():
        ref = dt.date()                         # period-end (e.g., 2026-06-30)
        asof = last_obs_date.get(dt) or ref     # actual last obs date (e.g., 2026-06-26)
        records.append((ref, asof, float(val)))

    count = upsert_records(series_id, records)
    log_fetch(series_id, date.today())
    return count


def fetch_vix(start: str = "1990-01-02") -> int:
    """
    Fetch VIXCLS daily, compute monthly arithmetic mean.
    as_of_date = last trading day of the month.
    """
    fred = _fred()
    raw: pd.Series = fred.get_series("VIXCLS", observation_start=start)
    raw = raw.dropna()

    df = raw.resample("ME").agg(["mean", "last"]).dropna()
    last_obs_date = raw.resample("ME").apply(lambda x: x.index[-1].date() if len(x) > 0 else None)

    records = []
    for dt, row in df.iterrows():
        ref = dt.date()
        asof = last_obs_date.get(dt) or ref   # actual last obs day, not period-end
        records.append((ref, asof, float(row["mean"])))

    count = upsert_records("VIXCLS_MONTHLY", records)

    # Also store raw daily for charting
    raw_records = []
    for dt, val in raw.items():
        d = dt.date()
        raw_records.append((d, d, float(val)))
    upsert_records("VIXCLS", raw_records)

    log_fetch("VIXCLS", date.today())
    return count


def fetch_liquidity(start: str = "2002-12-18") -> int:
    """
    Fetch WALCL, WTREGEN, RRPTTLD (weekly Wednesday), compute net liquidity.
    Also compute NET_LIQ_YOY = YoY % change of net liquidity (primary signal).
    as_of_date = Thursday following the Wednesday reference date.
    Formula regimes per frozen_spec_v6.
    """
    fred = _fred()

    walcl: pd.Series = fred.get_series("WALCL", observation_start=start).dropna()
    wtregen: pd.Series = fred.get_series("WTREGEN", observation_start=start).dropna()
    rrpttld: pd.Series = fred.get_series("RRPTTLD", observation_start="2013-07-03").dropna()

    # Store raw component series (for charting)
    for sid, s in [("WALCL", walcl), ("WTREGEN", wtregen), ("RRPTTLD", rrpttld)]:
        raw_records = []
        for dt, val in s.items():
            d = dt.date()
            asof = _next_thursday(d)
            raw_records.append((d, asof, float(val)))
        upsert_records(sid, raw_records)

    # Align indexes to common weekly dates
    df = pd.DataFrame({"WALCL": walcl, "WTREGEN": wtregen, "RRPTTLD": rrpttld})
    df = df.sort_index()

    # Forward-fill WTREGEN and RRPTTLD for weeks they lag
    df["WTREGEN"] = df["WTREGEN"].ffill()
    df["RRPTTLD"] = df["RRPTTLD"].fillna(0.0)

    # Monthly: take the last weekly observation per month
    monthly = df.resample("ME").last()
    last_wed = df["WALCL"].resample("ME").apply(
        lambda x: x.index[-1].date() if len(x.dropna()) > 0 else None
    )

    # Build monthly net liquidity records
    net_records = []
    for dt, row in monthly.iterrows():
        ref = dt.date()
        actual_wed = last_wed.get(dt)
        asof = _next_thursday(actual_wed) if actual_wed else _next_thursday(ref)
        walcl_val = row["WALCL"]
        if pd.isna(walcl_val):
            continue

        # Net liquidity regime (frozen)
        if ref >= date(2013, 7, 1):
            net = walcl_val - (row["WTREGEN"] or 0.0) - (row["RRPTTLD"] or 0.0)
        elif ref >= date(2003, 1, 1):
            net = walcl_val - (row["WTREGEN"] or 0.0)
        else:
            net = walcl_val

        net_records.append((ref, asof, float(net)))

    # Compute YoY % change from monthly net liquidity series
    # Positive = liquidity expanding (favorable); negative = contracting (drag)
    sorted_records = sorted(net_records, key=lambda x: x[0])
    net_by_date = {r[0]: r for r in sorted_records}
    sorted_dates = [r[0] for r in sorted_records]

    yoy_records = []
    for i, ref in enumerate(sorted_dates):
        if i < 12:
            continue
        prior_ref = sorted_dates[i - 12]
        current_val = net_by_date[ref][2]
        prior_val = net_by_date[prior_ref][2]
        if prior_val and abs(prior_val) > 1.0:
            yoy = (current_val / prior_val - 1) * 100.0
            asof = net_by_date[ref][1]
            yoy_records.append((ref, asof, round(yoy, 4)))

    count = upsert_records("NET_LIQUIDITY", net_records)
    count += upsert_records("NET_LIQ_YOY", yoy_records)
    log_fetch("NET_LIQUIDITY", date.today())
    return count


def fetch_cpilfesl(start: str = "1956-02-01") -> int:
    """
    Fetch CPILFESL (Core CPI monthly), compute YoY deviation from 2%.
    as_of_date = approx BLS release date (~12th of following month).
    Requires 12 prior months for YoY; marks earlier values as unavailable.
    """
    fred = _fred()
    raw: pd.Series = fred.get_series("CPILFESL", observation_start=start).dropna()

    # Store raw index for charting
    raw_records = []
    for dt, val in raw.items():
        d = dt.date()
        asof = _cpi_release_date(d)
        raw_records.append((d, asof, float(val)))
    upsert_records("CPILFESL", raw_records)

    # YoY computation
    yoy = raw.pct_change(12) * 100
    deviation = yoy - 2.0

    records = []
    for dt, val in deviation.items():
        if pd.isna(val):
            continue
        ref = dt.date()
        asof = _cpi_release_date(ref)
        records.append((ref, asof, float(val)))

    count = upsert_records("INFLATION_INDEX", records)
    log_fetch("INFLATION_INDEX", date.today())
    return count


def fetch_baa_spread(start: str = "1986-01-02") -> int:
    """
    Fetch BAA10Y (Moody's Baa - 10Y Treasury spread, daily, percentage points).
    Replaces VIX as the risk-premium dimension in v7.
    Direct market price of risk capital supply — not a formula-derived statistic.
    as_of_date = actual last observation date in month.
    """
    fred = _fred()
    raw: pd.Series = fred.get_series("BAA10Y", observation_start=start)
    raw = raw.dropna()

    df = raw.resample("ME").last().dropna()
    last_obs_date = raw.resample("ME").apply(lambda x: x.index[-1].date() if len(x) > 0 else None)

    records = []
    for dt, val in df.items():
        ref = dt.date()
        asof = last_obs_date.get(dt) or ref
        records.append((ref, asof, float(val)))

    count = upsert_records("HY_OAS", records)
    log_fetch("HY_OAS", date.today())
    return count


# ── Primary supply (stub) ──────────────────────────────────────────

def fetch_nfci(start: str = "1971-01-08") -> int:
    """
    Fetch NFCI and NFCILM (Chicago Fed National Financial Conditions Index, weekly).
    Negative = loose/accommodative, Positive = tight/stressed.
    as_of_date = Thursday following the Wednesday observation date.
    """
    fred = _fred()
    count = 0
    for series_id in ("NFCI", "NFCILEVERAGE"):
        raw: pd.Series = fred.get_series(series_id, observation_start=start).dropna()
        monthly = raw.resample("ME").last().dropna()
        last_obs = raw.resample("ME").apply(
            lambda x: x.index[-1].date() if len(x) > 0 else None
        )
        records = []
        for dt, val in monthly.items():
            ref = dt.date()
            actual_obs = last_obs.get(dt)
            asof = _next_thursday(actual_obs) if actual_obs else _next_thursday(ref)
            records.append((ref, asof, float(val)))
        count += upsert_records(series_id, records)
    log_fetch("NFCI", date.today())
    return count


def fetch_primary_supply() -> int:
    """
    EDGAR-derived series — not yet implemented.
    Returns 0 and marks dimension as NOT_MEASURABLE.
    """
    print("INFO: primary_supply (EDGAR) not yet implemented → NOT_MEASURABLE")
    return 0


# ── Orchestrator ──────────────────────────────────────────

SERIES_FETCHERS = {
    "DGS2":            lambda: fetch_daily_eom("DGS2", start="1976-06-01"),
    "THREEFYTP10":     lambda: fetch_daily_eom("THREEFYTP10", start="1961-06-14"),
    "HY_OAS":          fetch_baa_spread,
    "NET_LIQUIDITY":   fetch_liquidity,
    "INFLATION_INDEX": fetch_cpilfesl,
    "NFCI":            fetch_nfci,
    "PRIMARY_SUPPLY":  fetch_primary_supply,
}


def refresh_all(force: bool = False) -> dict[str, int]:
    """Fetch all series. Skip if fetched today unless force=True."""
    results = {}
    for name, fetcher in SERIES_FETCHERS.items():
        last = get_last_fetched(name)
        if not force and last == date.today():
            results[name] = 0
            continue
        print(f"Fetching {name}...")
        try:
            results[name] = fetcher()
        except Exception as e:
            print(f"  ERROR fetching {name}: {e}")
            results[name] = -1
    return results
