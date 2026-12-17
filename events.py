"""Official live calendar snapshot, independent of Naver collection records."""
import csv
from pathlib import Path

SOURCE = Path(__file__).with_name("docs") / "events.csv"


def events():
    with SOURCE.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream)
        next(reader)
        for when, title, venue, category, marker, url in reader:
            yield (when, title, venue, category, int(marker), url)


def sync_events(db):
    db.execute("""CREATE TABLE IF NOT EXISTS live_events(
        event_date TEXT NOT NULL, title TEXT NOT NULL, venue TEXT,
        category TEXT, show_marker INTEGER, source_url TEXT,
        PRIMARY KEY(event_date,title,venue))""")
    db.executemany("INSERT OR REPLACE INTO live_events VALUES(?,?,?,?,?,?)", events())
