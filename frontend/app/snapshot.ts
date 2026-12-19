import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function snapshot(page: "results" | "lyrics") {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const html = await readFile(resolve(process.cwd(), "..", "data/naver", page + ".html"));
    return new Response(html, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  } catch {
    return new Response("분석 결과를 읽을 수 없습니다. 잠시 후 새로고침하세요. 계속되면 수집 환경에서 uv run python main.py snapshot을 실행하세요.", { status: 503, headers });
  }
}
