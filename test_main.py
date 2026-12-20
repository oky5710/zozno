import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import main


class Pipeline(unittest.TestCase):
    def test_failed_publish_keeps_previous_snapshot(self):
        import viewer
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "dashboard.json"
            viewer.publish(target, "previous")
            with patch.object(Path, "replace", side_effect=OSError), self.assertRaises(OSError):
                viewer.publish(target, "new")
            self.assertEqual(target.read_text(), "previous")
            self.assertEqual(list(target.parent.iterdir()), [target])

    def test_filter(self):
        self.assertTrue(main.matched("조 준호 좋아서 하는 밴드"))
        self.assertTrue(main.matched("Zo Zno"))
        self.assertFalse(main.matched("가수 인터뷰 유도 선수 조준호"))
        self.assertFalse(main.matched("조준호"))

    def test_repeat(self):
        with tempfile.TemporaryDirectory() as tmp:
            for _ in range(2):
                main.save_raw(Path(tmp), main.demo())
                docs = main.prepare(Path(tmp))
                self.assertEqual(len(docs),6)
                self.assertEqual(sum(d is None for d,_ in docs),2)

    def test_dates_and_url(self):
        self.assertEqual(main.published(dict(pubDate="Wed, 31 Dec 2025 17:00:00 +0000")),"2026-01-01")
        self.assertEqual(main.normalize("https://A.kr/x?id=1&utm_source=y#x"),"https://a.kr/x?id=1")

    @patch.dict("os.environ", NAVER_CLIENT_ID="test", NAVER_CLIENT_SECRET="test")
    @patch("main.requests.Session")
    def test_pages(self,session):
        get = session.return_value.__enter__.return_value.get
        get.return_value.json.return_value = {"items":[{}]*100}
        rows = list(main.collect(2))
        self.assertEqual(get.call_args.kwargs["headers"], {
            "X-NCP-APIGW-API-KEY-ID": "test", "X-NCP-APIGW-API-KEY": "test"})
        self.assertEqual(get.call_args.kwargs["params"]["format"], "json")
        self.assertEqual({r[0] for r in rows},{"blog","news","webkr"})
        self.assertEqual([c.kwargs["params"]["start"] for c in get.call_args_list[:2]],[1,101])

    def test_collection_only(self):
        import csv
        import sqlite3
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = main.save_raw(root, main.demo())
            with path.open(encoding="utf-8-sig") as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(len(rows), 7)
            self.assertEqual(rows[0]["published"], "2026-01-01")
            self.assertEqual(rows[-1]["published"], "")
            with sqlite3.connect(root / "mentions.db") as db:
                self.assertEqual(db.execute("SELECT count(*) FROM raw").fetchone()[0], 7)
                self.assertEqual(db.execute("SELECT count(*) FROM documents").fetchone()[0], 0)
            main.prepare(root)
            self.assertEqual(list(root.glob("raw-*.csv")), [path])

    def test_migration(self):
        import sqlite3
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with sqlite3.connect(root / "mentions.db") as db:
                db.executescript("""
                CREATE TABLE raw(source,query,collected,policy,item);
                INSERT INTO raw VALUES('news','zozno','2026-01-01','{}','{}');
                CREATE TABLE documents(url,source,published,body,fingerprint);
                INSERT INTO documents VALUES('u','news',NULL,'body','body');
                """)
            db.close()
            for _ in range(2):
                with main.database(root) as db:
                    self.assertEqual(db.execute("SELECT status,row_count FROM collection_runs").fetchall(),
                                     [('legacy', 1)])
                    self.assertEqual(db.execute("SELECT query,item FROM raw").fetchall(), [('zozno','{}')])
                    self.assertEqual(db.execute("SELECT body FROM documents").fetchall(), [('body',)])
                    self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_failed_run(self):
        def broken():
            yield next(main.demo())
            raise TimeoutError("private")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            main.save_raw(root, main.demo())
            with self.assertRaises(TimeoutError):
                main.save_raw(root, broken())
            with main.database(root) as db:
                self.assertEqual(db.execute("SELECT status,row_count,error FROM collection_runs ORDER BY id").fetchall(),
                                 [('success',7,None),('failed',0,'TimeoutError')])
                self.assertEqual(db.execute("SELECT count(*) FROM raw_documents").fetchone()[0], 7)

    @patch.dict("os.environ", NAVER_CLIENT_ID="private", NAVER_CLIENT_SECRET="private")
    @patch("main.requests.Session")
    def test_check_api(self, session):
        from unittest.mock import Mock
        get = session.return_value.__enter__.return_value.get
        get.side_effect = [Mock(status_code=status, json=lambda b=body: b) for status, body in [
            (401, {"errorCode":"024", "errorMessage":"private"}),
            (200, {"items":[]}), (403, {"error":{"errorCode":"private"}})]]
        with patch("builtins.print") as output:
            self.assertFalse(main.check_api())
        self.assertEqual(get.call_count, 3)
        for call, source in zip(get.call_args_list, ("blog", "news", "webkr")):
            self.assertEqual(call.args[0], "https://naverapihub.apigw.ntruss.com/search/v1/" + source)
            self.assertEqual(call.kwargs["params"]["format"], "json")
            self.assertFalse(call.kwargs["allow_redirects"])
        self.assertIn("024", str(output.call_args_list))
        self.assertNotIn("private", str(output.call_args_list))

    def test_other_junho(self):
        self.assertNotIn("조 준호 가수", main.cfg["extra_queries"])
        self.assertTrue(main.other_junho("2pm 이준호 콘서트"))
        self.assertFalse(main.matched("가수 조 준호, 투피엠 준호"))
        self.assertTrue(main.matched("좋아서 하는 밴드 조준호와 2PM 준호"))
        self.assertTrue(main.matched("ZOZNO와 투피엠 준호"))
        self.assertTrue(main.matched("가수 조준호 단독 공연"))

    def test_retired_query(self):
        import viewer
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            main.save_raw(root, [
                ("blog", "조 준호 가수", dict(title="가수 조준호 예전결과", link="https://a.kr")),
                ("news", "조준호 가수", dict(title="가수 조준호 공연", link="https://b.kr")),
            ])
            page = viewer.build(root, main.published, main.other_junho, main.matched, main.cfg).read_text()
            data = json.loads(page)
            self.assertEqual(set(data), {"rows", "igDefaults", "music", "events"})
            self.assertEqual([r["title"] for r in data["rows"]], ["가수 조준호 공연"])
            lyrics = (root / "lyrics.json").read_text(encoding="utf-8")
            self.assertIn("counts", json.loads(lyrics)["스탠드업"])
            self.assertFalse(list(root.glob("*.html")))
            self.assertNotIn("가수 조준호 공연", lyrics)
            self.assertNotIn("조 준호 가수", page)
            self.assertIn("조준호 가수", page)
            self.assertEqual(main.prepare(root), [(None, "가수 조준호 공연")])
            with main.database(root) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM raw").fetchone()[0], 2)

    def test_url_groups_and_candidates(self):
        import sqlite3
        from dedup import normalize, fingerprint
        url = "https://blog.naver.com/abc/123"
        mobile = "http://m.blog.naver.com/abc/123/?utm_source=test"
        self.assertEqual(normalize(mobile), url)
        self.assertEqual(normalize("https://blog.naver.com/PostView.naver?blogId=abc&logNo=123"), url)
        self.assertNotEqual(normalize("https://a.kr/?id=2"), normalize("https://a.kr/?id=3"))
        self.assertIsNone(fingerprint("같은 제목", ""))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            main.save_raw(root, [
                ("blog", "zozno", dict(title="ZOZNO", description="공연", link=url)),
                ("blog", "조준호 가수", dict(title="ZOZNO", description="공연!", link=mobile)),
                ("news", "zozno", dict(title="zozno", description="공 연", link=url+"4")),
            ])
            with sqlite3.connect(root / "mentions.db") as db:
                db.executescript("""
                    DROP TABLE documents;
                    CREATE TABLE documents(url TEXT PRIMARY KEY, source TEXT, published TEXT,
                        body TEXT, fingerprint TEXT UNIQUE, raw_id INTEGER REFERENCES raw_documents);
                    INSERT INTO documents VALUES('old','blog',NULL,'text','hash',1);
                    PRAGMA user_version=1;
                """)
            db.close()
            with main.database(root) as db:
                self.assertEqual(db.execute("SELECT body FROM documents").fetchone(), ("text",))
            for _ in range(2):
                self.assertEqual(len(main.prepare(root)), 2)
            with main.database(root) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM raw").fetchone(), (3,))
                self.assertEqual(db.execute("SELECT count(DISTINCT fingerprint) FROM documents").fetchone(), (1,))
                self.assertEqual(db.execute("SELECT raw_id FROM documents WHERE url=?", (url,)).fetchone(), (2,))
                self.assertFalse(db.execute("PRAGMA foreign_key_check").fetchall())

    def test_event_import(self):
        import events
        with tempfile.TemporaryDirectory() as tmp, main.database(Path(tmp)) as db:
            with db:
                events.sync_events(db)
                events.sync_events(db)
            self.assertEqual(db.execute("SELECT count(*) FROM live_events").fetchone()[0],
                             len(list(events.events())))
            self.assertEqual(db.execute("SELECT count(*) FROM raw_documents").fetchone()[0], 0)

    def test_keyword_counts(self):
        from keywords import ranking
        rows = ranking(["가수 조준호 공연 공연", "ZOZNO 공연 좋아서 하는 밴드"], main.cfg)
        self.assertIn(("공연", 3, 2), rows)
        self.assertIn(("좋아서하는밴드", 1, 1), rows)
        self.assertFalse({"가수","조준호","zozno"} & {r[0] for r in rows})

    def test_song_names(self):
        from songs import mentions
        self.assertEqual(mentions("기차소리와 기차 소리, 귤꽃을 들었다"), ["귤꽃", "기차 소리"])
        self.assertFalse(mentions("소파 여행자를 위한 가이드 북, 스탠드업코미디"))
        self.assertIn("소파 여행자", mentions("소파 여행자와 오로라체이서"))

    @patch.dict("os.environ", YOUTUBE_API_KEY="private")
    @patch("songs.requests.get")
    def test_views(self, get):
        from songs import catalog, update_views
        get.return_value.json.return_value = {"items":[
            {"id":"uOtC2ayGlpA","statistics":{"viewCount":"350"}},
            {"id":"ytest","statistics":{}}]}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            update_views(root)
            self.assertEqual(catalog(root)["views"], {"uOtC2ayGlpA":350})
            self.assertNotIn("private",(root/"video-views.json").read_text())
            get.return_value.json.return_value["items"][0]["statistics"]["viewCount"]="380"
            update_views(root)
            self.assertEqual([x["views"]["uOtC2ayGlpA"] for x in catalog(root)["history"]], [350,380])

    def test_masked_singer(self):
        import viewer
        self.assertTrue(main.matched("가수 조준호 공연"))
        self.assertTrue(main.matched("ZOZNO 복면가왕 리뷰"))
        self.assertFalse(main.matched("복면가왕 조준호 가수"))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            main.save_raw(root, [("news", "zozno", dict(title="ZOZNO 조 준호",
                description="<b>복면</b> 가왕", link="https://example.org/1"))])
            page = viewer.render(root, main.published, main.other_junho, main.matched, main.cfg)
            # The Instagram rule editor also contains the exclusion term.
            self.assertEqual(json.loads(page)["rows"], [])
            self.assertEqual(main.prepare(root), [])
            with main.database(root) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM raw").fetchone()[0], 1)

    def test_judo_and_junhyun(self):
        import viewer
        for term in ("조준현", "조 준현과", "유도", "유도선수", "전 유도 국가대표", "남자유도 경기", "신랑 수업2", "유도 쌍둥이", "조둥이"):
            self.assertFalse(main.matched("ZOZNO 가수 조준호 " + term), term)
        self.assertTrue(main.matched("가수 조준호 관객의 호응을 유도했다"))
        self.assertTrue(main.matched("조준호 가수의 여유도 돋보였다"))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            main.save_raw(root, [("news","zozno",dict(title="ZOZNO",description=t,link=f"https://a.kr/{i}"))
                                for i,t in enumerate(["조준현","유도","공연"])])
            page = viewer.render(root, main.published, main.other_junho, main.matched, main.cfg)
            self.assertNotIn("https://a.kr/0",page)
            self.assertNotIn("https://a.kr/1",page)
            self.assertIn("https://a.kr/2",page)
            self.assertEqual(main.prepare(root), [(None,"ZOZNO 공연")])

    def test_excluded_blog_urls(self):
        import viewer
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            main.save_raw(root, [("blog", "zozno", dict(title="ZOZNO", description="공연",
                link="https://m.blog.naver.com/" + path)) for path in
                ("sakray/224504591206", "snmpv3/224495164175?from=search", "sakray/123")])
            page = viewer.render(root, main.published, main.other_junho, main.matched, main.cfg)
            self.assertNotIn("224504591206", page)
            self.assertNotIn("224495164175", page)
            self.assertIn("sakray/123", page)
            self.assertEqual(len(main.prepare(root)), 1)
            with main.database(root) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM raw").fetchone()[0], 3)

    def test_lyric_stats(self):
        from lyrics import CATALOG, TRACKS, OUTPUT, count_words
        from keywords import analyzer
        import json
        stats = json.loads(OUTPUT.read_text(encoding="utf-8"))
        self.assertEqual({k:v["id"] for k,v in stats.items()}, TRACKS)
        self.assertTrue(all(s["counts"]["명사"] for s in stats.values()))
        self.assertEqual(len(set(TRACKS.values())), len(TRACKS))
        self.assertEqual(sum(x["official"] for x in stats.values()), 12)
        for title, item in CATALOG.items():
            self.assertEqual({key:stats[title][key] for key in item}, item)
            self.assertIn(item["credit"], ("단독작사", "공동작사", "미참여"))
        self.assertEqual(stats["Oasis (feat. ZOZNO)"]["credit"], "미참여")
        self.assertEqual(stats["우린 함께 할 거야"]["credit"], "공동작사")
        self.assertEqual(stats["신문배달"]["credit"], "단독작사")
        words = count_words(analyzer(()), "밤을 지나 밤이 온다")
        self.assertEqual(words["명사"]["밤"], 2)
        self.assertIn("오다", words["동사"])
        self.assertNotIn("라", count_words(analyzer(()), "라라라 라 라 라")["명사"])
