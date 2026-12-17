"""Generate aggregate word counts from local UTF-8 text files named by Bugs ID."""
from collections import Counter
import json
from pathlib import Path

TRACKS = dict(zip(["스탠드업", "소파 여행자", "귤꽃", "아프리카로", "강물",
                   "말라위 호수의 아침", "오마가리", "오로라 체이서", "기차 소리",
                   "릴리", "자정가", "Oasis (feat. ZOZNO)"],
                  [33724755, *range(32563116, 32563126), 33299915], strict=True))
OUTPUT = Path(__file__).with_name("lyrics-stats.json")


def count_words(kiwi, text):
    categories = {"명사": Counter(), "동사": Counter(), "형용사": Counter(), "외국어": Counter()}
    for token in kiwi.tokenize(text):
        tag, word = token.tag.split("-")[0], token.form.casefold()
        if tag in {"NNG", "NNP"}:
            categories["명사"][word] += 1
        elif tag in {"VV", "VA"}:
            categories["동사" if tag == "VV" else "형용사"][word + "다"] += 1
        elif tag == "SL":
            categories["외국어"][word] += 1
    return {category: dict(sorted(counts.items())) for category, counts in categories.items()}


def generate(folder):
    from kiwipiepy import Kiwi
    kiwi = Kiwi(num_workers=1, integrate_allomorph=True)
    kiwi.add_user_word("귤꽃", "NNG")
    kiwi.add_user_word("오마가리", "NNP")
    kiwi.add_user_word("릴리", "NNP")
    stats = {}
    for title, track in TRACKS.items():
        text = (folder / f"{track}.txt").read_text(encoding="utf-8-sig")
        if not text.strip():
            raise ValueError(title)
        stats[title] = {"id": track, "counts": count_words(kiwi, text)}
    OUTPUT.write_text(json.dumps(stats, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")


if __name__ == "__main__":
    generate(Path("data/lyrics"))
