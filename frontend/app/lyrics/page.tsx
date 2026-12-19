import type { Metadata } from "next";
import Lyrics from "../components/Lyrics";
import Unavailable from "../components/Unavailable";
import { loadLyrics } from "../lib/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "가사 분석 · ZOZNO Analytics" };

export default async function Page() {
  const lyrics = await loadLyrics();
  return lyrics ? <Lyrics lyrics={lyrics} /> : <Unavailable />;
}
