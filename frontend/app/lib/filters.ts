import type { IGSettings } from "./types";

export interface Filters {
  channel: string;
  unit: string;
  listPeriod: number | null;
  active: IGSettings;
  term: string;
  query: string;
  start: string;
  end: string;
  basis: string;
  mode?: string;
}

let getter: (() => Filters) | null = null;
export const registerFilters = (fn: (() => Filters) | null) => { getter = fn; };
export const currentFilters = () => getter?.() ?? null;

export function saveFilters(destination: string, filters: Filters) {
  try { sessionStorage.setItem("zozno.filters." + destination, JSON.stringify(filters)); } catch {}
}

export function takeFilters(view: string): Filters | null {
  try {
    const key = "zozno.filters." + view;
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}
