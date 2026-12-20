import { valid, validHidden, validRules } from "./settingsValidation";
import { useEffect, useMemo, useState } from "react";
import type { IGSettings, Row } from "./types";

export const targets = { all: "전체 · 공통", naver: "네이버 추가 조건", instagram: "인스타그램 추가 조건" };
export type Target = keyof typeof targets;
export type SearchRules = Record<Target, IGSettings>;
const key = "zozno.search.v2";
const previousKey = "zozno.search.v1";
const legacyKey = "zozno.ig.v1";

export function projectRules(common: IGSettings): SearchRules {
  return { all: common, naver: { join: "OR", rules: [] }, instagram: { join: "OR", rules: [] } };
}


function load() {
  for (const store of ["localStorage", "sessionStorage"] as const) {
    try {
      for (const version of [key, previousKey]) {
        const saved = JSON.parse(window[store].getItem(version) || "null");
        if (!saved || !Object.keys(targets).every(t => valid(saved[t]))) continue;
        // Preserve deliberately scoped filters when migrating older settings.
        if (version === previousKey && !saved.all.rules.length && !saved.naver.rules.length)
          return projectRules(saved.instagram);
        return saved as SearchRules;
      }
    } catch {}
  }
  try {
    const legacy = JSON.parse(localStorage.getItem(legacyKey) || "null");
    if (valid(legacy)) return projectRules(legacy);
  } catch {}
  return null;
}

const compact = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

function compileGroup({ rules, join }: IGSettings) {
  const includes: ((text: string) => boolean)[] = [];
  const excludes: typeof includes = [];
  for (const [kind, op, value] of rules) {
    const words = value.split(/[,，]/).map(compact).filter(Boolean);
    if (!words.length) continue;
    (kind === "exclude" ? excludes : includes).push(text =>
      words[op === "AND" ? "every" : "some"](word => text.includes(word)));
  }
  return (text: string) => !excludes.some(test => test(text)) &&
    (!includes.length || includes[join === "AND" ? "every" : "some"](test => test(text)));
}

export function compileSearch(settings: SearchRules) {
  const common = compileGroup(settings.all);
  const instagram = compileGroup(settings.instagram);
  const naver = compileGroup(settings.naver);
  return (row: Row) => {
    const ig = row.source === "instagram";
    const text = compact(ig ? [row.summary, ...(row.queries ?? [row.query])].join("|")
                            : row.title + "|" + row.summary);
    return common(text) && (ig ? instagram(text) : naver(text));
  };
}

const hiddenKey = "zozno.hiddenDocuments.v1";

type Settings = { rules: SearchRules | null; hidden: string[] };
type Snapshot = Settings & { revision: number };

export function browserSettings(): Settings {
  const hidden = JSON.parse(localStorage.getItem(hiddenKey) ?? "[]");
  const rules = load();
  if (!validHidden(hidden) || (!rules && !hidden.length)) throw new Error("이 브라우저에 이전할 설정이 없습니다.");
  return { rules, hidden };
}

export function useSearchRules(instagram: IGSettings) {
  const defaults = useMemo(() => projectRules(instagram), [instagram]);
  const [saved, setSaved] = useState<Snapshot | null>(null);
  const [preview, setPreview] = useState<SearchRules | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/settings", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        setSaved(await response.json());
      }).catch(() => {
        if (!controller.signal.aborted) setError("서버 설정을 읽지 못했습니다. 새로고침해 주세요.");
      });
    return () => controller.abort();
  }, []);

  async function send(secret: string, data?: Settings) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/settings", {
        method: data ? "PUT" : "POST",
        headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
        body: data && JSON.stringify({ ...data, revision: saved?.revision }),
      });
      if (res.status === 403) {
        setPassword("");
        throw new Error("관리자 비밀번호와 서버 설정을 확인하세요.");
      }
      if (res.status === 409) throw new Error("다른 곳에서 변경했습니다. 새로고침 후 다시 시도하세요.");
      if (!res.ok) throw new Error("서버 저장 실패 · 설정과 쓰기 권한을 확인하세요.");
      if (data) setSaved({ ...data, revision: (await res.json()).revision });
      else setPassword(secret);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "서버 연결 실패");
      return false;
    } finally { setBusy(false); }
  }

  const active = preview ?? saved?.rules ?? defaults;
  const hidden = useMemo(() => new Set(saved?.hidden), [saved]);
  const test = useMemo(() => {
    const matches = compileSearch(active);
    return (row: Row) => !hidden.has(row.key) && matches(row);
  }, [active, hidden]);

  async function apply(next: SearchRules, persist: boolean, restore = false) {
    if (!persist) { setPreview(next); return "현재 화면에 적용됨"; }
    if (!saved || !await send(password, { rules: restore ? null : next, hidden: saved.hidden })) return "";
    setPreview(null);
    return restore ? "서버 기본값 복원 완료" : "서버에 저장됨";
  }

  async function importSettings(data: Settings) {
    if (!saved || !validHidden(data?.hidden) || (data.rules !== null && !validRules(data.rules)))
      throw new Error("설정 파일 형식을 확인하세요.");
    const combined = [...new Set([...hidden, ...data.hidden])];
    if (!confirm((data.rules ? "서버 검색 조건을 교체합니다. " : "") +
        "제외 문서 " + (combined.length - hidden.size) + "건을 추가할까요?")) return false;
    if (!await send(password, { rules: data.rules ?? saved.rules, hidden: combined })) return false;
    setPreview(null);
    return true;
  }

  function toggleDocument(id: string) {
    if (!saved) return;
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return send(password, { rules: saved.rules, hidden: [...next] });
  }

  return { active, defaults, apply, test, hidden, toggleDocument, error, busy, ready: !!saved,
    admin: !!password, login: (secret: string) => send(secret), logout: () => setPassword(""), importSettings };
}
