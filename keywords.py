"""Kiwi tokenization shared by the offline reports and the browser."""
from collections import Counter
from functools import lru_cache
from pathlib import Path
import os
import re


def korean_font():
    candidates = [os.getenv("FONT_PATH"), "/System/Library/Fonts/AppleSDGothicNeo.ttc",
                  "/System/Library/Fonts/Supplemental/AppleGothic.ttf",
                  "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
                  "C:/Windows/Fonts/malgun.ttf"]
    for path in candidates:
        if path and Path(path).is_file():
            return path
    raise SystemExit(".env의 FONT_PATH에 한글 폰트 경로를 지정하세요.")


@lru_cache(maxsize=1)
def analyzer(words):
    from kiwipiepy import Kiwi
    kiwi = Kiwi(num_workers=1)
    for word in words:
        kiwi.add_user_word(word, "NNP")
    return kiwi


def extract(texts, cfg):
    words = tuple(dict.fromkeys([cfg["name"], *cfg.get("dictionary", [])]))
    stop = {word.casefold() for word in [*cfg["stop"], cfg["name"], *cfg["aliases"]]}
    result = {}
    def prepare(text):
        text = re.sub(r"https?://\S+", " ", text)
        for word in words:
            text = re.sub(r"\s*".join(map(re.escape, word)), lambda _: word, text)
        return text
    originals = list(dict.fromkeys(texts))
    if originals:
        batches = analyzer(words).tokenize(map(prepare, originals))
        for body, tokens in zip(originals, batches, strict=True):
            result[body] = Counter(t.form.casefold() for t in tokens
                                   if t.tag in {"NNG","NNP","SL"} and len(t.form)>1
                                   and t.form.casefold() not in stop)
    return result


def ranking(bodies, cfg):
    terms = extract(bodies, cfg)
    total, documents = Counter(), Counter()
    for body in bodies:
        total.update(terms[body])
        documents.update(terms[body].keys())
    return [(word, total[word], documents[word])
            for word in sorted(total, key=lambda w: (-total[w], -documents[w], w))[:50]]
