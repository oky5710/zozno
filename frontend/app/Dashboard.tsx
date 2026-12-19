"use client";

import { useEffect, useRef } from "react";

const keys = ["zozno.ig.v1", "zozno.yt.excluded.v1"];

export default function Dashboard({ view }: { view?: "mentions" | "songs" }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const pendingFilters = useRef<string | null>(null);
  // Keep the results sandbox opaque. Accept only known preferences and a fixed navigation action.
  useEffect(() => {
    function save(event: MessageEvent) {
      const child = frame.current?.contentWindow;
      if (!child || event.source !== child) return;
      if (event.data?.action === "openMentions" || event.data?.action === "openSongs") {
        try { sessionStorage.setItem("zozno.filters", JSON.stringify(event.data.filters)); }
        catch { /* Navigation still works without storage. */ }
        window.location.assign(event.data.action === "openSongs" ? "/songs" : "/mentions");
        return;
      }
      if (event.data?.action === "openHome") {
        window.location.assign("/");
        return;
      }
      if (event.data?.action === "openLyrics") {
        window.location.assign("/lyrics");
        return;
      }
      if (!keys.includes(event.data?.key) ||
          typeof event.data.value !== "string") return;
      const key = event.data.key;
      let status = "이 브라우저에 저장됨";
      try { localStorage.setItem(key, event.data.value); }
      catch { status = "적용됨 · 저장 불가"; }
      child.postMessage({key, status}, "*");
    }
    window.addEventListener("message", save);
    // The results frame may finish loading before React hydrates.
    load();
    return () => window.removeEventListener("message", save);
  }, []);
  function load() {
    try {
      if (view) {
        // Keep filters for the iframe load event if hydration finishes first.
        pendingFilters.current ??= sessionStorage.getItem("zozno.filters");
        const filters = pendingFilters.current;
        if (filters) {
          frame.current?.contentWindow?.postMessage({filters:JSON.parse(filters)}, "*");
          sessionStorage.removeItem("zozno.filters");
        }
      }
      for (const key of keys) {
        frame.current?.contentWindow?.postMessage({key, value:localStorage.getItem(key)}, "*");
      }
    } catch { /* Browser storage disabled */ }
  }
  return <iframe ref={frame} onLoad={load} title={view === "songs" ? "곡별 반응" : view ? "언급량 분석" : "메인"}
    src={view ? `/results?view=${view}` : "/results"}
    sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
    style={{display:"block", border:0, width:"100%", height:"100dvh"}} />;
}
