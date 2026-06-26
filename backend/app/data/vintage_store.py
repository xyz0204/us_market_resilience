"""
Vintage snapshot store (SQLite).

Schema:
  vintage_records(series_id, reference_date, as_of_date, value)
  - reference_date: the calendar date the value belongs to (e.g., 2024-05-31)
  - as_of_date: the date the market could actually see this value (release date)

Anti-lookahead: every query filters as_of_date <= decision_date.
"""

import sqlite3
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Optional

import pandas as pd

from app.config import settings


def _conn() -> sqlite3.Connection:
    c = sqlite3.connect(settings.DB_PATH)
    c.execute("PRAGMA journal_mode=WAL")
    return c


@contextmanager
def _cursor():
    with _conn() as c:
        cur = c.cursor()
        yield cur
        c.commit()


def init_db() -> None:
    with _cursor() as cur:
        cur.executescript("""
            CREATE TABLE IF NOT EXISTS vintage_records (
                series_id      TEXT    NOT NULL,
                reference_date TEXT    NOT NULL,
                as_of_date     TEXT    NOT NULL,
                value          REAL,
                PRIMARY KEY (series_id, reference_date, as_of_date)
            );

            CREATE INDEX IF NOT EXISTS idx_vr_series_asof
                ON vintage_records(series_id, as_of_date);

            CREATE TABLE IF NOT EXISTS fetch_log (
                series_id    TEXT PRIMARY KEY,
                last_fetched TEXT NOT NULL
            );
        """)


def upsert_records(series_id: str, records: list[tuple[date, date, Optional[float]]]) -> int:
    """Insert or replace (series_id, reference_date, as_of_date, value) tuples."""
    rows = [(series_id, str(ref), str(asof), val) for ref, asof, val in records]
    with _cursor() as cur:
        cur.executemany(
            "INSERT OR REPLACE INTO vintage_records VALUES (?,?,?,?)", rows
        )
    return len(rows)


def log_fetch(series_id: str, fetched_at: date) -> None:
    with _cursor() as cur:
        cur.execute(
            "INSERT OR REPLACE INTO fetch_log VALUES (?,?)",
            (series_id, str(fetched_at)),
        )


def get_last_fetched(series_id: str) -> Optional[date]:
    with _cursor() as cur:
        cur.execute("SELECT last_fetched FROM fetch_log WHERE series_id=?", (series_id,))
        row = cur.fetchone()
    return date.fromisoformat(row[0]) if row else None


def get_most_recent_value_as_of(
    series_id: str, decision_date: date
) -> tuple[Optional[float], Optional[date]]:
    """
    Return (value, reference_date) for the most recently available monthly observation
    visible as of decision_date. This handles release-lag correctly: CPI for month T
    is released in T+1, so the most recent CPI visible on June 15 is May's value.

    Returns (None, None) if no data is available.
    """
    with _cursor() as cur:
        cur.execute(
            """
            SELECT value, reference_date FROM vintage_records
            WHERE series_id = ?
              AND as_of_date <= ?
              AND value IS NOT NULL
            ORDER BY reference_date DESC, as_of_date DESC
            LIMIT 1
            """,
            (series_id, str(decision_date)),
        )
        row = cur.fetchone()
    if row is None or row[0] is None:
        return None, None
    return float(row[0]), date.fromisoformat(row[1])


def get_history_as_of(
    series_id: str, before_month: date, decision_date: date,
    min_date: Optional[date] = None,
) -> list[float]:
    """
    Return one value per calendar month strictly before before_month,
    each being the most recent revision visible as of decision_date.

    Anti-lookahead: enforced by as_of_date <= decision_date.
    min_date: if set, exclude history before this date (regime window restriction).
    """
    cutoff = date(before_month.year, before_month.month, 1)

    assert decision_date >= cutoff, (
        f"Anti-lookahead violation: decision_date {decision_date} < before_month {before_month}"
    )

    min_filter = str(min_date) if min_date else "0001-01-01"

    with _cursor() as cur:
        cur.execute(
            """
            SELECT month, value FROM (
                SELECT strftime('%Y-%m', reference_date) AS month,
                       value,
                       ROW_NUMBER() OVER (
                           PARTITION BY strftime('%Y-%m', reference_date)
                           ORDER BY as_of_date DESC
                       ) AS rn
                FROM vintage_records
                WHERE series_id = ?
                  AND reference_date < ?
                  AND reference_date >= ?
                  AND as_of_date <= ?
                  AND value IS NOT NULL
            ) WHERE rn = 1
            ORDER BY month ASC
            """,
            (series_id, str(cutoff), min_filter, str(decision_date)),
        )
        rows = cur.fetchall()

    return [float(r[1]) for r in rows]


def get_monthly_series(
    series_id: str, decision_date: date, start_date: Optional[date] = None
) -> pd.DataFrame:
    """
    Return a DataFrame with columns [month, value, as_of_date] for all months
    up to and including the month containing decision_date, using each month's
    most recent revision visible as of that month's end (for history display).
    """
    start_str = str(start_date) if start_date else "1900-01-01"
    with _cursor() as cur:
        cur.execute(
            """
            SELECT month, value, as_of_date FROM (
                SELECT strftime('%Y-%m', reference_date) AS month,
                       value,
                       as_of_date,
                       ROW_NUMBER() OVER (
                           PARTITION BY strftime('%Y-%m', reference_date)
                           ORDER BY as_of_date DESC
                       ) AS rn
                FROM vintage_records
                WHERE series_id = ?
                  AND reference_date >= ?
                  AND as_of_date <= ?
                  AND value IS NOT NULL
            ) WHERE rn = 1
            ORDER BY month ASC
            """,
            (series_id, start_str, str(decision_date)),
        )
        rows = cur.fetchall()

    return pd.DataFrame(rows, columns=["month", "value", "as_of_date"])
