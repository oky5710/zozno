"use client";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { Music, IGSettings, Row, VideoInfo } from "../lib/types";
import { useSearchRules } from "../lib/searchRules";
const YT_KEY = "zozno.yt.excluded.v1";

const fmt = (n: number) => n.toLocaleString("ko-KR");
const isHttp = (url: string) => /^https?:\/\//i.test(url);
const viewText = (n: number | null | undefined) =>
  n == null ? "미조회" : fmt(n) + "회";

export default function Songs({
  rows,
  music,
  defaults,
}: {
  rows: Row[];
  music: Music;
  defaults: IGSettings;
}) {
  const { test, ready, error } = useSearchRules(defaults);
  const [hiddenVideos, setHiddenVideos] = useState<Set<string>>(new Set());
  const [expandedSong, setExpandedSong] = useState<string | null>(null);
  const [ytStatus, setYtStatus] = useState("");

  useEffect(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(YT_KEY) || "[]");
      if (Array.isArray(ids)) setHiddenVideos(new Set(ids));
    } catch {}
  }, []);
  const docs = useMemo(() => {
    const unique = new Map<string, Row>();
    for (const row of rows) {
      if (unique.has(row.key) || !test(row))
        continue;
      unique.set(row.key, row);
    }
    return [...unique.values()];
  }, [test, rows]);
  const songs = useMemo(() => {
    const catalog: Record<string, VideoInfo> = { ...music.videos };
    for (const [name, id] of Object.entries(music.tracks)) {
      catalog[id] ??= {
        song: name,
        title: name,
        official: true,
        kind: "홈페이지 연결",
      };
    }
    return Object.keys(music.tracks)
      .map((name) => {
        const videos = Object.entries(catalog)
          .filter(([, info]) => info.song === name)
          .map(([id, info]) => ({ id, ...info }))
          .sort(
            (a, b) => (music.views[b.id] ?? -1) - (music.views[a.id] ?? -1),
          );
        const included = videos.filter(
          (v) => !hiddenVideos.has(v.id) && music.views[v.id] != null,
        );
        const sum = (list: { id: string }[]) =>
          list.length ? list.reduce((n, v) => n + music.views[v.id]!, 0) : null;
        return {
          name,
          videos,
          included,
          total: sum(included),
          official: sum(included.filter((v) => v.official)),
          other: sum(included.filter((v) => !v.official)),
          hits: docs.filter((r) => r.songs?.includes(name)),
        };
      })
      .sort(
        (a, b) =>
          (b.total ?? -1) - (a.total ?? -1) || b.hits.length - a.hits.length,
      );
  }, [music, hiddenVideos, docs]);

  const toggleVideo = (id: string) => {
    const next = new Set(hiddenVideos);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setHiddenVideos(next);
    try {
      localStorage.setItem(YT_KEY, JSON.stringify([...next]));
      setYtStatus("이 브라우저에 저장됨");
    } catch {
      setYtStatus("적용됨 · 저장 불가");
    }
  };

  if (!ready) return <p role="status">{error || "분석 설정 불러오는 중…"}</p>;
  return (
    <figure id="songs">
      <figcaption>
        <h2>언급 문서와 유튜브 조회수</h2>
        <a
          href="https://zozno.kr/music"
          target="_blank"
          rel="noopener noreferrer"
        >
          공식 음악 목록 ↗
        </a>
      </figcaption>
      <div className="ytCriteria">
        <b>유튜브 조회수 집계 기준</b>
        <p>
          곡명과 조준호·ZOZNO·좋아서하는밴드를 조합해 검색합니다. 한글·영문
          제목을 같은 곡으로 묶고, 동명이인 후보와 여러 곡이 함께 확인되는 검색
          영상은 제외합니다.
        </p>
        <p>
          공식 홈페이지 연결 영상과 @Zozno 채널은 공식으로, 나머지는 기타 채널로
          구분합니다. 음원·뮤직비디오·라이브·직캠·커버 등 수집한 영상의 공개
          누적 조회수를 영상 ID당 한 번만 더합니다.
        </p>
      </div>
      <small>곡명을 누르면 동영상, 언급 문서, 조회수 변화를 함께 볼 수 있습니다.</small>
      <div className="songsTable">
        <table>
          <thead>
            <tr>
              <th>곡명</th>
              <th>언급 문서</th>
              <th>공식</th>
              <th>기타 채널</th>
              <th>유튜브 합계</th>
              <th>직전 대비 · 기록</th>
            </tr>
          </thead>
          <tbody id="tracks">
            {songs.map((song) => {
              const { name, hits, included } = song;
              const history = (music.history || []).slice().reverse();
              const totalAt = (point: { views: Music["views"] }) =>
                included.reduce(
                  (n: number, v: { id: string }) => n + point.views[v.id],
                  0,
                );
              const comparable =
                history[1] &&
                included.every(
                  (v: { id: string }) => history[1].views[v.id] != null,
                );
              const delta = comparable
                ? song.total - totalAt(history[1])
                : null;
              return (
                <Fragment key={name}>
                  <tr>
                    <td>
                      <button
                        aria-expanded={expandedSong === name}
                        onClick={() =>
                          setExpandedSong(expandedSong === name ? null : name)
                        }
                      >
                        {name + " · " + included.length + "개"}
                      </button>
                    </td>
                    <td>{fmt(hits.length)}건</td>
                    <td>
                      {song.official == null ? "—" : viewText(song.official)}
                    </td>
                    <td>{song.other == null ? "—" : viewText(song.other)}</td>
                    <td>
                      <b>{song.total == null ? "—" : viewText(song.total)}</b>
                    </td>
                    <td>
                      {delta == null || !included.length ? "—" : (delta > 0 ? "+" : "") + fmt(delta) + "회"}
                    </td>
                  </tr>
                  {expandedSong === name && (
                    <tr>
                      <td colSpan={6} className="videoList">
                        <div className="songDetails">
                          <div>
                            <h3>동영상 목록</h3>
                            <div className="songItems">
                              {song.videos.map(
                                (video: VideoInfo & { id: string }) => {
                                  const excluded = hiddenVideos.has(video.id);
                                  const action = excluded ? "복원" : "제외";
                                  return (
                                    <section key={video.id}>
                                      <div>
                                        <a
                                          href={
                                            "https://www.youtube.com/watch?v=" +
                                            encodeURIComponent(video.id)
                                          }
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        >
                                          {video.title + " ↗"}
                                        </a>
                                        <small>
                                          {[
                                            video.official ? "공식" : "기타 채널",
                                            video.channel,
                                            video.kind,
                                            excluded ? "합계 제외" : "",
                                          ]
                                            .filter(Boolean)
                                            .join(" · ")}
                                        </small>
                                      </div>
                                      <details>
                                        <summary>
                                          {viewText(music.views[video.id])}
                                        </summary>
                                        {[...(music.history || [])]
                                          .reverse()
                                          .filter((p) => p.views[video.id] != null)
                                          .map((p) => (
                                            <div key={p.checked}>
                                              {p.checked +
                                                " · " +
                                                viewText(p.views[video.id])}
                                            </div>
                                          ))}
                                      </details>
                                      <button
                                        aria-label={video.title + " " + action}
                                        onClick={() => toggleVideo(video.id)}
                                      >
                                        {action}
                                      </button>
                                    </section>
                                  );
                                },
                              )}
                            </div>
                          </div>
                          <div>
                            <h3>언급 문서 목록 · {fmt(hits.length)}건</h3>
                            <div className="songItems">
                              {!hits.length && <small>언급 문서가 없습니다.</small>}
                              {hits.map(d => (
                                <section key={d.key}>
                                  <div>
                                    {isHttp(d.link) ? (
                                      <a href={d.link} target="_blank" rel="noopener noreferrer">
                                        {d.title || d.summary || d.link} ↗
                                      </a>
                                    ) : d.title || d.summary || "제목 없음"}
                                    <small>{d.date || "게시일 미상"}</small>
                                  </div>
                                </section>
                              ))}
                            </div>
                          </div>
                          <div>
                            <h3>직전 대비 · 기록</h3>
                            <div className="songItems">
                              {included.length && history.length ? history.map((point, i) => {
                                const prev = history[i + 1];
                                const total = included.every(v => point.views[v.id] != null) ? totalAt(point) : null;
                                const change = total != null && prev && included.every(v => prev.views[v.id] != null)
                                  ? total - totalAt(prev) : null;
                                return (
                                  <section key={point.checked}>
                                    <div>
                                      <small>{point.checked}</small>
                                      {total == null ? "비교 불가" : viewText(total)}
                                      {change != null && " (" + (change > 0 ? "+" : "") + viewText(change) + ")"}
                                    </div>
                                  </section>
                                );
                              }) : <small>조회수 기록이 없습니다.</small>}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <small id="ytStatus" role="status">
        {ytStatus}
      </small>{" "}
      <small id="viewInfo">
        {(music.checked ? "조회 " + music.checked : "미수집") +
          " · 증감은 현재 합산한 영상의 직전 기록과 비교합니다. — 표시는 합산할 조회수가 없는 경우입니다."}
      </small>
    </figure>
  );
}
