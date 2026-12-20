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

function valid(group: IGSettings) {
  return ["AND", "OR"].includes(group?.join) && Array.isArray(group.rules) &&
    group.rules.every(rule => Array.isArray(rule) && ["include", "exclude"].includes(rule[0]) &&
      ["AND", "OR"].includes(rule[1]) && typeof rule[2] === "string");
}

function load(defaults: SearchRules) {
  for (const store of ["sessionStorage", "localStorage"] as const) {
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

const hiddenKey = "zozno.hiddenDocuments.v1";

function readHidden(): Set<string> {
  const ids = JSON.parse(localStorage.getItem(hiddenKey) ?? "[]");
  if (!Array.isArray(ids) || !ids.every(id => typeof id === "string"))
    throw new Error("Invalid document list");
  return new Set(ids);
}

export function useSearchRules(instagram: IGSettings) {
  const defaults = useMemo(() => projectRules(instagram), [instagram]);
  const [hidden, setHidden] = useState(() => new Set<string>());
  const [storageError, setStorageError] = useState(false);
  function toggleDocument(id: string) {
    try {
      const next = readHidden();
      if (hidden.has(id)) next.delete(id);
      else next.add(id);
      localStorage.setItem(hiddenKey, JSON.stringify([...next]));
      setHidden(next);
      setStorageError(false);
    } catch { setStorageError(true); }
  }
  const [active, setActive] = useState(defaults);
  useEffect(() => {
    const sync = () => {
      setActive(load(defaults));
      try { setHidden(readHidden()); setStorageError(false); }
      catch { setStorageError(true); }
    };
    sync();
    window.addEventListener("pageshow", sync);
    const storage = (e: StorageEvent) => { if (!e.key || e.key === key || e.key === hiddenKey) sync(); };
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
        sessionStorage.removeItem(previousKey);
        localStorage.removeItem(previousKey);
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
  const test = useMemo(() => {
    const matches = compileSearch(active);
    return (row: Row) => !hidden.has(row.key) && matches(row);
  }, [active, hidden]);
  return { active, defaults, apply, test, hidden, toggleDocument, storageError };
}
