"""Collect hashtag samples. Never persist tokens or pagination URLs."""
from datetime import datetime, timezone, timedelta
import getpass
import sys
import json
import os
import re

import requests

from storage import database

KST = timezone(timedelta(hours=9))
FIELDS = "id,caption,media_type,permalink,timestamp,like_count,comments_count"


class Bearer(requests.auth.AuthBase):
    """Explicit auth prevents Requests from replacing the header via .netrc."""
    def __init__(self, token):
        self.token = token

    def __call__(self, request):
        request.headers["Authorization"] = "Bearer " + self.token
        return request


def read_token(prompt=False):
    stored = os.getenv("INSTAGRAM_ACCESS_TOKEN", "")
    value = stored
    if prompt:
        if not sys.stdin.isatty():
            raise SystemExit("토큰 입력은 대화형 터미널에서만 가능합니다.")
        value = getpass.getpass("Explorer 토큰 붙여넣기 (화면에 표시되지 않음) > ")
        print("기존 설정과 동일" if value == stored else "기존 설정과 다름 · 이번 실행에만 사용")
    token = value.strip().removeprefix("Bearer ").strip()
    if not token or not token.isascii() or not token.isprintable() or any(
        c in token for c in " &?#'\""
    ) or token.startswith(("access_token=", "http:", "https:")):
        raise SystemExit("INSTAGRAM_ACCESS_TOKEN 형식 오류 · URL이나 설명 없이 토큰만 입력하세요.")
    return token


def api_error(tag, path, response, error):
    code = error.get("code", response.status_code)
    sub = error.get("error_subcode")
    message = str(error.get("message", "")).lower()
    reason = "요청 및 권한 확인"
    if code == 190:
        reason = "토큰 또는 세션 거부"
        if "cannot parse" in message:
            reason = "토큰 해석 실패 · 복사 범위와 저장값 확인"
        elif sub == 463 or "expired" in message:
            reason = "토큰 만료 · 새 사용자 토큰 필요"
        elif sub == 460:
            reason = "비밀번호 변경으로 세션 무효화"
        elif sub == 459:
            reason = "Facebook 계정 보안 확인 필요"
        elif sub == 467 or "invalidated" in message:
            reason = "세션 무효화 · 재인증 필요"
    detail = f" / 하위 코드 {sub}" if isinstance(sub, int) else ""
    return SystemExit(f"#{tag} {path.split('/')[-1]} HTTP {response.status_code} · "
                      f"Meta 오류 {code if isinstance(code, int) else '?'}{detail} · {reason}")


def fetch(session, user, tag, pages):
    def get(path, **params):
        response = session.get("https://graph.facebook.com/v27.0/" + path,
                               params=dict(user_id=user, **params), timeout=30,
                               allow_redirects=False)
        payload = response.json()
        if not response.ok or "error" in payload:
            raise api_error(tag, path, response, payload.get("error") or {})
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


def collect(root, tags, pages, prompt=False):
    token = read_token(prompt)
    user = os.getenv("INSTAGRAM_USER_ID")
    if not user or not user.isascii() or not user.isdigit():
        raise SystemExit(".env의 INSTAGRAM_USER_ID에 숫자 ID를 설정하세요.")
    tags = list(dict.fromkeys(t.strip().lstrip("#").casefold() for t in tags))
    if not tags or not all(re.fullmatch(r"\w+", t) for t in tags):
        raise SystemExit("해시태그는 공백 없이 입력하세요.")
    seen = set()
    with requests.Session() as session:
        session.auth = Bearer(token)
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
