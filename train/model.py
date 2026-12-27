"""Own transformer: RMSNorm, RoPE, SwiGLU, tied embeddings."""
from dataclasses import dataclass
import torch, torch.nn as nn, torch.nn.functional as F

@dataclass
class Cfg:
    dim: int; layers: int; heads: int; ffn: int
    vocab: int = 8192; ctx: int = 384

CONFIGS = {
    "nano":  Cfg(512, 8, 8, 1408),    # ~30M
    "micro": Cfg(640, 10, 10, 2048),  # ~60M
    "mini":  Cfg(768, 16, 12, 2048),  # ~120M
}

class Norm(nn.Module):
    def __init__(s, d):
        super().__init__(); s.w = nn.Parameter(torch.ones(d))
    def forward(s, x):
        return x * torch.rsqrt(x.pow(2).mean(-1, keepdim=True) + 1e-5) * s.w

def rope(x, pos):
    d = x.shape[-1]
    f = 1.0 / (10000 ** (torch.arange(0, d, 2).float() / d))
    a = torch.outer(pos.float(), f)
    c, s = a.cos(), a.sin()
    u, v = x[..., 0::2], x[..., 1::2]
    return torch.stack((u * c - v * s, u * s + v * c), -1).flatten(-2)

class Block(nn.Module):
    def __init__(s, c):
        super().__init__()
        s.h = c.heads
        s.n1, s.n2 = Norm(c.dim), Norm(c.dim)
        lin = lambda i, o: nn.Linear(i, o, bias=False)
        s.q, s.k, s.v, s.o = (lin(c.dim, c.dim) for _ in range(4))
        s.w1, s.w2, s.w3 = lin(c.dim, c.ffn), lin(c.ffn, c.dim), lin(c.dim, c.ffn)
    def forward(s, x):
        B, T, D = x.shape
        y = s.n1(x)
        q, k, v = (m(y).view(B, T, s.h, -1).transpose(1, 2) for m in (s.q, s.k, s.v))
        pos = torch.arange(T)
        a = F.scaled_dot_product_attention(rope(q, pos), rope(k, pos), v, is_causal=True)
        x = x + s.o(a.transpose(1, 2).reshape(B, T, D))
        y = s.n2(x)
        return x + s.w2(F.silu(s.w1(y)) * s.w3(y))

class LM(nn.Module):
    def __init__(s, c):
        super().__init__()
        s.cfg = c
        s.emb = nn.Embedding(c.vocab, c.dim)
        s.blocks = nn.ModuleList(Block(c) for _ in range(c.layers))
        s.norm = Norm(c.dim)
        s.apply(s._init)
        for b in s.blocks:
            for m in (b.o, b.w2):
                nn.init.normal_(m.weight, std=0.02 / (2 * c.layers) ** 0.5)
    def _init(s, m):
        if isinstance(m, (nn.Linear, nn.Embedding)):
            nn.init.normal_(m.weight, std=0.02)
    def forward(s, idx):
        x = s.emb(idx)
        for b in s.blocks:
            x = b(x)
        return F.linear(s.norm(x), s.emb.weight)
