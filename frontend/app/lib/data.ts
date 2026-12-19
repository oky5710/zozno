import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { DashboardData, LyricsData } from "./types";

async function load<T>(name: string): Promise<T | null> {
  try {
    const text = await readFile(resolve(process.cwd(), "..", "data/naver", name), "utf-8");
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export const loadDashboard = () => load<DashboardData>("dashboard.json");
export const loadLyrics = () => load<LyricsData>("lyrics.json");
