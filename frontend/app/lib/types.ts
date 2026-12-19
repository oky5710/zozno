export type Source = "blog" | "news" | "webkr" | "instagram";

export interface Row {
  key: string;
  hash: string;
  source: Source;
  query: string;
  queries?: string[];
  collected: string;
  title: string;
  summary: string;
  link: string;
  date: string;
  likes?: number | null;
  comments?: number | null;
  terms?: Record<string, number>;
  songs?: string[];
}

/** [일시, 공연명, 장소, 분류, 미사용, 출처 URL] */
export type EventRow = [string, string, string, string, unknown, string];

export type IGRule = [kind: string, op: string, value: string];
export interface IGSettings {
  join: string;
  rules: IGRule[];
}

export interface VideoInfo {
  song: string;
  title: string;
  channel?: string;
  kind?: string;
  official?: boolean;
}

export interface Music {
  videos: Record<string, VideoInfo>;
  tracks: Record<string, string>;
  views: Record<string, number | null>;
  checked?: string;
  history?: { checked: string; views: Record<string, number | null> }[];
}

export interface DashboardData {
  rows: Row[];
  events: EventRow[];
  music: Music;
  igDefaults: IGSettings;
}

export interface LyricTrack {
  id: string | number;
  artist: string;
  official: boolean;
  credit: string;
  counts: Record<string, Record<string, number>>;
}
export type LyricsData = Record<string, LyricTrack>;

export type View = "home" | "mentions" | "songs";
