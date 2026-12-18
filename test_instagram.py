from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock
from instagram import fetch, save, rows, database


class InstagramTest(TestCase):
    def test_empty_recent_and_paging(self):
        session = Mock()
        session.get.return_value.json.side_effect = [
            {"data":[{"id":"123"}]}, {"data":[]},
            {"data":[{"id":"1"}], "paging":{"next":"https://example.org/private",
                                             "cursors":{"after":"abc"}}},
            {"data":[{"id":"2"}]}]
        results = list(fetch(session, "42", "zozno", 2))
        self.assertEqual([item["id"] for _, _, item in results], ["1","2"])
        self.assertEqual(session.get.call_args.kwargs["params"]["after"], "abc")
        self.assertEqual(session.get.call_args.args[0], "https://graph.facebook.com/v27.0/123/top_media")

    def test_repeat_and_overlap(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            post = dict(id="123", timestamp="2025-12-31T23:00:00+0000", caption="노래",
                        access_token="never-store")
            save(root, [("zozno","top_media",post)]*2)
            save(root, [("가수","recent_media",dict(post, comments_count=3))])
            with database(root) as db:
                row, = rows(db)
                self.assertEqual(row["date"], "2026-01-01")
                self.assertEqual(row["queries"], ["#zozno","#가수"])
                self.assertIsNone(row["likes"])
                self.assertEqual(row["comments"], 3)
                self.assertNotIn("never-store", db.execute("SELECT payload FROM ig_posts").fetchone()[0])
