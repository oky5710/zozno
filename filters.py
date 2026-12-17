def excluded_context(text, cfg):
    compact = "".join(text.casefold().split())
    return any(all("".join(word.casefold().split()) in compact for word in pair)
               for pair in cfg.get("exclude_together", []) if pair)
