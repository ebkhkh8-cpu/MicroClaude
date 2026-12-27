"""Writes the int8 .mclm file read by the phone engine."""
import struct
import numpy as np

def q8(f, w):
    w = np.asarray(w, np.float32)
    scale = np.maximum(np.abs(w).max(1), 1e-8) / 127
    f.write(scale.astype("<f4").tobytes())
    f.write(np.clip(np.rint(w / scale[:, None]), -127, 127).astype(np.int8).tobytes())
    f.write(b"\0" * (-w.size % 4))

def export(model, tok, path):
    c = model.cfg
    sd = {k: v.detach().float().numpy() for k, v in model.state_dict().items()}
    with open(path + ".tmp", "wb") as f:
        f.write(b"MCLM" + struct.pack("<7i", 1, c.vocab, c.dim, c.layers, c.heads, c.ffn, c.ctx))
        f.write(struct.pack("<i", len(tok.merges)))
        for a, b in tok.merges: f.write(struct.pack("<2H", a, b))
        q8(f, sd["emb.weight"])
        for i in range(c.layers):
            p = f"blocks.{i}."
            f.write(sd[p + "n1.w"].tobytes())
            for n in "qkvo": q8(f, sd[p + n + ".weight"])
            f.write(sd[p + "n2.w"].tobytes())
            for n in ("w1", "w2", "w3"): q8(f, sd[p + n + ".weight"])
        f.write(sd["norm.w"].tobytes())
    import os; os.replace(path + ".tmp", path)
