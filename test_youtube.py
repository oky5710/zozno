import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from songs import TRACKS, catalog, update_views, video_info


def video(vid, title, count, channel="other"):
    return {"id": vid, "snippet": {"title": title, "channelId": channel},
            "statistics": {"viewCount": str(count)}}


class YouTubeTest(TestCase):
    def test_midnight_show(self):
        show = "조준호의 [자정가] 25화 사연과 라이브"
        for title in (show, "조준호의 [자정가] 오프닝", "자정가 제 3회", "자정가 EP.12"):
            self.assertIsNone(video_info(video("show", title, 10, "official"), "official"))
        for title in ("자정가", "[FM LIVE] 자정가 - 조준호", "자정가(Midnight Lullaby)"):
            self.assertEqual(video_info(video("song", title, 2, "official"), "official")["song"], "자정가")
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = {"videos": {"show": {"title": show}, "song": {"title": "자정가"}},
                    "views": {"show": 10, "song": 2}}
            path = root / "video-views.json"
            path.write_text(json.dumps(data))
            result = catalog(root)
            self.assertEqual(result["views"], {"song": 2})
            self.assertNotIn("show", result["videos"])
            self.assertEqual(json.loads(path.read_text()), data)

    def test_classification(self):
        for title in ("다른 가수 - 강물", "조준호 귤꽃 / 강물", "2PM 조준호 릴리",
                      "ZOZNO 강물처럼흘러", "Oasis - Wonderwall"):
            self.assertIsNone(video_info(video("a", title, 2), "official"))
        for title, kind in [("조준호 귤꽃 직캠", "직캠"), ("ZOZNO Citrus Flower Cover", "커버"),
                            ("좋아서 하는 밴드 귤꽃 LIVE", "라이브"), ("귤꽃 MV", "뮤직비디오")]:
            info = video_info(video("a", title, 2, "official"), "official")
            self.assertEqual((info["kind"], info["song"]), (kind, "귤꽃"))
        for title in ("조준호 오아시스", "Oasis (feat. ZOZNO)"):
            self.assertEqual(video_info(video("a", title, 1), None)["song"], "Oasis (feat. ZOZNO)")

    @patch.dict("os.environ", YOUTUBE_API_KEY="secret")
    @patch("songs.youtube")
    def test_discovery_and_refresh(self, api):
        ref = TRACKS["귤꽃"]
        def reply(key, endpoint, **params):
            if endpoint == "channels":
                return {"items":[{"id":"artist"}]}
            if endpoint == "search":
                return {"items":[{"id":{"videoId":v}} for v in ("a","b",ref)]}
            self.assertLessEqual(len(params["id"].split(",")), 50)
            self.assertEqual(params["id"].split(",").count("a"), 1)
            return {"items":[video(ref, "귤꽃", 100), video("a","조준호 귤꽃 직캠",50),
                             video("b","강물",30,"artist")]}
        api.side_effect = reply
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            update_views(root, search=True)
            api.reset_mock()
            update_views(root)
            self.assertEqual(api.call_count, 1)
            result = catalog(root)
            self.assertEqual(result["views"], {ref:100,"a":50,"b":30})
            self.assertFalse(result["videos"]["a"]["official"])
            self.assertTrue(result["videos"]["b"]["official"])
            self.assertEqual(len(result["history"]), 2)
