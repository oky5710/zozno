"use client";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import WordCloud, { type Term } from "./WordCloud";
import { registerFilters, saveFilters, takeFilters, type Filters } from "../lib/filters";
import type { DashboardData, IGSettings, IGRule, Row, View } from "../lib/types";

const LABELS: Record<string, string> = { all: "전체", blog: "블로그", news: "뉴스", webkr: "웹문서", instagram: "인스타그램" };
const WINDOWS: Record<string, [number, string]> = { month: [12, "12개월"], day: [14, "14일"], year: [10, "10년"] };
const UNIT_LABEL: Record<string, string> = { month: "월별", day: "일별", year: "연도별" };
const PAGE_SIZE = 20;
const IG_KEY = "zozno.ig.v1";
const YT_KEY = "zozno.yt.excluded.v1";

const fmt = (n: number) => n.toLocaleString("ko-KR");
const isHttp = (url: string) => /^https?:\/\//i.test(url);
const viewText = (n: number | null | undefined) => (n == null ? "미조회" : fmt(n) + "회");

const compactIG = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
function compileIG({ rules, join }: IGSettings) {
  const includes: ((t: string) => boolean)[] = [];
  const excludes: ((t: string) => boolean)[] = [];
  for (const [kind, op, value] of rules) {
    const words = value.split(/[,，]/).map(compactIG).filter(Boolean);
    if (!words.length) continue;
    (kind === "exclude" ? excludes : includes).push(text =>
      words[op === "AND" ? "every" : "some"](word => text.includes(word)));
  }
  return (row: Row) => {
    const text = compactIG(row.summary + "|" + (row.queries ?? []).join("|"));
    return !excludes.some(test => test(text)) &&
      (!includes.length || includes[join === "AND" ? "every" : "some"](test => test(text)));
  };
}

function periodIndex(date: string, unit: string): number | null {
  if (unit === "year") return Number(date.slice(0, 4));
  if (unit === "day") {
    if (!/^\d{4}-\d{2}-\d{2}/.test(date) || date.includes("쯤")) return null;
    return Date.parse(date.slice(0, 10) + "T00:00:00Z") / 86400000;
  }
  const [year, month] = date.slice(0, 7).split("-").map(Number);
  return year * 12 + month - 1;
}
function periodLabel(index: number, unit: string) {
  if (unit === "year") return index + "년";
  if (unit === "day") return new Date(index * 86400000).toISOString().slice(0, 10).replaceAll("-", ".");
  return Math.floor(index / 12) + "." + String(index % 12 + 1).padStart(2, "0");
}

interface DraftRule { id: number; rule: IGRule }
const rowQueries = (r: Row) => r.queries || [r.query];

