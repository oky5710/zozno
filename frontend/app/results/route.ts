import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";

export const dynamic = "force-dynamic";

export async function GET() {
  const root = resolve(process.cwd(), "..");
  const db = resolve(root, "data/naver/mentions.db");
  const python = resolve(root, process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python");
  const headers = {"Cache-Control":"private, no-store"};
  if (!existsSync(python) || !existsSync(db)) {
    return new Response("zozno 폴더에서 uv sync 후 uv run python main.py collect --pages 1 을 실행하고 새로고침하세요.", {headers});
  }
  try {
    // Reuse the offline viewer's read-only query, normalization and filters.
    const {stdout} = await promisify(execFile)(python, ["-X", "utf8", "-c",
      "from pathlib import Path; import main, viewer; print(viewer.render(Path('data/naver'), main.published, main.other_junho, main.matched, main.cfg))"
    ], {cwd:root, timeout:120000, maxBuffer:64*1024*1024});
    return new Response(stdout, {headers:{...headers, "Content-Type":"text/html; charset=utf-8"}});
  } catch {
    return new Response("조회 실패. 프로젝트 루트에서 uv run python main.py view 로 DB 상태를 확인하세요.", {status:500, headers});
  }
}
