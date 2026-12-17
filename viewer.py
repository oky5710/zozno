from events import events
"""Build a self-contained, offline snapshot of collected search results."""
from dedup import clean, normalize, fingerprint
import json
import sqlite3
import webbrowser
from contextlib import closing
from pathlib import Path
from storage import active_rows


def render(root, published, other_junho):
    uri = (root / "mentions.db").resolve().as_uri() + "?mode=ro"
    rows = []
    with closing(sqlite3.connect(uri, uri=True)) as db:
        for raw_id, source, query, collected, payload in active_rows(db, newest_first=True):
            item = json.loads(payload)
            title = clean(item.get("title"))
            summary = clean(item.get("description"))
            key = normalize(item.get("link") or "") or f"missing:{raw_id}"
            rows.append(dict(key=key, hash=fingerprint(title, summary),
                             other=other_junho(title + " " + summary), source=source, query=query, collected=collected[:16].replace("T", " "),
                             title=title, summary=summary,
                             link=item.get("link") or "", date=published(item) or ""))
    template = Path(__file__).with_name("viewer.html").read_text(encoding="utf-8")
    data = json.dumps(rows, ensure_ascii=False).replace("<", r"\u003c")
    schedule = json.dumps(list(events()), ensure_ascii=False).replace("<", r"\u003c")
    return template.replace("/*EVENTS*/", schedule).replace("/*ROWS*/", data)


def build(root, published, other_junho):
    target = root / "results.html"
    target.write_text(render(root, published, other_junho), encoding="utf-8")
    return target


def show(root, published, other_junho):
    if not (root / "mentions.db").is_file():
        raise SystemExit("수집 DB가 없습니다. 먼저 collect를 실행하세요.")
    target = build(root, published, other_junho).resolve()
    print(target)
    webbrowser.open(target.as_uri())
