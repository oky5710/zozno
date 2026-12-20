import type { IGSettings, Row } from "./types";
export const IG_KEY = "zozno.ig.v1";
const compactIG = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
export function compileIG({ rules, join }: IGSettings) {
  const includes: ((t: string) => boolean)[] = [];
  const excludes: ((t: string) => boolean)[] = [];
  for (const [kind, op, value] of rules) {
    const words = value.split(/[,，]/).map(compactIG).filter(Boolean);
    if (!words.length) continue;
    (kind === "exclude" ? excludes : includes).push((text) =>
      words[op === "AND" ? "every" : "some"]((word) => text.includes(word)),
    );
  }
  return (row: Row) => {
    const text = compactIG(row.summary + "|" + (row.queries ?? []).join("|"));
    return (
      !excludes.some((test) => test(text)) &&
      (!includes.length ||
        includes[join === "AND" ? "every" : "some"]((test) => test(text)))
    );
  };
}
