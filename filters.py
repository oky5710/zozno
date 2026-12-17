import re

# Preserve verbs such as "호응을 유도했다" and unrelated words such as "여유도".
JUDO = re.compile(
    r"(?<![가-힣])유\s*도(?!\s*(?:하|한|할|해|했|함|되|된|돼|됐|시킨|시키))"
    r"|유\s*도\s*(?:선수|국가대표|형제|쌍둥이|해설|메달|경기|대표팀|대회|선출|인\b)"
)


def excluded_context(text, cfg):
    compact = "".join(text.casefold().split())
    if JUDO.search(text) or any(word in compact for word in cfg.get("exclude", [])):
        return True
    return any(all("".join(word.casefold().split()) in compact for word in pair)
               for pair in cfg.get("exclude_together", []) if pair)
