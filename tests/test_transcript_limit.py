import asyncio
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from server.config import Settings
from server.models import SummaryRequest
from server.services.ai import generate_poster
from server.services.transcript_cache import TranscriptCache
from server.services.youtube import get_transcript


class TranscriptLimitTests(unittest.TestCase):
    @patch("server.services.youtube.YouTubeTranscriptApi")
    def test_cache_preserves_full_text(self, api):
        url = "https://www.youtube.com/watch?v=abcdefghijk"
        text = "字" * 159999 + "🎬尾"
        track = SimpleNamespace(language_code="zh", is_generated=False,
                                fetch=lambda: [SimpleNamespace(text=text)])
        api.return_value.list.return_value = [track]
        with tempfile.TemporaryDirectory() as directory:
            cache = TranscriptCache(Path(directory))
            for limit in (160000, 10, len(text), len(text) + 1):
                result = get_transcript(url, limit, cache)
                self.assertEqual(result.text, text[:limit])
                self.assertEqual(result.character_count, len(result.text))
                self.assertEqual(result.original_character_count,
                                 len(text) if limit < len(text) else None)
            api.return_value.list.assert_called_once()

    @patch("server.services.ai._completion")
    def test_direct_request_is_trimmed_before_chunking(self, completion):
        completion.return_value = '{"headline":"标题","summary":"摘要","sections":[{"title":"题","content":"文"}]}'
        request = SummaryRequest(
            video=dict(video_id="abcdefghijk", title="测试", channel_title="频道", thumbnail_url=""),
            transcript="开头🎬" + "尾" * 500000,
        )
        settings = Settings(_env_file=None, dashscope_api_key="test", max_transcript_chars=3)
        asyncio.run(generate_poster(None, request, settings))
        completion.assert_awaited_once()
        self.assertTrue(completion.await_args.args[2][-1]["content"].endswith("开头🎬"))
