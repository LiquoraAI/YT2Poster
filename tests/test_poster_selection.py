import asyncio
import json
import unittest

import httpx

from server.config import Settings
from server.errors import ServiceError
from server.models import SummaryRequest
from server.services.ai import generate_poster


def poster(count):
    return json.dumps(dict(headline="标题", summary="摘要", sections=[
        dict(title=str(i), content="正文") for i in range(count)
    ]))


class PosterSelectionTests(unittest.IsolatedAsyncioTestCase):
    async def generate(self, text, respond):
        request = SummaryRequest(
            video=dict(video_id="abcdefghijk", title="测试", channel_title="频道", thumbnail_url=""),
            transcript=text,
        )
        settings = Settings(_env_file=None, dashscope_api_key="test")

        def handler(request):
            prompt = json.loads(request.content)["messages"][-1]["content"]
            result = respond(prompt)
            return httpx.Response(200, json={
                "choices": [{"finish_reason": "length" if result is None else "stop",
                             "message": {"content": result}}],
                "usage": {"completion_tokens": 10},
            })

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await asyncio.wait_for(generate_poster(client, request, settings), timeout=5)

    async def test_split_only_failed_chunk_and_keep_end(self):
        calls = []

        def respond(prompt):
            calls.append(prompt)
            self.assertIn("比较基准", prompt)
            self.assertIn("预测与实绩", prompt)
            if "字幕片段：" in prompt:
                chunk = prompt.split("字幕片段：\n")[1]
                return None if len(chunk) == 36000 else chunk[-1]
            self.assertIn("尾", prompt)
            self.assertIn("120–150字", prompt)
            self.assertIn("通常精选5–7个", prompt)
            self.assertIn("预期与实际的落差", prompt)
            return poster(9)

        result = await self.generate("字" * 44306 + "尾", respond)
        self.assertEqual(len(calls), 5)
        self.assertEqual([s.title for s in result.content.sections], list("01234567"))
        self.assertEqual(result.usage.output_tokens, 50)

    async def test_shorter_retry_without_padding(self):
        calls = []

        def respond(prompt):
            calls.append(prompt)
            return None if len(calls) == 1 else poster(2)

        result = await self.generate("片段", respond)
        self.assertIn("全片最多5个", calls[1])
        self.assertEqual(len(result.content.sections), 2)

    async def test_retry_is_bounded(self):
        with self.assertRaises(ServiceError) as error:
            await self.generate("片段", lambda _: None)
        self.assertEqual(error.exception.code, "AI_OUTPUT_TRUNCATED")

    async def test_repair(self):
        responses = iter(["invalid", poster(3)])
        result = await self.generate("片段", lambda _: next(responses))
        self.assertEqual(len(result.content.sections), 3)

    async def test_shorten_only_oversized_later_stories(self):
        for count in (3, 5, 7, 8):
            data = json.loads(poster(count))
            for section in data["sections"]:
                section["content"] = "重" * 190
            data["sections"][-1]["content"] = "短" * 90

            def respond(prompt):
                if "按各自目标字数" not in prompt:
                    self.assertIn("80–120字", prompt)
                    return json.dumps(data)
                edits = json.loads(prompt.splitlines()[-1])
                self.assertEqual(list(edits), [str(i) for i in range(4, count)])
                return json.dumps({k: "改" * (135 if k == "4" else 100) for k in edits})

            result = await self.generate("材料", respond)
            self.assertEqual([len(s.content) for s in result.content.sections],
                             ([190] * 3 + [135] + [100] * 4)[:count - 1] + [90])

    async def test_keep_complete_story_if_shortening_fails(self):
        data = json.loads(poster(5))
        data["sections"][-1]["content"] = "证据" * 100
        responses = iter([json.dumps(data), None])
        result = await self.generate("材料", lambda _: next(responses))
        self.assertEqual(result.content.sections[-1].content, "证据" * 100)

    async def test_preserve_full_sentences_from_oversized_rewrite(self):
        data = json.loads(poster(5))
        data["sections"][-1]["content"] = "原" * 210
        sentence = "数" * 24 + "。"
        responses = iter([json.dumps(data), json.dumps({"5": sentence * 6})])
        result = await self.generate("材料", lambda _: next(responses))
        self.assertEqual(result.content.sections[-1].content, sentence * 4)

    async def test_nested_rewrite(self):
        data = json.loads(poster(5))
        data["sections"][-1]["content"] = "原" * 210
        responses = iter([json.dumps(data), json.dumps({"5": {"正文": "改" * 95}})])
        result = await self.generate("材料", lambda _: next(responses))
        self.assertEqual(result.content.sections[-1].content, "改" * 95)