export default function Dashboard({ view, data }: { view: View; data: DashboardData }) {
  const { rows, events, music, igDefaults: defaults } = data;
  const isHome = view === "home", isSongs = view === "songs", isMentions = view === "mentions";
  const router = useRouter();

  const [mode, setMode] = useState("unique");
  const [channel, setChannel] = useState("all");
  const [page, setPage] = useState(0);
  const [unit, setUnit] = useState("month");
  const [listPeriod, setListPeriod] = useState<number | null>(null);
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("new");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [basis, setBasis] = useState("date");
  const [metric, setMetric] = useState<"count" | "docs">("count");
  const [winEnd, setWinEnd] = useState<number | null>(null);
  const [schedMonth, setSchedMonth] = useState<number | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const [hover, setHover] = useState<{ naver: number; ig: number; label: string } | null>(null);

  const [active, setActive] = useState<IGSettings>(defaults);
  const [draftJoin, setDraftJoin] = useState(defaults.join);
  const [draftRules, setDraftRules] = useState<DraftRule[]>([]);
  const [igStatus, setIgStatus] = useState("");
  const [igOpen, setIgOpen] = useState(false);
  const [focusId, setFocusId] = useState<number | null>(null);
  const ruleId = useRef(0);

  const [hiddenVideos, setHiddenVideos] = useState<Set<string>>(new Set());
  const [expandedSong, setExpandedSong] = useState<string | null>(null);
  const [ytStatus, setYtStatus] = useState("");

  const countRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<HTMLDetailsElement>(null);
  const scheduleBox = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);

  const editIG = (settings: IGSettings) => {
    setActive(settings);
    setDraftJoin(settings.join);
    setDraftRules(settings.rules.map(rule => ({ id: ++ruleId.current, rule: [...rule] as IGRule })));
  };
  const refresh = () => { setListPeriod(null); setPage(0); setWinEnd(null); setSchedMonth(null); };

  // 최초 1회: 저장된 설정·URL·이전 화면 필터 복원
  useEffect(() => {
    editIG(defaults);
    try {
      const saved = localStorage.getItem(IG_KEY);
      if (saved) {
        try { const parsed = JSON.parse(saved); compileIG(parsed); editIG(parsed); } catch { editIG(defaults); }
      }
    } catch {}
    try {
      const ids = JSON.parse(localStorage.getItem(YT_KEY) || "[]");
      if (Array.isArray(ids)) setHiddenVideos(new Set(ids));
    } catch {}
    const params = new URLSearchParams(location.search);
    const ch = params.get("channel");
    if (isMentions && ch && Object.hasOwn(LABELS, ch)) {
      setChannel(ch);
      setMode("all");
      if (params.has("start")) setStart(params.get("start")!);
      if (params.has("end")) setEnd(params.get("end")!);
      if (params.has("basis")) setBasis(params.get("basis")!);
      const u = params.get("unit");
      if (u && Object.hasOwn(WINDOWS, u)) setUnit(u);
      const p = params.get("period");
      if (p && /^-?\d{1,7}$/.test(p)) setListPeriod(Number(p));
    }
    const filters = isHome ? null : takeFilters(view);
    if (filters) {
      setTerm(filters.term); setQuery(filters.query); setStart(filters.start);
      setEnd(filters.end); setBasis(filters.basis); setChannel(filters.channel);
      if (isMentions && filters.mode === "all") setMode("all");
      setUnit(filters.unit);
      setListPeriod(filters.listPeriod);
      editIG(filters.active);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtersNow = (): Filters => ({ channel, unit, listPeriod, active, term, query, start, end, basis });
  const filtersRef = useRef(filtersNow);
  filtersRef.current = filtersNow;
  useEffect(() => {
    registerFilters(() => filtersRef.current());
    return () => registerFilters(null);
  }, []);

  // 화면 이동 시 일정 툴팁 닫기
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setTipOpen(false); };
    const down = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.("#scheduleHelp")) setTipOpen(false);
    };
    document.addEventListener("keydown", esc);
    document.addEventListener("pointerdown", down);
    return () => { document.removeEventListener("keydown", esc); document.removeEventListener("pointerdown", down); };
  }, []);

  // ---------- 파생 데이터 ----------
  const igTest = useMemo(() => compileIG(active), [active]);
  const igRows = useMemo(() => rows.filter(r => r.source === "instagram"), [rows]);
  const igMatched = useMemo(() => igRows.filter(igTest).length, [igRows, igTest]);

  const invalid = !!(start && end && start > end);
  const hint = invalid ? "종료일을 시작일과 같거나 이후로 설정하세요."
    : (start || end) ? "한국 시간 기준 · 시작일과 종료일 포함" + (basis === "date" ? " · 게시일 미상 제외" : "")
    : isHome ? "게시일 미상 포함" : "전체 기간 · 게시일 미상 포함";

  const matches = useMemo(() => {
    const t = term.trim().toLowerCase();
    return rows.filter(r => {
      if (r.source === "instagram" && !igTest(r)) return false;
      const day = ((r as any)[basis] as string).slice(0, 10);
      if ((start || end) && (!day || (start && day < start) || (end && day > end))) return false;
      return !t || (r.title + " " + r.summary).toLowerCase().includes(t);
    });
  }, [rows, igTest, basis, start, end, term]);

  const filtered = useMemo(() => matches.filter(r => !query || rowQueries(r).includes(query)), [matches, query]);
  const inChannel = (r: Row) => channel === "all" || r.source === channel;

  const queryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of matches.filter(inChannel)) for (const q of rowQueries(r)) counts.set(q, (counts.get(q) || 0) + 1);
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches, channel]);
  const allQueries = useMemo(() => [...new Set(rows.flatMap(rowQueries))], [rows]);

  const channelCounts = (key: string) => key === "all" ? filtered.length : filtered.filter(r => r.source === key).length;

  const baseGroups = useMemo(() => {
    const groups = new Map<string, Row[]>();
    for (const row of filtered.filter(inChannel)) {
      if (!groups.has(row.key)) groups.set(row.key, []);
      groups.get(row.key)!.push(row);
    }
    return groups;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, channel]);

  // 기간 막대 선택 적용
  const { groups, scope } = useMemo(() => {
    const scope0 = filtered.filter(inChannel);
    if (listPeriod === null) return { groups: baseGroups, scope: scope0 };
    const groups = new Map<string, Row[]>();
    for (const [key, group] of baseGroups) {
      const dated = group.find(r => r.date);
      if (!dated || periodIndex(dated.date, unit) !== listPeriod) continue;
      groups.set(key, group.filter(r => r.date && periodIndex(r.date, unit) === listPeriod));
    }
    return { groups, scope: scope0.filter(r => groups.has(r.key) && r.date && periodIndex(r.date, unit) === listPeriod) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseGroups, listPeriod, unit, filtered, channel]);

  // ---------- 추이 차트 ----------
  const chart = useMemo(() => {
    if (!isHome) return null;
    const counts = new Map<number, { naver: number; ig: number }>();
    let missing = 0;
    for (const group of baseGroups.values()) {
      const dated = group.find(r => r.date);
      if (!dated) { missing++; continue; }
      const p = periodIndex(dated.date, unit);
      if (p === null) continue;
      const bucket = counts.get(p) || { naver: 0, ig: 0 };
      bucket[dated.source === "instagram" ? "ig" : "naver"]++;
      counts.set(p, bucket);
    }
    const months = [...counts.keys()].sort((a, b) => a - b);
    const s = basis === "date" ? start : "", e = basis === "date" ? end : "";
    const low = s ? periodIndex(s, unit)! : months[0];
    const high = e ? periodIndex(e, unit)! : months[months.length - 1];
    const max = months.length ? Math.max(...Array.from(counts.values(), v => v.naver + v.ig)) : 0;
    return { counts, missing, months, low, high, max };
  }, [isHome, baseGroups, unit, basis, start, end]);

  const [winSize, winSpan] = WINDOWS[unit];
  let first = 0, last = 0, totalNaver = 0, totalIg = 0;
  if (chart?.months.length) {
    last = Math.min(winEnd ?? chart.high, chart.high);
    first = Math.max(chart.low, last - winSize + 1);
    for (let m = first; m <= last; m++) {
      const c = chart.counts.get(m);
      if (c) { totalNaver += c.naver; totalIg += c.ig; }
    }
  }

  useEffect(() => {
    // 새 구간을 그릴 때 최신(오른쪽) 위치로 스크롤
    const plot = plotRef.current;
    if (plot) plot.scrollLeft = plot.scrollWidth;
  }, [chart, winEnd]);

  const selectPeriod = (month: number | null) => {
    setListPeriod(month);
    setPage(0);
    if (month !== null) setMode("unique");
  };
  const moveWindow = (newLast: number) => {
    if (listPeriod !== null) selectPeriod(null);
    setWinEnd(newLast);
    setSchedMonth(null);
  };

  const openSchedule = (month: number | null) => {
    setSchedMonth(month);
    setCalOpen(true);
    requestAnimationFrame(() => {
      if (scheduleBox.current) scheduleBox.current.scrollTop = 0;
      calendarRef.current?.scrollIntoView({ block: "nearest" });
    });
  };
  const selectedEvents = schedMonth === null ? events : events.filter(([date]) => periodIndex(date, unit) === schedMonth);

  // ---------- 키워드 ----------
  const docs = useMemo(() => {
    const list: Row[] = [];
    for (const group of groups.values()) {
      const doc = group.find(r => r.terms);
      if (doc) list.push(doc);
    }
    return list;
  }, [groups]);

  const top = useMemo<Term[]>(() => {
    if (isSongs || isMentions) return [];
    const terms = new Map<string, Term>();
    for (const doc of docs) {
      for (const [word, n] of Object.entries(doc.terms || {})) {
        if (!terms.has(word)) terms.set(word, { word, count: 0, docs: 0 });
        const t = terms.get(word)!;
        t.count += n;
        t.docs++;
      }
    }
    return [...terms.values()].sort((a, b) =>
      b[metric] - a[metric] || b.docs - a.docs || b.count - a.count || (a.word < b.word ? -1 : 1)).slice(0, 50);
  }, [docs, metric, isSongs, isMentions]);

  // ---------- 곡별 반응 ----------
  const songs = useMemo(() => {
    if (!isSongs) return [];
    const catalog: Record<string, any> = { ...music.videos };
    for (const [name, id] of Object.entries(music.tracks)) {
      catalog[id] ??= { song: name, title: name, official: true, kind: "홈페이지 연결" };
    }
    return Object.keys(music.tracks).map(name => {
      const videos = Object.entries(catalog).filter(([, info]) => info.song === name)
        .map(([id, info]) => ({ id, ...info })).sort((a, b) => (music.views[b.id] ?? -1) - (music.views[a.id] ?? -1));
      const included = videos.filter(v => !hiddenVideos.has(v.id) && music.views[v.id] != null);
      const sum = (list: any[]) => list.length ? list.reduce((n, v) => n + music.views[v.id]!, 0) : null;
      return {
        name, videos, included, total: sum(included), official: sum(included.filter(v => v.official)),
        other: sum(included.filter(v => !v.official)), hits: docs.filter(r => r.songs?.includes(name)),
      };
    }).sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || b.hits.length - a.hits.length);
  }, [isSongs, music, hiddenVideos, docs]);

  const toggleVideo = (id: string) => {
    const next = new Set(hiddenVideos);
    if (next.has(id)) next.delete(id); else next.add(id);
    setHiddenVideos(next);
    try { localStorage.setItem(YT_KEY, JSON.stringify([...next])); setYtStatus("이 브라우저에 저장됨"); }
    catch { setYtStatus("적용됨 · 저장 불가"); }
  };

  // ---------- 언급 목록 ----------
  const list = useMemo(() => {
    if (!isMentions) return null;
    const duplicates = Array.from(groups.values()).flatMap(g => g.slice(1));
    const unique = Array.from(groups.values(), g => g[0]);
    const content = new Map<string, Row[]>();
    for (const row of unique) {
      if (!row.hash) continue;
      if (!content.has(row.hash)) content.set(row.hash, []);
      content.get(row.hash)!.push(row);
    }
    const candidates = Array.from(content.values()).filter(g => g.length > 1).flat();
    const modes: Record<string, [string, Row[]]> = {
      unique: ["고유 문서", unique], all: ["전체 수집", scope],
      duplicates: ["URL 중복", duplicates], candidates: ["내용 중복 후보", candidates],
    };
    const results = [...modes[mode][1]];
    if (sort === "date") results.sort((a, b) => b.date.localeCompare(a.date));
    return { content, modes, results };
  }, [isMentions, groups, scope, mode, sort]);

  // ---------- 인스타그램 조건 ----------
  const dirty = () => setIgStatus("조건 적용을 눌러 반영하세요.");
  const applyIG = (): IGSettings => {
    const next = { join: draftJoin, rules: draftRules.map(d => d.rule) };
    setActive(next);
    setIgStatus("적용됨");
    setQuery("");
    refresh();
    return next;
  };
  const persistIG = (value: string) => {
    try { localStorage.setItem(IG_KEY, value); setIgStatus("이 브라우저에 저장됨"); }
    catch { setIgStatus("적용됨 · 저장 불가"); }
  };
  const updateRule = (id: number, index: number, value: string) => {
    setDraftRules(rules => rules.map(d => d.id === id ? { ...d, rule: d.rule.map((v, i) => i === index ? value : v) as IGRule } : d));
    dirty();
  };

  const openChannel = (key: string) => {
    const f = { ...filtersNow(), channel: key, mode: "all" };
    saveFilters("mentions", f);
    const params = new URLSearchParams({
      channel: key, unit, start: f.start, end: f.end, basis: f.basis, period: String(listPeriod ?? ""),
    });
    router.push("/mentions?" + params);
  };

  const resetAll = () => {
    setUnit("month"); setStart(""); setEnd(""); setBasis("date"); setMode("unique");
    setChannel("all"); setTerm(""); setQuery(""); setSort("new"); refresh();
  };
  const flip = (delta: number) => {
    setPage(p => p + delta);
    requestAnimationFrame(() => countRef.current?.scrollIntoView());
  };

  const title = isSongs ? "곡별 반응" : "언급량 분석";
  const hintEl = <small id="hint" role="status" className={invalid ? "error" : undefined}>{hint}</small>;
  const pages = list ? Math.ceil(list.results.length / PAGE_SIZE) : 0;

  return (
    <div className="dash">
      <main className={isHome ? "home" : undefined}>
        {!isHome && <h1>{title}</h1>}
        <section id="period" aria-label="기간 필터">
          <select id="basis" aria-label="날짜 기준" value={basis} onChange={e => { setBasis(e.target.value); refresh(); }}>
            <option value="date">게시일 기준</option><option value="collected">수집일 기준</option>
          </select>
          <label>시작일 <input type="date" id="start" value={start} onChange={e => { setStart(e.target.value); refresh(); }} /></label>
          <label>종료일 <input type="date" id="end" value={end} onChange={e => { setEnd(e.target.value); refresh(); }} /></label>
          <div className="dateActions">
            <button id="clearDates" onClick={() => { setStart(""); setEnd(""); refresh(); }}>전체 기간</button>
            {isHome && hintEl}
          </div>
        </section>
        {!isHome && hintEl}
        {!isHome && <div id="channelNote"><small>채널별 수집 건수 · URL 중복 포함</small></div>}
        <nav aria-label="채널">
          {Object.entries(LABELS).map(([key, label]) => (
            <button key={key} aria-pressed={channel === key} title={isHome ? label + " 언급량 분석 보기" : undefined}
              onClick={() => {
                if (isHome) openChannel(key);
                else { setChannel(key); setIgOpen(key === "instagram"); refresh(); }
              }}>
              {label}<strong>{fmt(channelCounts(key))}</strong>
            </button>
          ))}
        </nav>

        {!isHome && (
          <details id="igPanel" open={igOpen} onToggle={e => setIgOpen(e.currentTarget.open)}>
            <summary>인스타그램 조건 편집　<span id="igCount">조건 일치 {igMatched} / 수집 {igRows.length}건</span></summary>
            <p>캡션과 수집 태그에서 찾습니다. 단어는 쉼표로 구분하며 띄어쓰기와 대소문자는 무시합니다.</p>
            <section>포함 조건끼리{" "}
              <select id="join" aria-label="포함 조건 연결" value={draftJoin} onChange={e => { setDraftJoin(e.target.value); dirty(); }}>
                <option value="OR">OR · 하나 이상</option><option value="AND">AND · 모두</option>
              </select>
              <small>제외 조건은 한 줄이라도 맞으면 제외합니다.</small>
            </section>
            <div id="rules">
              {draftRules.map(({ id, rule }) => (
                <section key={id}>
                  <select aria-label="포함 또는 제외" value={rule[0]} onChange={e => updateRule(id, 0, e.target.value)}>
                    <option value="include">포함</option><option value="exclude">제외</option>
                  </select>
                  <select aria-label="단어 연결" value={rule[1]} onChange={e => updateRule(id, 1, e.target.value)}>
                    <option value="OR">OR · 하나 이상</option><option value="AND">AND · 모두</option>
                  </select>
                  <input placeholder="예: 공연, 라이브" aria-label="조건 단어" value={rule[2]} autoFocus={id === focusId}
                    onChange={e => updateRule(id, 2, e.target.value)} />
                  <button onClick={() => { setDraftRules(rs => rs.filter(d => d.id !== id)); dirty(); }}>삭제</button>
                </section>
              ))}
            </div>
            <section>
              <button id="plus" onClick={() => {
                const id = ++ruleId.current;
                setFocusId(id);
                setDraftRules(rs => [...rs, { id, rule: ["include", "OR", ""] }]);
                dirty();
              }}>＋ 조건 추가</button>
              <button id="apply" onClick={applyIG}>조건 적용</button>
              <button id="save" onClick={() => persistIG(JSON.stringify(applyIG()))}>적용 후 기본값 저장</button>
              <button id="restore" onClick={() => {
                editIG(defaults);
                setActive(defaults); setIgStatus("적용됨"); setQuery(""); refresh();
                persistIG(JSON.stringify(defaults));
              }}>프로젝트 기본값 복원</button>
              <small id="status" role="status">{igStatus}</small>
            </section>
            <small>인기·최신 게시물 표본 · 게시물 ID별 1건 · 새 태그 수집은 main.py instagram --tags 사용</small>
          </details>
        )}

        {!isHome && (
          <section id="searchControls">
            <input type="search" id="term" placeholder="제목과 요약에서 검색" aria-label="제목과 요약 검색"
              value={term} onChange={e => { setTerm(e.target.value); refresh(); }} />
            <select id="query" aria-label="수집 검색어" value={query} onChange={e => { setQuery(e.target.value); refresh(); }}>
              <option value="">모든 검색어</option>
              {allQueries.map(q => <option key={q} value={q}>{q} ({fmt(queryCounts.get(q) || 0)})</option>)}
            </select>
            {isMentions && (
              <select id="sort" aria-label="정렬" value={sort} onChange={e => { setSort(e.target.value); setPage(0); }}>
                <option value="new">최근 수집순</option><option value="date">최근 게시순</option>
              </select>
            )}
            <button id="reset" onClick={resetAll}>초기화</button>
          </section>
        )}

        {isHome && chart && (
          <figure id="trend">
            <figcaption>
              <div><h2 id="chartTitle">{UNIT_LABEL[unit]} 언급량</h2></div>
              <section className="chartActions">
                <section>
                  <button id="older" aria-label={"이전 " + winSpan} disabled={!chart.months.length || first <= chart.low}
                    onClick={() => moveWindow(first - 1)}>‹</button>
                  <span id="range">{chart.months.length ? periodLabel(first, unit) + " – " + periodLabel(last, unit) : "표시할 게시일 없음"}</span>
                  <button id="newer" aria-label={"다음 " + winSpan} disabled={!chart.months.length || last >= chart.high}
                    onClick={() => moveWindow(Math.min(chart.high, last + winSize))}>›</button>
                </section>
                <section id="units" aria-label="집계 단위">
                  {Object.keys(UNIT_LABEL).map(u => (
                    <button key={u} aria-pressed={unit === u} onClick={() => { setUnit(u); refresh(); }}>{UNIT_LABEL[u]}</button>
                  ))}
                </section>
              </section>
            </figcaption>
            <div className="chartInfo">
              <div id="legend">
                <div><i className="naverFill"></i>네이버 <b id="nCount">{fmt(hover ? hover.naver : totalNaver)}</b>건</div>
                <div><i className="igFill"></i>인스타그램 <b id="iCount">{fmt(hover ? hover.ig : totalIg)}</b>건</div>
                <small id="chartScope">
                  {(hover ? hover.label : "표시 구간") + " · 합계 " + fmt(hover ? hover.naver + hover.ig : totalNaver + totalIg) + "건"}
                </small>
              </div>
              <small id="chartNote">
                게시일 기준 · 필터 전체 고유 문서 {fmt(baseGroups.size - chart.missing)}건 · 게시일 미상 {fmt(chart.missing)}건 제외
              </small>
            </div>
            <div id="plot" ref={plotRef}>
              <div id="bars" role="list" aria-label={UNIT_LABEL[unit] + " 고유 문서 수"} hidden={!chart.months.length}>
                {chart.months.length > 0 && Array.from({ length: last - first + 1 }, (_, i) => first + i).map(month => {
                  const { naver, ig } = chart.counts.get(month) || { naver: 0, ig: 0 };
                  const count = naver + ig;
                  const label = periodLabel(month, unit);
                  const text = label + " · 총 " + fmt(count) + "건 · 네이버 " + fmt(naver) + "건 · 인스타그램 " + fmt(ig) + "건";
                  const gigs = events.filter(([date]) => periodIndex(date, unit) === month);
                  return (
                    <div key={month} className={"month" + (count === chart.max ? " peak" : "")} role="listitem" title={text} aria-label={text}>
                      <button className="bar" data-period={month} aria-label={text + " 문서 보기"} aria-pressed={listPeriod === month}
                        onClick={() => selectPeriod(listPeriod === month ? null : month)}
                        onMouseEnter={() => setHover({ naver, ig, label })} onFocus={() => setHover({ naver, ig, label })}
                        onMouseLeave={() => setHover(null)} onBlur={() => setHover(null)}>
                        <b>{fmt(count)}</b>
                        <div className="stack" style={{ height: (count ? Math.max(2, 164 * count / chart.max) : 0) + "px" }}>
                          {naver > 0 && <i className="naverFill" style={{ flex: String(naver) }} />}
                          {ig > 0 && <i className="igFill" style={{ flex: String(ig) }} />}
                        </div>
                        <span>{unit === "day" ? label.slice(5) : label}</span>
                      </button>
                      {gigs.length > 0 && (
                        <button className="gig" data-period={month} aria-pressed={schedMonth === month}
                          title={gigs.map(([d, t, v]) => [d, t, v].join(" · ")).join("\n")}
                          aria-label={label + " 일정 " + gigs.length + "건 보기"}
                          onClick={() => openSchedule(month)}>● {gigs.length}</button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <small>막대를 눌러 기간을 선택한 뒤 언급량 분석 메뉴에서 목록을 확인하세요. 🟠 일정 시작 시점(일별은 확정일만) · 숫자를 누르면 일시와 장소가 표시됩니다.</small>
            <div className="calendarWrap">
              <details id="calendar" ref={calendarRef} open={calOpen} onToggle={e => setCalOpen(e.currentTarget.open)}>
                <summary>{(schedMonth === null ? "전체" : periodLabel(schedMonth, unit)) + " 활동 일정 · " + selectedEvents.length + "건"}</summary>
                <div ref={scheduleBox}>
                  <table>
                    <thead><tr><th>일시</th><th>공연명</th><th>장소</th><th>분류</th></tr></thead>
                    <tbody id="schedule">
                      {selectedEvents.map(([date, title, venue, category, , url], i) => (
                        <tr key={i}>
                          <td>{date}</td>
                          <td><a href={isHttp(url) ? url : undefined} target="_blank" rel="noopener noreferrer">{title} ↗</a></td>
                          <td>{venue}</td>
                          <td>{category && <span className="eventCategory">{category}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <button type="button" id="scheduleHelp" aria-label="활동 일정 도움말" aria-describedby="scheduleTip"
                onPointerEnter={e => { if (e.pointerType === "mouse") setTipOpen(true); }}
                onPointerLeave={e => { if (e.pointerType === "mouse") setTipOpen(false); }}
                onFocus={e => { if (e.currentTarget.matches(":focus-visible")) setTipOpen(true); }}
                onBlur={() => setTipOpen(false)}
                onClick={e => { const touch = (e.nativeEvent as PointerEvent).pointerType === "touch"; setTipOpen(t => touch ? !t : true); }}>
                <svg focusable="false" aria-hidden="true" viewBox="0 0 24 24" width="24" height="24">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2m1 17h-2v-2h2zm2.07-7.75-.9.92c-.5.51-.86.97-1.04 1.69-.08.32-.13.68-.13 1.14h-2v-.5c0-.46.08-.9.22-1.31.2-.58.53-1.1.95-1.52l1.24-1.26c.46-.44.68-1.1.55-1.8-.13-.72-.69-1.33-1.39-1.53-1.11-.31-2.14.32-2.47 1.27-.12.37-.43.65-.82.65h-.3C8.4 9 8 8.44 8.16 7.88c.43-1.47 1.68-2.59 3.23-2.83 1.52-.24 2.97.55 3.87 1.8 1.18 1.63.83 3.38-.19 4.4" />
                </svg>
              </button>
              <span id="scheduleTip" role="tooltip" hidden={!tipOpen}>한국 시간 · 날짜만 있는 경우 시각 미기재 · 쯤은 추정일 · 공연명 클릭 시 출처 열기</span>
              <button id="allEvents" onClick={() => openSchedule(null)}>전체 일정</button>
            </div>
          </figure>
        )}

        {isHome && (
          <div id="overview">
            <figure id="analysis">
              <figcaption><h2>연관 키워드</h2>
                <select id="metric" aria-label="키워드 순위 기준" value={metric} onChange={e => setMetric(e.target.value as "count" | "docs")}>
                  <option value="count">출현 횟수순</option><option value="docs">문서 수순</option>
                </select>
              </figcaption>
              <small id="sample">관련성 필터 통과 {fmt(docs.length)}건 / 고유 문서 {fmt(groups.size)}건 · 제목과 요약 기준 상위 {top.length}개</small>
              <div className="insights">
                <WordCloud top={top} metric={metric} id="cloud" label="상위 키워드 워드클라우드"
                  empty="분석할 키워드가 없습니다. 기간이나 검색 조건을 바꿔 보세요." />
                <div className="ranking"><table>
                  <thead><tr><th>순위</th><th>키워드</th><th>횟수</th><th>문서</th></tr></thead>
                  <tbody id="words">
                    {top.map(({ word, count, docs: d }, i) => (
                      <tr key={word}><td>{i + 1}</td><td>{word}</td><td>{fmt(count)}</td><td>{fmt(d)}</td></tr>
                    ))}
                  </tbody>
                </table></div>
              </div>
            </figure>
          </div>
        )}

        {isSongs && (
          <figure id="songs">
            <figcaption><h2>언급 문서와 유튜브 조회수</h2>
              <a href="https://zozno.kr/music" target="_blank" rel="noopener noreferrer">공식 음악 목록 ↗</a></figcaption>
            <div className="ytCriteria">
              <b>유튜브 조회수 집계 기준</b>
              <p>곡명과 조준호·ZOZNO·좋아서하는밴드를 조합해 검색합니다. 한글·영문 제목을 같은 곡으로 묶고, 동명이인 후보와 여러 곡이 함께 확인되는 검색 영상은 제외합니다.</p>
              <p>공식 홈페이지 연결 영상과 @Zozno 채널은 공식으로, 나머지는 기타 채널로 구분합니다. 음원·뮤직비디오·라이브·직캠·커버 등 수집한 영상의 공개 누적 조회수를 영상 ID당 한 번만 더합니다.</p>
            </div>
            <small>곡명을 눌러 영상을 제외하거나 복원할 수 있습니다. 기간·채널 필터는 언급 문서에만 적용됩니다.</small>
            <div className="songsTable"><table>
              <thead><tr><th>곡명</th><th>언급 문서</th><th>공식</th><th>기타 채널</th><th>유튜브 합계</th><th>직전 대비 · 기록</th></tr></thead>
              <tbody id="tracks">
                {songs.map(song => {
                  const { name, hits, included } = song;
                  const history = (music.history || []).slice().reverse();
                  const totalAt = (point: any) => included.reduce((n: number, v: any) => n + point.views[v.id], 0);
                  const comparable = history[1] && included.every((v: any) => history[1].views[v.id] != null);
                  const delta = comparable ? song.total - totalAt(history[1]) : null;
                  return (
                    <Fragment key={name}>
                      <tr>
                        <td><button aria-expanded={expandedSong === name}
                          onClick={() => setExpandedSong(expandedSong === name ? null : name)}>{name + " · " + included.length + "개"}</button></td>
                        <td>{hits.length ? (
                          <details><summary>{fmt(hits.length)}건</summary>
                            {hits.filter(d => isHttp(d.link)).map((d, i) => (
                              <a key={i} href={d.link} target="_blank" rel="noopener noreferrer">{(d.date || "게시일 미상") + " · " + d.title + " ↗"}</a>
                            ))}
                          </details>) : "0건"}</td>
                        <td>{song.official == null ? "—" : viewText(song.official)}</td>
                        <td>{song.other == null ? "—" : viewText(song.other)}</td>
                        <td><b>{song.total == null ? "—" : viewText(song.total)}</b></td>
                        <td>{included.length && history.length ? (
                          <details>
                            <summary>{delta == null ? "기록" : (delta > 0 ? "+" : "") + fmt(delta) + "회"}</summary>
                            {history.map(point => {
                              const complete = included.every((v: any) => point.views[v.id] != null);
                              return <div key={point.checked}>{point.checked + " · " + (complete ? viewText(totalAt(point)) : "비교 불가")}</div>;
                            })}
                          </details>) : "—"}</td>
                      </tr>
                      {expandedSong === name && (
                        <tr><td colSpan={6} className="videoList">
                          {song.videos.map((video: any) => {
                            const excluded = hiddenVideos.has(video.id);
                            const action = excluded ? "복원" : "제외";
                            return (
                              <section key={video.id}>
                                <div>
                                  <a href={"https://www.youtube.com/watch?v=" + encodeURIComponent(video.id)} target="_blank" rel="noopener noreferrer">{video.title + " ↗"}</a>
                                  <small>{[video.official ? "공식" : "기타 채널", video.channel, video.kind, excluded ? "합계 제외" : ""].filter(Boolean).join(" · ")}</small>
                                </div>
                                <details>
                                  <summary>{viewText(music.views[video.id])}</summary>
                                  {[...(music.history || [])].reverse().filter(p => p.views[video.id] != null).map(p => (
                                    <div key={p.checked}>{p.checked + " · " + viewText(p.views[video.id])}</div>
                                  ))}
                                </details>
                                <button aria-label={video.title + " " + action} onClick={() => toggleVideo(video.id)}>{action}</button>
                              </section>
                            );
                          })}
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table></div>
            <small id="ytStatus" role="status">{ytStatus}</small>{" "}
            <small id="viewInfo">{(music.checked ? "조회 " + music.checked : "미수집") +
              " · 증감은 현재 합산한 영상의 직전 기록과 비교합니다. — 표시는 합산할 조회수가 없는 경우입니다."}</small>
          </figure>
        )}

        {isMentions && list && (
          <div id="documents">
            <section id="modes" aria-label="중복 기준">
              {Object.entries(list.modes).map(([id, [label, items]]) => (
                <button key={id} aria-pressed={id === mode} onClick={() => { setMode(id); setPage(0); }}>{label + " " + fmt(items.length)}</button>
              ))}
            </section>
            <div id="count" aria-live="polite" ref={countRef}>{LABELS[channel] + " · " + fmt(list.results.length) + "건"}</div>
            <div id="list">
              {!list.results.length && <article>{rows.length ? "일치하는 결과가 없습니다. 검색 조건을 변경해 보세요." : "저장된 결과가 없습니다. 수집 후 view를 다시 실행하세요."}</article>}
              {list.results.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((r, idx) => {
                const group = groups.get(r.key) || [r];
                const similar = list.content.get(group[0].hash) || [];
                return (
                  <article key={r.key + "|" + r.query + "|" + r.collected + "|" + idx}>
                    <div className="meta">
                      <b className={r.source}>{LABELS[r.source]}</b>
                      <span>{r.query}</span>
                      {r.source === "instagram" && <span>{"좋아요 " + (r.likes ?? "—") + " · 댓글 " + (r.comments ?? "—")}</span>}
                      <time>{"게시일 " + (r.date || "미상") + " · 수집 " + r.collected}</time>
                    </div>
                    <h3>{isHttp(r.link)
                      ? <a href={r.link} target="_blank" rel="noopener noreferrer">{(r.title || "제목 없음") + " ↗"}</a>
                      : (r.title || "제목 없음")}</h3>
                    <p>{r.summary}</p>
                    {(group.length > 1 || similar.length > 1) && (
                      <details>
                        <summary>{[
                          group.length > 1 ? (r === group[0] ? "대표 문서" : "URL 중복") + " · 같은 주소 " + group.length + "건" : "",
                          similar.length > 1 ? "제목·요약 일치 · 다른 주소 " + (similar.length - 1) + "건" : "",
                        ].filter(Boolean).join(" / ")}</summary>
                        {group.length > 1 && <>
                          <div>{r.key}</div>
                          {group.map((item, i) => <div key={i}>{LABELS[item.source] + " · " + item.query + " · " + item.collected}</div>)}
                        </>}
                        {similar.filter(item => item.key !== r.key).map((item, i) => (
                          <div key={"s" + i}>{isHttp(item.link)
                            ? <a href={item.link} target="_blank" rel="noopener noreferrer">{item.link + " ↗"}</a> : item.link}</div>
                        ))}
                      </details>
                    )}
                  </article>
                );
              })}
            </div>
            <footer>
              <button id="prev" disabled={!page} onClick={() => flip(-1)}>← 이전</button>
              <span id="page">{(pages ? page + 1 : 0) + " / " + pages}</span>
              <button id="next" disabled={page + 1 >= pages} onClick={() => flip(1)}>다음 →</button>
            </footer>
          </div>
        )}
        <small id="notice">{(rows.length ? "최근 수집 " + rows[0].collected + " KST · " : "") + "동명이인 제외 규칙 적용"}</small>
      </main>
    </div>
  );
}
