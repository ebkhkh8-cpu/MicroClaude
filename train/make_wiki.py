"""Builds the offline encyclopedia bundled into the APK (first paragraphs of Russian Wikipedia)."""
import itertools, json, sys
from datasets import load_dataset
rows = []
for r in itertools.islice(load_dataset("wikimedia/wikipedia", "20231101.ru", split="train", streaming=True), 30000):
    text = r["text"].split("\n")[0]
    if len(text) > 500:
        text = text[:500].rsplit(" ", 1)[0] + "…"
    if len(text) > 40:
        rows.append([r["title"], text])
assert len(rows) > 10000
with open(sys.argv[1], "w", encoding="utf-8") as f:
    f.write("window.WIKI=" + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + ";")
print(len(rows), "articles")
