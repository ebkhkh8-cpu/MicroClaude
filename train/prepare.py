"""Downloads open datasets, trains the tokenizer, writes pretrain.bin and chat.bin."""
import json, os, random, itertools
import numpy as np
from collections import Counter
from datasets import load_dataset
import synth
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

FOLLOW = ["сделай это", "сделай то что я хочу", "сделай как я написал", "ну давай делай", "сделай так"]

def vary(q):
    """The same question the way people actually type it."""
    v = q
    if random.random() < 0.5: v = v.lower()
    if random.random() < 0.6: v = v.rstrip("?!. ")
    if random.random() < 0.3: v = v.replace("ё", "е")
    if random.random() < 0.3 and len(v) > 5 and "`" not in v:  # typos: skipped, swapped or wrong letter
        i = random.randrange(1, len(v) - 2)
        v = random.choice([v[:i] + v[i+1:], v[:i] + v[i+1] + v[i] + v[i+2:], v[:i] + random.choice("аоеиьтн") + v[i+1:]])
    if random.random() < 0.15: v = random.choice(["слушай, ", "а ", "бро ", "пж "]) + v
    return v

def project_chats():
    seen, out = Counter(), []
    folder = f"{HERE}/../data/dialogs"
    for name in sorted(os.listdir(folder)):
        if ".jsonl" not in name: continue
        for line in open(f"{folder}/{name}", encoding="utf-8"):
            m = json.loads(line)["messages"]
            turns = [(u["content"], a["content"]) for u, a in zip(m[::2], m[1::2])]
            # the same answer many times gets memorised and then given to any question
            if all(seen[a] >= 8 for _, a in turns): continue
            seen.update(a for _, a in turns)
            out.append(turns)
    return out

def build_chats():
    chats = list(dialogs())
    own = [tuple(json.loads(l)) for l in open(f"{HERE}/identity.jsonl", encoding="utf-8") if l.strip()]
    base = project_chats()
    print(len(base), "project dialogs after removing repeats")
    for _ in range(3):
        chats += [[(vary(q), a) for q, a in c] for c in base]
    for _ in range(4):  # more than this and the greeting becomes the answer to everything
        chats += [[(vary(q), a)] for q, a in own]
    # "I want X" + "do it", joined the same way the app joins them
    single = [c[0] for c in chats if len(c) == 1 and len(c[0][0]) < 200]
    for q, a in random.sample(single, min(6000, len(single))):
        chats.append([(q + "\n" + random.choice(FOLLOW), a)])
    chats += synth.examples()
    random.shuffle(chats)
    return chats

def role(chats, name):
    """Each model gets its own speciality plus a bit of the rest, so nothing is forgotten."""
    if name == "micro": return chats  # the all-rounder
    def big(c): return any(len(a) > 250 or "```" in a for _, a in c)
    long_ = [c for c in chats if big(c)]
    short = [c for c in chats if not big(c)]
    main, rest = (short, long_) if name == "nano" else (long_, short)
    out = main + random.sample(rest, min(len(rest), len(main) // (6 if name == "nano" else 3)))
    random.shuffle(out)
    print(name, "examples:", len(out), "of them speciality:", len(main))
    return out

def write_chats(tok, chats):
    for name in ("nano", "micro", "mini"):
        write_bin(f"chat-{name}.bin", tok, role(chats, name))

def write_bin(path, tok, chats):
    with open(path, "wb") as f:
        for c in chats:
            ids = [BOS]
            for u, a in c: ids += [USER] + tok.encode(u) + [BOT] + tok.encode(a) + [END]
            if len(ids) <= 1024: np.array(ids, np.uint16).tofile(f)

def main():
    random.seed(1)
    if os.environ.get("CHAT_ONLY"):  # keep the tokenizer, so checkpoints stay valid
        write_chats(Tokenizer.load("tokenizer.json"), build_chats())
        return
    texts = list(stream(N_WIKI, "wikimedia/wikipedia", "20231101.ru")) + list(stream(N_STORY, "roneneldan/TinyStories"))
    chats = build_chats()
    random.shuffle(texts)
    sample = texts[:8000] + [t for c in chats[:12000] for p in c for t in p]
    tok = Tokenizer.train(sample)
    tok.save("tokenizer.json")
    with open("pretrain.bin", "wb") as f:
        for t in texts:
            np.array([BOS] + tok.encode(t) + [END], np.uint16).tofile(f)
    write_chats(tok, chats)

if __name__ == "__main__":
    main()
