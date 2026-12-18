"use client";

import { useEffect, useRef } from "react";

const key = "zozno.ig.v1";

export default function Home() {
  const frame = useRef<HTMLIFrameElement>(null);
  // Keep the results sandbox opaque. Only relay the dedicated filter preference.
  useEffect(() => {
    function save(event: MessageEvent) {
      const child = frame.current?.contentWindow;
      if (!child || event.source !== child || event.data?.key !== key ||
          typeof event.data.value !== "string") return;
      let status = "이 브라우저에 저장됨";
      try { localStorage.setItem(key, event.data.value); }
      catch { status = "적용됨 · 저장 불가"; }
      child.postMessage({key, status}, "*");
    }
    window.addEventListener("message", save);
    return () => window.removeEventListener("message", save);
  }, []);
  function load() {
    try {
      frame.current?.contentWindow?.postMessage({key, value:localStorage.getItem(key)}, "*");
    } catch { /* Browser storage disabled */ }
  }
  return <iframe ref={frame} onLoad={load} title="수집 결과" src="/results"
    sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
    style={{display:"block", border:0, width:"100%", height:"100dvh"}} />;
}
