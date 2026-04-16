"""
Background job scheduler.
- Scrapes Daft.ie + student accommodation every 24 hours.
- Runs an alert-matching pass every 5 minutes.
"""
import asyncio
import logging
import time

from apscheduler.schedulers.background import BackgroundScheduler

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None


# ---------------------------------------------------------------------------
# Scrape jobs (run in background thread via APScheduler)
# ---------------------------------------------------------------------------

def _run_daft_scrape():
    """Full re-scrape of Daft.ie rental listings."""
    try:
        from backend.scrapers.daft_scraper import scrape_daft
        from backend.api.listings_scraper import _cache, _enrich
        logger.info("Scheduled scrape: fetching Daft.ie listings...")
        fresh = [_enrich(l) for l in scrape_daft(max_listings=30)]
        _cache["listings"] = fresh
        _cache["scraped_at"] = time.time()
        logger.info("Scheduled scrape complete — %d listings cached.", len(fresh))
    except Exception as exc:
        logger.warning("Scheduled scrape failed: %s", exc)


def _run_student_scrape():
    """Full re-scrape of Daft.ie student accommodation."""
    try:
        from backend.scrapers.student_scraper import scrape_student_accommodation
        from backend.api.student_listings import _student_cache
        logger.info("Scheduled student scrape: fetching student listings...")
        fresh = scrape_student_accommodation(max_listings=30)
        _student_cache["listings"] = fresh
        _student_cache["scraped_at"] = time.time()
        logger.info("Student scrape complete — %d listings cached.", len(fresh))
    except Exception as exc:
        logger.warning("Student scrape failed: %s", exc)


# ---------------------------------------------------------------------------
# Alert matching (async, every 5 min)
# ---------------------------------------------------------------------------

async def _alert_worker():
    logger.info("Alert worker starting...")
    while True:
        try:
            from backend.db.supabase_client import get_active_alerts, get_all_listings_from_db
            alerts = get_active_alerts()
            if alerts:
                logger.info("Alert check: %d active alerts.", len(alerts))
        except Exception:
            pass
        await asyncio.sleep(300)   # 5 minutes


def start_background_jobs():
    global _scheduler

    # Async alert worker
    asyncio.create_task(_alert_worker())

    # APScheduler for scraping (runs every 24 hours, with immediate first run)
    _scheduler = BackgroundScheduler(timezone="Europe/Dublin")
    _scheduler.add_job(_run_daft_scrape,    "interval", hours=24, id="daft_scrape",    next_run_time=__import__("datetime").datetime.now())
    _scheduler.add_job(_run_student_scrape, "interval", hours=24, id="student_scrape", next_run_time=__import__("datetime").datetime.now())
    _scheduler.start()
    logger.info("APScheduler started — Daft.ie + student scrape every 24 hours.")
