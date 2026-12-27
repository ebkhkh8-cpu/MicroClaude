"""Byte-level BPE. The C++ engine implements exactly the same rules."""
import heapq, json
from collections import Counter, defaultdict

BOS, USER, BOT, END = 256, 257, 258, 259
FIRST = 260

def _cls(b):
    if b in (32, 9, 10, 13): return 0
    if b >= 128 or 48 <= b <= 57 or 65 <= b <= 90 or 97 <= b <= 122: return 1
    return 2

def chunks(data: bytes):
    start = 0
    for i in range(1, len(data)):
        p = _cls(data[i - 1])
        if p != 0 and _cls(data[i]) != p:
            yield data[start:i]; start = i
    if data: yield data[start:]

def _merge(seq, a, b, new):
    out, i = [], 0
    while i < len(seq):
        if i + 1 < len(seq) and seq[i] == a and seq[i + 1] == b:
            out.append(new); i += 2
        else:
            out.append(seq[i]); i += 1
    return out

class Tokenizer:
    def __init__(s, merges):
        s.merges = [tuple(m) for m in merges]
        s.rank = {m: i for i, m in enumerate(s.merges)}
        s.cache = {}

    @classmethod
    def train(cls, texts, vocab=8192):
        freq = Counter()
        for t in texts:
            freq.update(chunks(t.encode("utf-8")))
        words = [list(w) for w in freq]; cnt = list(freq.values())
        pairs, where = Counter(), defaultdict(set)
        for i, w in enumerate(words):
            for p in zip(w, w[1:]):
                pairs[p] += cnt[i]; where[p].add(i)
        heap = [(-c, p) for p, c in pairs.items()]; heapq.heapify(heap)
        merges = []
        while heap and len(merges) < vocab - FIRST:
            c, p = heapq.heappop(heap)
            if pairs[p] != -c:
                if pairs[p] > 0: heapq.heappush(heap, (-pairs[p], p))
                continue
            new = FIRST + len(merges); merges.append(p); changed = set()
            for i in list(where[p]):
                old = words[i]; w = _merge(old, *p, new)
                for q in zip(old, old[1:]): pairs[q] -= cnt[i]; changed.add(q)
                for q in zip(w, w[1:]): pairs[q] += cnt[i]; where[q].add(i); changed.add(q)
                words[i] = w
            for q in changed:
                if pairs[q] > 0: heapq.heappush(heap, (-pairs[q], q))
        return cls(merges)

    def _word(s, w):
        r = s.cache.get(w)
        if r is None:
            r = list(w)
            while len(r) > 1:
                best = min(zip(r, r[1:]), key=lambda p: s.rank.get(p, 1 << 30))
                if best not in s.rank: break
                r = _merge(r, *best, FIRST + s.rank[best])
            if len(s.cache) < 500_000: s.cache[w] = r
        return r

    def encode(s, text):
        return [i for w in chunks(text.encode("utf-8")) for i in s._word(w)]

    def decode(s, ids):
        table = [bytes([i]) for i in range(256)] + [b""] * 4
        for a, b in s.merges: table.append(table[a] + table[b])
        return b"".join(table[i] for i in ids).decode("utf-8", "replace")

    def save(s, path): json.dump(s.merges, open(path, "w"))
    @classmethod
    def load(cls, path): return cls(json.load(open(path)))
