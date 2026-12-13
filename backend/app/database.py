"""PostgreSQL access. Every query in this project uses %s placeholders
(parameterized SQL), so user input is never pasted into a query string."""
import logging
from contextlib import contextmanager
from pathlib import Path

from psycopg2.extras import RealDictCursor
from psycopg2.pool import ThreadedConnectionPool

from .config import DATABASE_URL

log = logging.getLogger("skillswap")
_pool: ThreadedConnectionPool | None = None
SCHEMA_FILE = Path(__file__).resolve().parent.parent / "sql" / "schema.sql"


def init_pool() -> None:
    global _pool
    _pool = ThreadedConnectionPool(1, 10, dsn=DATABASE_URL)


def close_pool() -> None:
    if _pool is not None:
        _pool.closeall()


def create_schema() -> None:
    with db_cursor() as cur:
        cur.execute(SCHEMA_FILE.read_text())
    log.info("Database schema is ready")


@contextmanager
def db_cursor():
    """Yields a dict-style cursor. Commits when the block ends cleanly,
    rolls back if anything inside it raises (including HTTPException)."""
    assert _pool is not None, "Database pool not initialised"
    conn = _pool.getconn()
    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        _pool.putconn(conn)
