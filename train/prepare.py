"""Downloads open datasets, trains the tokenizer, writes pretrain.bin and chat.bin."""
import json, os, random, itertools
import numpy as np
from datasets import load_dataset
from tokenizer import Tokenizer, BOS, USER, BOT, END

HERE = os.path.dirname(os.path.abspath(__file__))
N_WIKI = int(os.environ.get("N_WIKI", 25000))
N_STORY = int(os.environ.get("N_STORY", 60000))

def stream(n, *a, field="text"):
    for r in itertools.islice(load_dataset(*a, split="train", streaming=True), n):
        yield r[field][:4000]

def dialogs():
    by = {}
    ds = load_dataset("OpenAssistant/oasst2", split="train")
    for r in ds: by[r["message_id"]] = r
    for r in ds:
        if r["role"] != "assistant" or r["lang"] not in ("ru", "en") or r["rank"] not in (0, None): continue
        path, m = [], r
        while m:
            path.append(m["text"]); m = by.get(m["parent_id"])
        path = path[::-1]
        yield list(zip(path[0::2], path[1::2]))
    for r in load_dataset("databricks/databricks-dolly-15k", split="train"):
        yield [((r["instruction"] + "\n" + r["context"]).strip(), r["response"])]
    for r in load_dataset("iamtarun/python_code_instructions_18k_alpaca", split="train"):
        q = (r["instruction"] + "\n" + r["input"]).strip()
        yield [(q, "```python\n" + r["output"] + "\n```")]

def main():
    random.seed(1)
    texts = list(stream(N_WIKI, "wikimedia/wikipedia", "20231101.ru")) + list(stream(N_STORY, "roneneldan/TinyStories"))
    chats = list(dialogs())
    own = [[tuple(json.loads(l))] for l in open(f"{HERE}/identity.jsonl", encoding="utf-8") if l.strip()]
    base = []
    for name in sorted(os.listdir(f"{HERE}/../data/dialogs")):
        if ".jsonl" not in name: continue
        for line in open(f"{HERE}/../data/dialogs/{name}", encoding="utf-8"):
            m = json.loads(line)["messages"]
            base.append([(u["content"], a["content"]) for u, a in zip(m[::2], m[1::2])])
    print(len(base), "project dialogs")
    chats += base * 4 + own * 100
    random.shuffle(texts); random.shuffle(chats)
    sample = texts[:8000] + [t for c in chats[:12000] for p in c for t in p]
    tok = Tokenizer.train(sample)
    tok.save("tokenizer.json")
    with open("pretrain.bin", "wb") as f:
        for t in texts:
            np.array([BOS] + tok.encode(t) + [END], np.uint16).tofile(f)
    with open("chat.bin", "wb") as f:
        for c in chats:
            ids = [BOS]
            for u, a in c: ids += [USER] + tok.encode(u) + [BOT] + tok.encode(a) + [END]
            if len(ids) <= 1024: np.array(ids, np.uint16).tofile(f)

if __name__ == "__main__":
    main()
