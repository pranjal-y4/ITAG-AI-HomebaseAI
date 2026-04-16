"""
Neon (serverless Postgres) client.
Used as the primary relational store for user profiles, applications,
viewings, and lease reviews when you want direct SQL control.

Falls back gracefully if DATABASE_URL is not set.

Neon connection string format:
  postgresql://user:password@ep-xxx.region.aws.neon.tech/dbname?sslmode=require
"""
import os
from contextlib import contextmanager
from typing import Any, Generator

DATABASE_URL = os.getenv("DATABASE_URL", "")

_pool = None


def _get_pool():
    """Lazy-init a psycopg2 connection pool.  Returns None if not configured."""
    global _pool
    if _pool is not None:
        return _pool
    if not DATABASE_URL:
        return None
    try:
        from psycopg2 import pool as pg_pool
        _pool = pg_pool.SimpleConnectionPool(1, 10, dsn=DATABASE_URL)
        return _pool
    except Exception:
        return None


@contextmanager
def get_conn() -> Generator[Any, None, None]:
    """Context manager that yields a psycopg2 connection.  Noop if not configured."""
    pool = _get_pool()
    if pool is None:
        yield None
        return
    conn = pool.getconn()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        pool.putconn(conn)


def run_query(sql: str, params: tuple = ()) -> list[dict] | None:
    """
    Execute a SELECT query and return rows as dicts.
    Returns None if the DB is not configured.
    """
    with get_conn() as conn:
        if conn is None:
            return None
        with conn.cursor() as cur:
            cur.execute(sql, params)
            cols = [desc[0] for desc in cur.description]
            return [dict(zip(cols, row)) for row in cur.fetchall()]


def run_execute(sql: str, params: tuple = ()) -> bool:
    """
    Execute an INSERT / UPDATE / DELETE statement.
    Returns True on success, False if DB not configured or on error.
    """
    with get_conn() as conn:
        if conn is None:
            return False
        try:
            with conn.cursor() as cur:
                cur.execute(sql, params)
            return True
        except Exception:
            return False


# ---------------------------------------------------------------------------
# Tenant Profile helpers
# ---------------------------------------------------------------------------

def upsert_tenant_profile(user_id: str, profile: dict) -> bool:
    sql = """
        INSERT INTO tenant_profiles
            (user_id, full_name, occupation, annual_income, move_in_date,
             has_pets, references_ready, current_location, personal_pitch, preferences, updated_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, NOW())
        ON CONFLICT (user_id) DO UPDATE SET
            full_name        = EXCLUDED.full_name,
            occupation       = EXCLUDED.occupation,
            annual_income    = EXCLUDED.annual_income,
            move_in_date     = EXCLUDED.move_in_date,
            has_pets         = EXCLUDED.has_pets,
            references_ready = EXCLUDED.references_ready,
            current_location = EXCLUDED.current_location,
            personal_pitch   = EXCLUDED.personal_pitch,
            preferences      = EXCLUDED.preferences,
            updated_at       = NOW()
    """
    import json
    return run_execute(sql, (
        user_id,
        profile.get("full_name"),
        profile.get("occupation"),
        profile.get("annual_income"),
        profile.get("move_in_date"),
        profile.get("has_pets", False),
        profile.get("references_ready", False),
        profile.get("current_location"),
        profile.get("personal_pitch"),
        json.dumps(profile.get("preferences", {})),
    ))


def get_tenant_profile(user_id: str) -> dict | None:
    rows = run_query(
        "SELECT * FROM tenant_profiles WHERE user_id = %s LIMIT 1",
        (user_id,),
    )
    return rows[0] if rows else None


# ---------------------------------------------------------------------------
# Application helpers
# ---------------------------------------------------------------------------

def save_application_neon(user_id: str, listing_id: str,
                           application_text: str, score: int,
                           breakdown: list) -> bool:
    import json
    return run_execute(
        """
        INSERT INTO applications
            (user_id, listing_id, application_text, acceptance_score, score_breakdown)
        VALUES (%s, %s, %s, %s, %s::jsonb)
        """,
        (user_id, listing_id, application_text, score, json.dumps(breakdown)),
    )


def get_user_applications(user_id: str) -> list[dict] | None:
    return run_query(
        "SELECT * FROM applications WHERE user_id = %s ORDER BY created_at DESC",
        (user_id,),
    )
