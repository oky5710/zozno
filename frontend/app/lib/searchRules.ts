import { useEffect, useMemo, useState } from "react";
import type { IGSettings, Row } from "./types";

export const targets = { all: "전체", naver: "네이버", instagram: "인스타그램" };
export type Target = keyof typeof targets;
export type SearchRules = Record<Target, IGSettings>;
const key = "zozno.search.v1";
const legacyKey = "zozno.ig.v1";

export function projectRules(instagram: IGSettings): SearchRules {
  return { all: { join: "OR", rules: [] }, naver: { join: "OR", rules: [] }, instagram };
}

function valid(group: IGSettings) {
  return ["AND", "OR"].includes(group?.join) && Array.isArray(group.rules) &&
    group.rules.every(rule => Array.isArray(rule) && ["include", "exclude"].includes(rule[0]) &&
      ["AND", "OR"].includes(rule[1]) && typeof rule[2] === "string");
}

function load(defaults: SearchRules) {
  for (const store of ["sessionStorage", "localStorage"] as const) {
    try {
      const saved = JSON.parse(window[store].getItem(key) || "null");
      if (saved && Object.keys(targets).every(t => valid(saved[t]))) return saved as SearchRules;
    } catch {}
  }
  try {
    const legacy = JSON.parse(localStorage.getItem(legacyKey) || "null");
    if (valid(legacy)) return projectRules(legacy);
  } catch {}
  return defaults;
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

export function useSearchRules(instagram: IGSettings) {
  const defaults = useMemo(() => projectRules(instagram), [instagram]);
  const [active, setActive] = useState(defaults);
  useEffect(() => {
    const sync = () => setActive(load(defaults));
    sync();
    window.addEventListener("pageshow", sync);
    const storage = (e: StorageEvent) => { if (e.key === key) sync(); };
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("storage", storage);
    };
  }, [defaults]);
  function apply(next: SearchRules, persist: boolean, restore = false) {
    setActive(next);
    try {
      if (persist) {
        sessionStorage.removeItem(key);
        if (restore) {
          localStorage.removeItem(legacyKey);
          localStorage.removeItem(key);
        } else localStorage.setItem(key, JSON.stringify(next));
        return restore ? "프로젝트 기본값으로 복원됨" : "이 브라우저에 저장됨";
      }
      sessionStorage.setItem(key, JSON.stringify(next));
      return "이 탭에 적용됨";
    } catch { return "현재 화면에만 적용됨 · 저장 불가"; }
  }
  const test = useMemo(() => compileSearch(active), [active]);
  return { active, defaults, apply, test };
}
