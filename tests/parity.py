"""The C++ engine must agree with a numpy reference on a tiny random model."""
import os, subprocess, sys, types
import numpy as np
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, root + "/train")
from tokenizer import Tokenizer
from export import export
rng = np.random.default_rng(0)
D, L, H, F, V = 16, 2, 2, 24, 300
tok = Tokenizer.train(["привет мир hello world def add(a, b): return a + b\n"] * 3, V)
class T:
    def __init__(s, a): s.a = a
    def detach(s): return s
    def float(s): return s
    def numpy(s): return s.a
w = lambda *s: (rng.standard_normal(s) * 0.3).astype(np.float32)
sd = {"emb.weight": w(V, D), "norm.w": w(D) + 1}
for i in range(L):
    p = f"blocks.{i}."
    sd[p+"n1.w"] = w(D) + 1; sd[p+"n2.w"] = w(D) + 1
    for n in "qkvo": sd[p+n+".weight"] = w(D, D)
    sd[p+"w1.weight"] = w(F, D); sd[p+"w2.weight"] = w(D, F); sd[p+"w3.weight"] = w(F, D)
model = types.SimpleNamespace(cfg=types.SimpleNamespace(vocab=V, dim=D, layers=L, heads=H, ffn=F, ctx=64),
                              state_dict=lambda: {k: T(v) for k, v in sd.items()})
export(model, tok, "/tmp/tiny.mclm")
def dq(m):  # same rounding as the exporter
    s = np.abs(m).max(1, keepdims=True) / 127
    return np.rint(m / s) * s
q = {k: dq(v) if v.ndim == 2 else v for k, v in sd.items()}
norm = lambda x, g: x / np.sqrt((x * x).mean(-1, keepdims=True) + 1e-5) * g
def rope(x):
    n, d = x.shape
    a = np.outer(np.arange(n), 1 / 10000 ** (np.arange(0, d, 2) / d))
    y = x.copy()
    y[:, 0::2] = x[:, 0::2]*np.cos(a) - x[:, 1::2]*np.sin(a)
    y[:, 1::2] = x[:, 0::2]*np.sin(a) + x[:, 1::2]*np.cos(a)
    return y
text = "привет hello def add(a)"
ids = tok.encode(text)
x = q["emb.weight"][ids]
for i in range(L):
    p = f"blocks.{i}."
    y = norm(x, q[p+"n1.w"])
    Q, K, Vv = (y @ q[p+n+".weight"].T for n in "qkv")
    out = []
    for h in range(H):
        s = slice(h*D//H, (h+1)*D//H)
        a = rope(Q[:, s]) @ rope(K[:, s]).T / np.sqrt(D/H)
        a[np.triu_indices(len(ids), 1)] = -1e30
        a = np.exp(a - a.max(1, keepdims=True)); a /= a.sum(1, keepdims=True)
        out.append(a @ Vv[:, s])
    x = x + np.concatenate(out, 1) @ q[p+"o.weight"].T
    y = norm(x, q[p+"n2.w"])
    g = y @ q[p+"w1.weight"].T
    x = x + (g / (1 + np.exp(-g)) * (y @ q[p+"w3.weight"].T)) @ q[p+"w2.weight"].T
ref = norm(x, q["norm.w"])[-1] @ q["emb.weight"].T
subprocess.run(["g++", "-std=c++17", "-O2", "-fsanitize=address,undefined", "-Wall", root+"/tests/run.cpp", "-o", "/tmp/mcrun"], check=True)
o = subprocess.run(["/tmp/mcrun", "/tmp/tiny.mclm", text], capture_output=True, text=True, check=True).stdout.split("\n")
assert [int(t) for t in o[0].split()] == ids, "tokenizer mismatch"
got = np.array([float(t) for t in o[1].split()])
err = np.abs(got - ref).max()
print("max logit error", err, "tokens", len(ids), "OK" if err < 1e-2 else "FAIL")
assert err < 1e-2
