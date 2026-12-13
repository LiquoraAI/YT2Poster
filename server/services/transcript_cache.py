import logging
import sqlite3
from collections.abc import Callable
from contextlib import closing
from pathlib import Path
from zlib import crc32

from filelock import FileLock, Timeout
from pydantic import ValidationError

from server.errors import ServiceError
from server.models import TranscriptResult

logger = logging.getLogger(__name__)
MAX_CACHED_TRANSCRIPTS = 512
LOCK_STRIPES = 64


class TranscriptCache:
    def __init__(self, directory: Path):
        self.directory = directory

    def _connect(self) -> sqlite3.Connection:
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        return sqlite3.connect(self.directory / "transcripts.sqlite3")

    def _read(self, video_id: str) -> TranscriptResult | None:
        try:
            with closing(self._connect()) as connection:
                connection.execute(
                    "CREATE TABLE IF NOT EXISTS transcripts (video_id TEXT PRIMARY KEY, payload TEXT NOT NULL)"
                )
                row = connection.execute(
                    "SELECT payload FROM transcripts WHERE video_id = ?", (video_id,)
                ).fetchone()
            return TranscriptResult.model_validate_json(row[0]) if row else None
        except (OSError, sqlite3.Error, ValidationError) as error:
            logger.warning("YouTube subtitle cache read failed: %s", type(error).__name__)
            return None

    def _write(self, result: TranscriptResult) -> None:
        try:
            with closing(self._connect()) as connection, connection:
                connection.execute(
                    "INSERT OR REPLACE INTO transcripts (video_id, payload) VALUES (?, ?)",
                    (result.video_id, result.model_dump_json()),
                )
                connection.execute(
                    """DELETE FROM transcripts WHERE rowid IN (
                        SELECT rowid FROM transcripts ORDER BY rowid DESC LIMIT -1 OFFSET ?
                    )""",
                    (MAX_CACHED_TRANSCRIPTS,),
                )
        except (OSError, sqlite3.Error) as error:
            logger.warning("YouTube subtitle cache write failed: %s", type(error).__name__)

    def get_or_fetch(self, video_id: str, fetch: Callable[[], TranscriptResult]) -> TranscriptResult:
        hit = self._read(video_id)
        if hit is not None:
            return hit

        # A bounded set of OS-backed locks coordinates cache misses across app workers.
        stripe = crc32(video_id.encode("ascii")) % LOCK_STRIPES
        lock = FileLock(self.directory / f"fetch-{stripe}.lock")
        try:
            lock.acquire(timeout=30)
        except Timeout as error:
            raise ServiceError(503, "TRANSCRIPT_PENDING", "字幕正在获取中，请稍后重试。") from error
        except OSError as error:
            logger.warning("YouTube subtitle cache lock failed: %s", type(error).__name__)
            return fetch()
        try:
            hit = self._read(video_id)
            if hit is not None:
                return hit
            result = fetch()
            self._write(result)
            return result
        finally:
            lock.release()
