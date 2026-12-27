"""PyTorch model -> .mclm -> C++ engine must give the same logits."""
import os, subprocess, sys
import numpy as np, torch
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, root + "/train")
from model import LM, Cfg
from tokenizer import Tokenizer
from export import export
torch.manual_seed(0)
tok = Tokenizer.train(["привет мир hello world\n"] * 3, 300)
m = LM(Cfg(64, 2, 4, 96, 300, 64))
export(m, tok, "/tmp/t.mclm")
with torch.no_grad():  # apply the same int8 rounding as the exporter
    for p in m.parameters():
        if p.ndim == 2:
            s = p.abs().amax(1, keepdim=True) / 127
            p.copy_(torch.round(p / s) * s)
ids = tok.encode("привет hello")
with torch.no_grad(): ref = m(torch.tensor([ids]))[0, -1].numpy()
subprocess.run(["g++", "-std=c++17", "-O2", root + "/tests/run.cpp", "-o", "/tmp/mcrun"], check=True)
o = subprocess.run(["/tmp/mcrun", "/tmp/t.mclm", "привет hello"], capture_output=True, text=True, check=True).stdout.split("\n")
err = np.abs(np.array(o[1].split(), float) - ref).max()
print("torch vs engine", err)
assert err < 1e-2
