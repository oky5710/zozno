"use client";
import { useEffect, useMemo, useState } from "react";
import WordCloud, { type Term } from "./WordCloud";
import type { LyricsData, LyricTrack } from "../lib/types";

const STOP_WORDS = new Set(["하다", "되다", "있다"]);
const PARTS = ["명사", "동사·형용사", "동사", "형용사", "외국어", "전체 품사"];
const creditLabel = (track: LyricTrack) => track.credit === "공동작사" ? " · 공동작사" : "";
interface LyricTerm extends Term { tracks: Map<string, { id: string | number; title: string; n: number }> }

export default function Lyrics({ lyrics }: { lyrics: LyricsData }) {
  const [scope, setScope] = useState("written");
  const [song, setSong] = useState("");
  const [part, setPart] = useState("명사");
  const [excludeStopWords, setExcludeStopWords] = useState(true);
  const [metricPref, setMetricPref] = useState<"count" | "docs">("docs");
  const [picked, setPicked] = useState<string | null>(null);

  const inScope = (track: LyricTrack) => {
    switch (scope) {
      case "공동작사": return track.credit === scope;
      case "official": return track.official;
      case "extra": return track.credit !== "미참여" && !track.official;
      default: return track.credit !== "미참여";
    }
  };
  const songs = useMemo(() => Object.entries(lyrics).filter(([, t]) => inScope(t)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lyrics, scope]);
  const metric = song ? "count" : metricPref;

  const top = useMemo(() => {
    const terms = new Map<string, LyricTerm>();
    for (const [title, track] of Object.entries(lyrics)) {
      if (!inScope(track) || (song && title !== song)) continue;
      for (const [pos, words] of Object.entries(track.counts)) {
        if (part === "동사·형용사" ? pos !== "동사" && pos !== "형용사" : part !== "전체 품사" && pos !== part) continue;
        for (const [word, n] of Object.entries(words)) {
          if (excludeStopWords && STOP_WORDS.has(word)) continue;
          if (!terms.has(word)) terms.set(word, { word, count: 0, docs: 0, tracks: new Map() });
          const entry = terms.get(word)!;
          entry.count += n;
          const t = entry.tracks.get(title) || { id: track.id, title, n: 0 };
          t.n += n;
          entry.tracks.set(title, t);
          entry.docs = entry.tracks.size;
        }
      }
    }
    return [...terms.values()].sort((a, b) =>
      b[metric] - a[metric] || b.count - a.count || b.docs - a.docs || a.word.localeCompare(b.word, "ko")).slice(0, 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lyrics, scope, song, part, metric, excludeStopWords]);

  // 조건이 바뀌면 첫 단어를 자동 선택
  useEffect(() => { setPicked(top[0]?.word ?? null); }, [top]);
  const current = top.find(t => t.word === picked);

  return (
    <div className="lyr">
      <main>
        <h1>가사 분석</h1>
        <p>조준호가 작사한 곡에서 자주 쓰는 단어와 그 단어가 등장하는 곡을 살펴보세요.</p>
        <figure id="lyrics">
          <figcaption>
            <section>
              <select id="lyricScope" aria-label="가사 분석 범위" value={scope}
                onChange={e => { setScope(e.target.value); setSong(""); }}>
                <option value="written">조준호 작사 참여</option>
                <option value="공동작사">공동작사</option>
                <option value="extra">공식 목록 외 작사곡</option>
                <option value="official">기존 공식 전곡 듣기</option>
              </select>
              <select id="lyricSong" aria-label="분석 곡" value={song} onChange={e => setSong(e.target.value)}>
                <option value="">전체 {songs.length}곡</option>
                {songs.map(([title, t]) => <option key={title} value={title}>{title}{creditLabel(t)}</option>)}
              </select>
              <select id="lyricPart" aria-label="품사" value={part} onChange={e => setPart(e.target.value)}>
                {PARTS.map(p => <option key={p}>{p}</option>)}
              </select>
              <select id="lyricMetric" aria-label="가사 순위 기준" value={metric} disabled={!!song}
                onChange={e => setMetricPref(e.target.value as "count" | "docs")}>
                <option value="count">출현 횟수순</option><option value="docs">사용 곡 수순</option>
              </select>
              <label className="lyricStopWords" title="하다, 되다, 있다">
                <input type="checkbox" checked={excludeStopWords} onChange={e => setExcludeStopWords(e.target.checked)} />
                불용어 제외
              </label>
            </section>
          </figcaption>
          <small>벅스에서 확인한 곡만 집계 · 공동작사곡은 가사 전체 집계 · 후렴 반복 포함</small>
          <div className="insights">
            <WordCloud top={top} metric={metric} id="lyricCloud" label="가사 단어 워드클라우드" empty="이 품사로 분류된 단어가 없습니다." />
            <div className="ranking"><table>
              <thead><tr><th>순위</th><th>단어</th><th>횟수</th><th>곡 수</th></tr></thead>
              <tbody id="lyricRanks">
                {top.map(({ word, count, docs }, i) => (
                  <tr key={word}>
                    <td>{i + 1}</td>
                    <td><button aria-pressed={picked === word} onClick={() => setPicked(word)}>{word}</button></td>
                    <td>{count}</td><td>{docs}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
          <div id="distribution" aria-live="polite">
            {current && <>
              <b>{current.word + " · " + current.count + "회"}</b>
              {[...current.tracks.values()].sort((a, b) => b.n - a.n).map(item => (
                <a key={item.title} href={"https://music.bugs.co.kr/track/" + item.id} target="_blank" rel="noopener noreferrer">
                  {item.title + " · " + lyrics[item.title].artist + creditLabel(lyrics[item.title]) + " " + item.n + "회 ↗"}
                </a>
              ))}
            </>}
          </div>
          <small>상위 50개 중 단어를 누르면 곡별 횟수가 표시됩니다. 곡명을 누르면 벅스에서 확인할 수 있습니다. 동사와 형용사는 기본형으로 집계했습니다.</small>
        </figure>
      </main>
    </div>
  );
}
