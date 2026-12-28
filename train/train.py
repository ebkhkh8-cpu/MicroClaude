"""Time-boxed, resumable CPU training. Each run continues the last checkpoint."""
import argparse, math, os, time
import numpy as np, torch, torch.nn.functional as F
from model import LM, CONFIGS
from tokenizer import Tokenizer, BOS, USER, BOT, END
from export import export

def batch(data, B, T):
    ix = np.random.randint(0, len(data) - T - 1, B)
    return torch.from_numpy(np.stack([data[i:i + T + 1] for i in ix]).astype(np.int64))

def reply_only(seq):
    """For chats, learn only the assistant's part."""
    mask = torch.zeros_like(seq, dtype=torch.bool)
    for r, row in enumerate(seq.tolist()):
        on = False
        for i, t in enumerate(row):
            mask[r, i] = on
            if t == BOT: on = True
            elif t in (END, USER, BOS): on = False
    return mask

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", choices=CONFIGS, required=True)
    p.add_argument("--minutes", type=float, default=300)
    p.add_argument("--batch", type=int, default=6)
    p.add_argument("--seq", type=int, default=384)
    a = p.parse_args()
    torch.set_num_threads(os.cpu_count())
    tok = Tokenizer.load("tokenizer.json")
    pre = np.memmap("pretrain.bin", np.uint16, "r")
    chat = np.memmap(f"chat-{a.model}.bin", np.uint16, "r")
    model = LM(CONFIGS[a.model])
    opt = torch.optim.AdamW(model.parameters(), lr=6e-4, betas=(0.9, 0.95), weight_decay=0.05)
    step, seen, ck = 0, 0, f"{a.model}.pt"
    if os.path.exists(ck):
        s = torch.load(ck, map_location="cpu")
        model.load_state_dict(s["model"]); opt.load_state_dict(s["opt"]); step, seen = s["step"], s["seen"]
    print(f"{a.model}: {sum(x.numel() for x in model.parameters())/1e6:.1f}M params, step {step}, {seen/1e6:.1f}M tokens seen")

    def save():
        torch.save({"model": model.state_dict(), "opt": opt.state_dict(), "step": step, "seen": seen}, ck)
        export(model, tok, f"{a.model}.mclm")

    start = last = time.time()
    while time.time() - start < a.minutes * 60:
        is_chat = step % 2 == 1
        seq = batch(chat if is_chat else pre, a.batch, a.seq)
        x, y = seq[:, :-1], seq[:, 1:].clone()
        if is_chat: y[~reply_only(seq)[:, 1:]] = -100
        lr = 6e-4 * min(1, (step + 1) / 200) * max(0.2, 0.5 * (1 + math.cos(math.pi * min(1, seen / 2e9))))
        for g in opt.param_groups: g["lr"] = lr
        loss = F.cross_entropy(model(x).flatten(0, 1), y.flatten(), ignore_index=-100)
        if torch.isfinite(loss):
            opt.zero_grad(set_to_none=True); loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0); opt.step()
        step += 1; seen += x.numel()
        if step % 50 == 0:
            print(f"step {step} loss {loss.item():.3f} tokens {seen/1e6:.2f}M {seen/(time.time()-start):.0f}+", flush=True)
        if time.time() - last > 1800: save(); last = time.time()
    save()
    ids = [BOS, USER] + tok.encode("Привет! Кто ты?") + [BOT]
    with torch.no_grad():
        for _ in range(60):
            n = int(model(torch.tensor([ids]))[0, -1].argmax())
            if n == END: break
            ids.append(n)
    print("SAMPLE:", tok.decode(ids))

if __name__ == "__main__":
    main()
