"""Collect hashtag samples. Never persist tokens or pagination URLs."""
from datetime import datetime, timezone, timedelta
import json
import os
import re

import requests

from storage import database

KST = timezone(timedelta(hours=9))
FIELDS = "id,caption,media_type,permalink,timestamp,like_count,comments_count"


def fetch(session, user, tag, pages):
    def get(path, **params):
        response = session.get("https://graph.facebook.com/v27.0/" + path,
                               params=dict(user_id=user, **params), timeout=30,
                               allow_redirects=False)
        payload = response.json()
        if not response.ok or "error" in payload:
            code = payload.get("error", {}).get("code", response.status_code)
            raise SystemExit(f"#{tag} Meta 오류 {code} · 토큰과 권한을 확인하세요.")
        return payload

    ids = get("ig_hashtag_search", q=tag)["data"]
    if not ids:
        print(f"#{tag} 검색 결과 없음")
        return
    hashtag = int(ids[0]["id"])
    for edge in ("recent_media", "top_media"):
        params = dict(fields=FIELDS, limit=50)
        for _ in range(pages):
            result = get(f"{hashtag}/{edge}", **params)
            for item in result["data"]:
                yield tag, edge, item
            paging = result.get("paging", {})
            cursor = paging.get("cursors", {}).get("after")
            if not paging.get("next") or not cursor or cursor == params.get("after"):
                break
            params["after"] = cursor


def save(root, records):
    now = datetime.now(KST).isoformat(timespec="seconds")
    with database(root) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS ig_posts(
            id TEXT PRIMARY KEY, payload TEXT NOT NULL, collected TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS ig_matches(
            post TEXT REFERENCES ig_posts(id), tag TEXT, edge TEXT,
            PRIMARY KEY(post,tag,edge))""")
        for tag, edge, item in records:
            post = str(item["id"])
            datetime.fromisoformat(item["timestamp"])
            data = {k:item[k] for k in FIELDS.split(",") if k in item}
            db.execute("""INSERT INTO ig_posts VALUES(?,?,?) ON CONFLICT(id)
                DO UPDATE SET payload=excluded.payload, collected=excluded.collected""",
                       (post, json.dumps(data, ensure_ascii=False), now))
            db.execute("INSERT OR IGNORE INTO ig_matches VALUES(?,?,?)", (post, tag, edge))


def collect(root, tags, pages):
    token = os.getenv("INSTAGRAM_ACCESS_TOKEN")
    user = os.getenv("INSTAGRAM_USER_ID")
    if not token or not user:
        raise SystemExit(".env에 INSTAGRAM_ACCESS_TOKEN, INSTAGRAM_USER_ID를 설정하세요.")
    tags = list(dict.fromkeys(t.strip().lstrip("#").casefold() for t in tags))
    if not tags or not all(re.fullmatch(r"\w+", t) for t in tags):
        raise SystemExit("해시태그는 공백 없이 입력하세요.")
    seen = set()
    with requests.Session() as session:
        session.headers["Authorization"] = "Bearer " + token
        for tag in tags:
            try:
                batch = list(fetch(session, user, tag, pages))
                save(root, batch)
            except (requests.RequestException, ValueError, KeyError):
                raise SystemExit(f"#{tag} 요청 또는 응답 오류 · 앞서 완료한 태그는 저장됐습니다.") from None
            ids = {str(item["id"]) for _, _, item in batch}
            seen.update(ids)
            print(f"#{tag} {len(ids)}건")
    print(f"이번 수집 중복 제외 {len(seen)}건")


def rows(db):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name='ig_posts'").fetchone():
        return
    for post, payload, collected, tags in db.execute("""
        SELECT id,payload,collected,group_concat(DISTINCT tag)
        FROM ig_posts JOIN ig_matches ON post=id GROUP BY id"""):
        data = json.loads(payload)
        caption = data.get("caption") or ""
        date = datetime.fromisoformat(data["timestamp"]).astimezone(KST).date()
        queries = sorted("#"+tag for tag in tags.split(","))
        yield dict(key="ig:"+post, hash="ig:"+post, source="instagram",
                   queries=queries, query=" ".join(queries), summary=caption,
                   title=caption[:65] or "Instagram 게시물", date=str(date),
                   collected=collected[:16].replace("T"," "), link=data.get("permalink") or "",
                   likes=data.get("like_count"), comments=data.get("comments_count"))
