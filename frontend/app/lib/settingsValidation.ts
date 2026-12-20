import type { IGSettings } from "./types";
import type { SearchRules } from "./searchRules";

export function valid(group: IGSettings) {
  return ["AND", "OR"].includes(group?.join) && Array.isArray(group.rules) &&
    group.rules.length <= 100 && group.rules.every(rule => Array.isArray(rule) &&
      rule.length === 3 && ["include", "exclude"].includes(rule[0]) &&
      ["AND", "OR"].includes(rule[1]) && typeof rule[2] === "string" && rule[2].length <= 2000);
}

export function validRules(value: unknown): value is SearchRules {
  const rules = value as SearchRules;
  return valid(rules?.all) && valid(rules?.naver) && valid(rules?.instagram);
}

export function validHidden(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 20000 &&
    value.every(id => typeof id === "string" && id.length > 0 && id.length <= 8192);
}
