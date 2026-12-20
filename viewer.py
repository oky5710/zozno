"""Publish JSON snapshots for the Next.js dashboard."""
from filters import excluded_context
from events import events
from keywords import extract
from songs import catalog, mentions
from dedup import clean, normalize, fingerprint
import json
import sqlite3
from tempfile import NamedTemporaryFile
import webbrowser
from contextlib import closing
from pathlib import Path
from storage import active_rows


def dashboard_data(root, published, other_junho, matched, cfg):
    uri = (root / "mentions.db").resolve().as_uri() + "?mode=ro"
    rows = []
    excluded_urls = {normalize(url) for url in cfg.get("exclude_urls", [])}
    with closing(sqlite3.connect(uri, uri=True)) as db:
        for raw_id, source, query, collected, payload in active_rows(db, newest_first=True):
            item = json.loads(payload)
            title = clean(item.get("title"))
            summary = clean(item.get("description"))
            if excluded_context(title + " " + summary, cfg) or other_junho(title + " " + summary):
                continue
            key = normalize(item.get("link") or "") or f"missing:{raw_id}"
            if key in excluded_urls:
                continue
            rows.append(dict(key=key, hash=fingerprint(title, summary),
                             source=source, query=query, collected=collected[:16].replace("T", " "),
                             title=title, summary=summary,
                             link=item.get("link") or "", date=published(item) or ""))
        import instagram
        rows.extend(instagram.rows(db))
    rows.sort(key=lambda row: row["collected"], reverse=True)
    eligible = {}
    for index, row in enumerate(rows):
        body = (row["title"] + " " + row["summary"]).strip()
        if row["source"] == "instagram":
            eligible[index] = row["summary"]
        elif row["link"] and matched(body):
            eligible[index] = body
    terms = extract(eligible.values(), cfg)
    for index, body in eligible.items():
        rows[index]["terms"] = terms[body]
        rows[index]["songs"] = mentions(body)
    return dict(rows=rows, events=list(events()), music=catalog(root),
                igDefaults=cfg.get("instagram", {"join": "OR", "rules": []}))


def render(root, published, other_junho, matched, cfg):
    data = dashboard_data(root, published, other_junho, matched, cfg)
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def publish(target, content):
    # Same filesystem so concurrent readers see only complete files.
    with NamedTemporaryFile(dir=target.parent, delete=False) as temp:
        path = Path(temp.name)
    try:
        path.write_text(content, encoding="utf-8")
        path.replace(target)
    finally:
        path.unlink(missing_ok=True)


def build(root, published, other_junho, matched, cfg):
    target = root / "dashboard.json"
    dashboard = render(root, published, other_junho, matched, cfg)
    lyrics = Path(__file__).with_name("lyrics-stats.json").read_text(encoding="utf-8")
    json.loads(lyrics)  # Validate before replacing a working snapshot.
    publish(root / "lyrics.json", lyrics)
    publish(target, dashboard)
    return target


def show(root, published, other_junho, matched, cfg):
    if not (root / "mentions.db").is_file():
        raise SystemExit("수집 DB가 없습니다. 먼저 collect를 실행하세요.")
    build(root, published, other_junho, matched, cfg)
    print("로컬 화면을 열려면 frontend에서 npm run dev를 실행하세요.")
    webbrowser.open("http://127.0.0.1:3000/")
