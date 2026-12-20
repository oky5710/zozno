import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { validRules, validHidden } from "../../lib/settingsValidation";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function authorized(request: Request) {
  const secret = process.env.ZOZNO_ADMIN_PASSWORD;
  if (!secret || secret.length < 16) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash("Bearer " + secret));
}

function access(update?: { revision: number; data: string }) {
  const directory = resolve(process.env.ZOZNO_SETTINGS_DIR || "../data/settings");
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(resolve(directory, "settings.db"));
  try {
    db.exec(`PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL
      );
      INSERT OR IGNORE INTO settings VALUES(1,0,'{"rules":null,"hidden":[]}');`);
    if (update) {
      const result = db.prepare("UPDATE settings SET revision=revision+1,data=? WHERE id=1 AND revision=?")
        .run(update.data, update.revision);
      if (!result.changes) return json(null, 409);
      return json({ revision: update.revision + 1 });
    }
    const row = db.prepare("SELECT revision,data FROM settings WHERE id=1").get()!;
    return json({ ...JSON.parse(String(row.data)), revision: row.revision });
  } finally { db.close(); }
}

export function GET() { return access(); }

export function POST(request: Request) {
  return authorized(request) ? json(true) : json(null, 403);
}

export async function PUT(request: Request) {
  if (!authorized(request)) return json(null, 403);
  const text = await request.text();
  if (text.length > 2000000) return json(null, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json(null, 400); }
  if (!Number.isSafeInteger(body?.revision) || !validHidden(body.hidden) ||
      (body.rules !== null && !validRules(body.rules))) return json(null, 400);
  return access({ revision: body.revision, data: JSON.stringify({ rules: body.rules, hidden: body.hidden }) });
}
