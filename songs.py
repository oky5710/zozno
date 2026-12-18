"""One reference video per song, from https://zozno.kr/music (전곡 듣기)."""
from datetime import datetime, timezone, timedelta
from pathlib import Path
from tempfile import NamedTemporaryFile
from storage import database
import json
import os
import re
import requests

TRACKS = json.loads(Path(__file__).with_name("songs.json").read_text())
ALIASES = {"스탠드업":["Stand-Up","Stand Up"], "오로라 체이서":["Aurora Chaser"],
           "소파 여행자":["Sofa Traveler"], "Oasis (feat. ZOZNO)":["Oasis","오아시스"]}
SUFFIX = r"(?=(?:으로|에서|라는|라고|부터|까지|처럼|이란|이다|입니다|은|는|이|가|을|를|과|와|도|만|의|에|로|란)?(?:[^가-힣a-zA-Z0-9]|$))"


def pattern(title):
    variants = [title, *ALIASES.get(title, [])]
    names = [r"\s*".join(map(re.escape, name.split())) for name in variants]
    return re.compile(r"(?<![가-힣a-zA-Z0-9])(?:" + "|".join(names) + ")" + SUFFIX, re.I)


PATTERNS = {title: pattern(title) for title in TRACKS}


def mentions(body):
    body = re.sub(r"소파\s*여행자를\s*위한\s*가이드\s*북", "", body)
    return [name for name, regex in PATTERNS.items() if regex.search(body)]


def catalog(root):
    path = root / "video-views.json"
    stats = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    history = stats.get("history", [])
    if stats.get("checked") and "history" not in stats:
        history = [stats]
    return {"tracks": TRACKS, "views": stats.get("views", {}),
            "checked": stats.get("checked"), "history": history}


def update_views(root):
    key = os.getenv("YOUTUBE_API_KEY")
    if not key:
        raise SystemExit(".env에 YouTube Data API v3용 YOUTUBE_API_KEY를 설정하세요.")
    try:
        response = requests.get("https://www.googleapis.com/youtube/v3/videos",
            params={"part":"statistics", "id":",".join(TRACKS.values()), "key":key},
            allow_redirects=False, timeout=20)
        response.raise_for_status()
        views = {item["id"]: int(item["statistics"]["viewCount"])
                 for item in response.json()["items"] if "viewCount" in item.get("statistics", {})}
    except (requests.RequestException, ValueError, KeyError, TypeError):
        raise SystemExit("조회 실패. YouTube Data API v3 활성화, 키 제한과 할당량을 확인하세요.") from None
    if not views:
        raise SystemExit("조회수 응답이 없어 기존 기록을 유지합니다.")
    stamp = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M:%S KST")
    # Initialize the dashboard DB even when YouTube is the first source.
    with database(root) as db, db:
        db.execute("BEGIN IMMEDIATE")
        history = catalog(root)["history"]
        snapshot = dict(checked=stamp, views=views)
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=root, delete=False) as tmp:
            json.dump({**snapshot, "history": [*history, snapshot]}, tmp)
        Path(tmp.name).replace(root / "video-views.json")
    print(f"{stamp} · 연결 영상 {len(views)}/{len(TRACKS)}개 · 합계 {sum(views.values()):,}회")
    for title, video in sorted(TRACKS.items(), key=lambda pair: views.get(pair[1], -1), reverse=True):
        count = views.get(video)
        previous = next((point for point in reversed(history) if video in point["views"]), None)
        label = "미조회" if count is None else f"{count:,}회"
        if count is not None and previous:
            delta = count - previous["views"][video]
            label += f" ({previous['checked']} 대비 {delta:+,}회)"
        print(f"{title}  {label}")
