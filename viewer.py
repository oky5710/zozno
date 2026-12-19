from filters import excluded_context
from events import events
from keywords import extract
from songs import catalog, mentions
"""Build a self-contained, offline snapshot of collected search results."""
from dedup import clean, normalize, fingerprint
import json
import sqlite3
from tempfile import NamedTemporaryFile
import webbrowser
from contextlib import closing
from pathlib import Path
from storage import active_rows


def sidebar(page):
    marker = f'data-page="{page}"'
    template = asset("sidebar.html").replace("/*THEME*/", asset("theme.css"))
    return template.replace(marker, marker + ' aria-current="page"', 1)


def dashboard_data(root, published, other_junho, matched, cfg):
    uri = (root / "mentions.db").resolve().as_uri() + "?mode=ro"
    rows = []
    with closing(sqlite3.connect(uri, uri=True)) as db:
        for raw_id, source, query, collected, payload in active_rows(db, newest_first=True):
            item = json.loads(payload)
            title = clean(item.get("title"))
            summary = clean(item.get("description"))
            if excluded_context(title + " " + summary, cfg) or other_junho(title + " " + summary):
                continue
            key = normalize(item.get("link") or "") or f"missing:{raw_id}"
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


def render(root, published, other_junho, matched, cfg, data=None):
    data = data or dashboard_data(root, published, other_junho, matched, cfg)
    template = Path(__file__).with_name("viewer.html").read_text(encoding="utf-8")
    def dump(value):
        return json.dumps(value, ensure_ascii=False).replace("<", r"\u003c")
    template = template.replace("/*IG_DEFAULTS*/", dump(data["igDefaults"]))
    template = template.replace("/*WORDCLOUD*/", asset("wordcloud.js")).replace("<!--SIDEBAR-->", sidebar("results"))
    return template.replace("/*MUSIC*/", dump(data["music"])).replace("/*EVENTS*/", dump(data["events"])).replace("/*ROWS*/", dump(data["rows"]))


def asset(name):
    return Path(__file__).with_name(name).read_text(encoding="utf-8")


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
    target = root / "results.html"
    data = dashboard_data(root, published, other_junho, matched, cfg)
    dashboard = render(root, published, other_junho, matched, cfg, data)
    lyrics = asset("lyrics.html").replace("<!--SIDEBAR-->", sidebar("lyrics"))
    lyrics = lyrics.replace("/*WORDCLOUD*/", asset("wordcloud.js"))
    lyrics = lyrics.replace("/*LYRICS*/", asset("lyrics-stats.json").replace("<", r"\u003c"))
    publish(root / "lyrics.html", lyrics)
    # Next.js(TSX) 화면이 읽는 데이터
    publish(root / "dashboard.json", json.dumps(data, ensure_ascii=False))
    publish(root / "lyrics.json", asset("lyrics-stats.json"))
    publish(target, dashboard)
    return target


def show(root, published, other_junho, matched, cfg):
    if not (root / "mentions.db").is_file():
        raise SystemExit("수집 DB가 없습니다. 먼저 collect를 실행하세요.")
    target = build(root, published, other_junho, matched, cfg).resolve()
    print(target)
    webbrowser.open(target.as_uri())
