"""Builds the small offline encyclopedia bundled into the APK."""
import json, re, sys
import pyarrow.parquet as pq
from huggingface_hub import hf_hub_download, list_repo_files

def clean(text):
    text = text.split("\n")[0].replace("\u0301", "")
    for _ in range(3):  # brackets, innermost first: pronunciation, foreign names, footnotes
        text = re.sub(r"\s*(\([^()]*\)|\[[^\[\]]*\])", "", text)
    text = re.sub(r"\s+([,.;:])", r"\1", text).strip()
    if len(text) > 350:
        cut = text[:350]
        end = max(cut.rfind(". "), 0)
        text = cut[:end + 1] if end > 80 else cut.rsplit(" ", 1)[0] + "…"
    return text

first = sorted(f for f in list_repo_files("wikimedia/wikipedia", repo_type="dataset") if f.startswith("20231101.ru/"))[0]
path = hf_hub_download("wikimedia/wikipedia", first, repo_type="dataset")
rows = []
for batch in pq.ParquetFile(path).iter_batches(batch_size=1000, columns=["title", "text"]):
    for title, text in zip(batch["title"].to_pylist(), batch["text"].to_pylist()):
        t = clean(text)
        if len(t) > 40 and len(rows) < 6000:
            rows.append([title, t])
    if len(rows) >= 6000:
        break
assert len(rows) > 1000
with open(sys.argv[1], "w", encoding="utf-8") as f:
    f.write("window.WIKI=" + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + ";")
print(len(rows), "articles")
