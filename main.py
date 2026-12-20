from filters import excluded_context
import argparse, csv, html, json, os, re, tomllib
from storage import database, collection, active_rows
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from dedup import normalize, fingerprint, clean

import requests
from dotenv import load_dotenv
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

load_dotenv()
cfg = tomllib.loads(Path("search.toml").read_text())
KST = timezone(timedelta(hours=9))


def compact(s):
    return "".join(s.casefold().split())


def other_junho(text):
    s = compact(text)
    if any(compact(a) in s for a in cfg["aliases"]) or "좋아서하는밴드" in s:
        return False
    return ("2pm" in s or "투피엠" in s) and "준호" in s


def matched(text):
    if excluded_context(text, cfg):
        return False
    if other_junho(text):
        return False
    s = compact(text)
    if any(compact(a) in s for a in cfg["aliases"]):
        return True
    return (compact(cfg["name"]) in s
            and any(compact(c) in s for c in cfg["contexts"])
            and not any(compact(e) in s for e in cfg["exclude"]))


def published(item):
    try:
        if item.get("postdate"):
            return datetime.strptime(item["postdate"], "%Y%m%d").date().isoformat()
        if item.get("pubDate"):
            return parsedate_to_datetime(item["pubDate"]).astimezone(KST).date().isoformat()
    except (ValueError, TypeError, OverflowError):
        pass
    return None


def auth_headers():
    headers = {"X-NCP-APIGW-API-KEY-ID": os.getenv("NAVER_CLIENT_ID"),
               "X-NCP-APIGW-API-KEY": os.getenv("NAVER_CLIENT_SECRET")}
    if not all(headers.values()):
        raise SystemExit(".env에 네이버 검색 API 인증키 두 개를 입력하세요.")
    return headers


def search_request(session, headers, source, query, start=1, display=100):
    return session.get(
        f"https://naverapihub.apigw.ntruss.com/search/v1/{source}",
        headers=headers,
        params={"query": query, "start": start, "display": display, "format": "json"},
        timeout=20, allow_redirects=False)


def check_api():
    headers = auth_headers()
    ok = True
    with requests.Session() as session:
        for source in ("blog", "news", "webkr"):
            try:
                response = search_request(session, headers, source, "zozno", display=1)
            except requests.RequestException:
                print(source, "연결 실패")
                ok = False
                continue
            try:
                body = response.json()
            except ValueError:
                body = {}
            if not isinstance(body, dict):
                body = {}
            if response.status_code == 200 and isinstance(body.get("items"), list):
                print(source, "HTTP 200 정상")
                continue
            ok = False
            error = body.get("error")
            code = str(body.get("errorCode", error.get("errorCode") if isinstance(error, dict) else ""))
            if not re.fullmatch(r"[A-Z]{0,3}[0-9]{1,5}", code):
                code = "미확인"
            print(source, f"HTTP {response.status_code} 오류 코드 {code}")
    return ok


def collect(pages):
    headers = auth_headers()
    queries = [cfg["name"]+" "+c for c in cfg["contexts"]]
    queries += cfg["aliases"] + cfg["extra_queries"]
    with requests.Session() as session:
        session.mount("https://", HTTPAdapter(max_retries=Retry(
            total=3, backoff_factor=1, status_forcelist=[429,500,502,503,504])))
        for source in ("blog","news","webkr"):
            for query in dict.fromkeys(queries):
                for start in range(1, pages*100, 100):
                    response = search_request(session, headers, source, query, start)
                    response.raise_for_status()
                    items = response.json()["items"]
                    for item in items:
                        yield source, query, item
                    if len(items) < 100:
                        break


def demo():
    for i,title in enumerate(["가수 조준호 봄 공연 후기","ZOZNO 어쿠스틱 공연",
                              "좋아서 하는 밴드 조준호 새 앨범","조준호 유도 선수와 가수 인터뷰",
                              "ZoZno 기타 연주"]):
        yield "blog","demo",dict(title=title,link=f"https://example.org/{i}",
                                 postdate=f"20260{i+1}01")
    yield "webkr","demo",dict(title="ZOZNO 기타 연주",link="https://example.org/6")
    yield "webkr","demo",dict(title="ZOZNO 단독 콘서트",link="https://example.org/7")


def csv_text(value):
    text = " ".join(html.unescape(re.sub("<[^>]+>", "", value)).split())
    return "'" + text if text.startswith(("=", "+", "-", "@")) else text


def save_raw(root, rows, pages=None):
    root.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(KST)
    path = root / f"raw-{stamp:%Y%m%d-%H%M%S-%f}.csv"
    counts = dict.fromkeys(("blog", "news", "webkr"), 0)
    policy = json.dumps(cfg, ensure_ascii=False)
    with collection(root, policy, pages, lambda: datetime.now(KST).isoformat()) as insert:
        with path.open("x", encoding="utf-8-sig", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["source","query","collected","policy","item",
                             "title","description","link","published"])
            for source, query, item in rows:
                collected = datetime.now(KST).isoformat()
                row = (source, query, collected, policy, json.dumps(item, ensure_ascii=False))
                insert(*row)
                writer.writerow([source, csv_text(query), *row[2:],
                                 csv_text(item.get("title", "")),
                                 csv_text(item.get("description", "")),
                                 csv_text(item.get("link", "")), published(item)])
                counts[source] += 1
    print(f"수집 완료 (중복 포함) 블로그 {counts['blog']}건, 뉴스 {counts['news']}건, "
          f"웹 문서 {counts['webkr']}건, 총 {sum(counts.values())}건")
    print(path, root / "mentions.db")
    return path


