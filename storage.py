import sqlite3
from contextlib import closing, contextmanager

SCHEMA = """
CREATE TABLE collection_runs(
    id INTEGER PRIMARY KEY, started_at TEXT, finished_at TEXT,
    status TEXT NOT NULL CHECK(status IN ('running','success','failed','legacy')),
    policy TEXT, pages INTEGER, row_count INTEGER NOT NULL DEFAULT 0, error TEXT
);
CREATE TABLE search_queries(
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, query TEXT NOT NULL,
    policy TEXT NOT NULL, UNIQUE(source, query, policy)
);
CREATE TABLE raw_documents(
    id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES collection_runs,
    query_id INTEGER NOT NULL REFERENCES search_queries,
    collected_at TEXT NOT NULL, item TEXT NOT NULL
);
CREATE INDEX raw_run ON raw_documents(run_id);
CREATE INDEX raw_query ON raw_documents(query_id);
CREATE VIEW raw AS
    SELECT r.id, q.source, q.query, r.collected_at AS collected, q.policy, r.item
    FROM raw_documents r JOIN search_queries q ON q.id=r.query_id;
"""
DOCUMENTS = """
CREATE TABLE documents(
    url TEXT PRIMARY KEY, source TEXT, published TEXT, body TEXT, fingerprint TEXT,
    raw_id INTEGER REFERENCES raw_documents
);
"""


@contextmanager
def database(root):
    root.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(root / "mentions.db", timeout=30)) as db:
        db.execute("PRAGMA foreign_keys=ON")
        with db:
            db.execute("BEGIN IMMEDIATE")
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if version == 0:
                migrate(db)
            elif version == 1:
                db.execute("ALTER TABLE documents RENAME TO documents_v1")
                db.execute(DOCUMENTS)
                db.execute("INSERT INTO documents SELECT * FROM documents_v1")
                db.execute("DROP TABLE documents_v1")
                db.execute("PRAGMA user_version=2")
            elif version != 2:
                raise RuntimeError(f"지원하지 않는 DB 버전 {version}")
        yield db


def migrate(db):
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "raw" in tables:
        db.execute("ALTER TABLE raw RENAME TO legacy_raw")
    if "documents" in tables:
        db.execute("ALTER TABLE documents RENAME TO legacy_documents")
    for statement in (SCHEMA + DOCUMENTS).strip().rstrip(";").split(";"):
        db.execute(statement)
    if "raw" in tables:
        db.execute("""INSERT INTO collection_runs(started_at,finished_at,status,row_count)
                      SELECT min(collected),max(collected),'legacy',count(*) FROM legacy_raw""")
        db.execute("""INSERT INTO search_queries(source,query,policy)
                      SELECT DISTINCT source,query,policy FROM legacy_raw""")
        db.execute("""INSERT INTO raw_documents(id,run_id,query_id,collected_at,item)
                      SELECT l.rowid,1,q.id,l.collected,l.item FROM legacy_raw l
                      JOIN search_queries q USING(source,query,policy)""")
        db.execute("DROP TABLE legacy_raw")
    if "documents" in tables:
        db.execute("""INSERT INTO documents(url,source,published,body,fingerprint)
                      SELECT url,source,published,body,fingerprint FROM legacy_documents""")
        db.execute("DROP TABLE legacy_documents")
    db.execute("PRAGMA user_version=2")


@contextmanager
def collection(root, policy, pages, now):
    with database(root) as db:
        with db:
            run = db.execute("""INSERT INTO collection_runs(started_at,status,policy,pages)
                                VALUES (?,'running',?,?)""", (now(), policy, pages)).lastrowid
        queries = {}

        def insert(source, query, collected, policy, item):
            key = source, query, policy
            if key not in queries:
                db.execute("INSERT OR IGNORE INTO search_queries(source,query,policy) VALUES(?,?,?)", key)
                queries[key] = db.execute(
                    "SELECT id FROM search_queries WHERE source=? AND query=? AND policy=?", key
                ).fetchone()[0]
            db.execute("""INSERT INTO raw_documents(run_id,query_id,collected_at,item)
                          VALUES(?,?,?,?)""", (run, queries[key], collected, item))

        try:
            with db:
                yield insert
                db.execute("""UPDATE collection_runs SET status='success',finished_at=?,
                              row_count=(SELECT count(*) FROM raw_documents WHERE run_id=?)
                              WHERE id=?""", (now(), run, run))
        except (Exception, SystemExit, KeyboardInterrupt) as exc:
            with db:
                db.execute("""UPDATE collection_runs SET status='failed',finished_at=?,error=?
                              WHERE id=?""", (now(), type(exc).__name__, run))
            raise


def active_rows(db, *, newest_first=False):
    order = "DESC" if newest_first else "ASC"
    return db.execute(
        f"SELECT id,source,query,collected,item FROM raw WHERE query <> ? ORDER BY id {order}",
        ("조 준호 가수",),
    )