def prepare(root):
    if not (root / "mentions.db").exists():
        raise SystemExit("저장된 데이터가 없습니다. 먼저 collect를 실행하세요.")
    with database(root) as db, db:
        db.execute("DELETE FROM documents")
        excluded_urls = {normalize(url) for url in cfg.get("exclude_urls", [])}
        for raw_id, source, _, _, payload in active_rows(db, newest_first=True):
            item = json.loads(payload)
            title, summary = clean(item.get("title")), clean(item.get("description"))
            body = f"{title} {summary}".strip()
            key = normalize(item.get("link") or "")
            if key and key not in excluded_urls and matched(body):
                db.execute("INSERT OR IGNORE INTO documents VALUES(?,?,?,?,?,?)",
                           (key,source,published(item),body,fingerprint(title, summary),raw_id))
        return db.execute("SELECT published,body FROM documents").fetchall()


def report(root, docs):
    from keywords import ranking, korean_font
    import pandas as pd
    from wordcloud import WordCloud
    import matplotlib.pyplot as plt
    from matplotlib.font_manager import FontProperties
    font = korean_font()
    ranked = ranking([body for _, body in docs], cfg)
    top = {word: count for word, count, _ in ranked}
    pd.DataFrame(ranked, columns=["keyword", "count", "documents"]).to_csv(
        root/"keywords.csv", index=False, encoding="utf-8-sig")
    from songs import catalog, mentions
    from collections import Counter
    tracks = catalog(root)
    hits = Counter(name for _, body in docs for name in mentions(body))
    with (root / "songs.csv").open("w", newline="", encoding="utf-8-sig") as out:
        writer = csv.writer(out)
        writer.writerow(["song", "documents", "youtube_video_id", "views", "checked_at"])
        for name, video in tracks["tracks"].items():
            writer.writerow([name, hits[name], video, tracks["views"].get(video), tracks["checked"]])
    cloud = root/"cloud.png"
    if top:
        WordCloud(font_path=font,width=1200,height=650,background_color="white",
                  random_state=42,collocations=False).generate_from_frequencies(top).to_file(str(cloud))
    else:
        cloud.unlink(missing_ok=True)
    dates = pd.to_datetime([d for d,_ in docs if d])
    monthly = pd.Series(1,index=dates,dtype=int).resample("MS").sum()
    monthly.to_csv(root/"monthly.csv",index_label="month",header=["count"],date_format="%Y-%m")
    fig,ax = plt.subplots(figsize=(10,4),layout="constrained")
    ax.bar(range(len(monthly)),monthly,color="#157970")
    step = max(1,len(monthly)//10)
    ax.set_xticks(range(0,len(monthly),step),monthly.index.strftime("%Y-%m")[::step],rotation=35)
    ax.set_title(f"월별 수집 문서 수 · 게시일 기준 (날짜 미상 {len(docs)-len(dates)}건 제외)",
                 fontproperties=FontProperties(fname=font,size=15))
    fig.savefig(root/"monthly.png",dpi=150)
    plt.close(fig)
    print(root, "분석 문서",len(docs),"키워드",len(top))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode",choices=["snapshot","instagram","youtube-search","youtube-views","view","check-api","init-db","demo","collect","analyze"])
    parser.add_argument("--pages",type=int,choices=range(1,11),default=1)
    parser.add_argument("--tags", nargs="+", help="Instagram 수집 태그 (공백으로 구분)")
    parser.add_argument("--prompt-token", action="store_true", help="Instagram 토큰을 숨김 입력해 이번 실행에만 사용")
    args = parser.parse_args()
    root = Path("data/demo" if args.mode=="demo" else "data/naver")
    if args.mode == "instagram":
        import instagram
        instagram.collect(root, args.tags or cfg["instagram"]["tags"], args.pages, prompt=args.prompt_token)
    elif args.mode in ("youtube-views", "youtube-search"):
        from songs import update_views
        update_views(root, search=args.mode=="youtube-search", pages=args.pages)
    elif args.mode == "view":
        from viewer import show
        show(root, published, other_junho, matched, cfg)
    elif args.mode == "check-api":
        raise SystemExit(0 if check_api() else 1)
    elif args.mode == "init-db":
        from events import sync_events
        with database(root) as db:
            with db:
                sync_events(db)
            print(root / "mentions.db", db.execute("PRAGMA integrity_check").fetchone()[0])
    elif args.mode == "collect":
        try:
            save_raw(root, collect(args.pages), args.pages)
        except requests.RequestException as exc:
            status = exc.response.status_code if exc.response is not None else type(exc).__name__
            raise SystemExit(f"네이버 수집 실패 ({status}). 이번 DB 저장은 취소됐습니다. CSV는 일부만 저장됐을 수 있습니다.") from None
    elif args.mode in ("demo", "analyze"):
        if args.mode == "demo":
            save_raw(root, demo())
        report(root, prepare(root))

    if args.mode == "snapshot" or (
        args.mode not in ("demo", "view") and not os.getenv("ZOZNO_DEFER_SNAPSHOT")
    ):
        from viewer import build
        if not (root / "mentions.db").is_file():
            raise SystemExit("먼저 main.py init-db 또는 collect를 실행하세요.")
        try:
            build(root, published, other_junho, matched, cfg)
        except Exception:
            if args.mode != "init-db":
                raise
            import traceback
            traceback.print_exc()
            print("초기 분석 실패 · 기존 화면 유지, snapshot으로 재시도하세요.")
