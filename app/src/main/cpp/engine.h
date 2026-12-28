// MicroClaude inference engine: int8 weights, float activations, KV cache.
#pragma once
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <functional>
#include <map>
#include <random>
#include <string>
#include <vector>

namespace mc {
enum { BOS = 256, USER = 257, BOT = 258, END = 259, FIRST = 260 };

struct Q { int rows, cols; std::vector<float> s; std::vector<int8_t> w; };

inline void matvec(const Q& m, const float* x, float* y) {
#pragma omp parallel for schedule(static)
    for (int r = 0; r < m.rows; r++) {
        const int8_t* w = &m.w[(size_t)r * m.cols];
        float a = 0;
        for (int c = 0; c < m.cols; c++) a += (float)w[c] * x[c];
        y[r] = a * m.s[r];
    }
}

struct Layer { std::vector<float> n1, n2; Q q, k, v, o, w1, w2, w3; };

struct Params { float temp = 0.7f, topP = 0.9f, penalty = 1.05f; int maxNew = 256, candidates = 1; };

class Model {
public:
    int vocab = 0, dim = 0, layers = 0, heads = 0, ffn = 0, ctx = 0;
    static inline std::atomic<bool> stop{false};

    bool load(const char* path) {
        FILE* f = fopen(path, "rb");
        if (!f) return false;
        ok = true;
        char magic[4]; int h[7], n = 0;
        read(f, magic, 4); read(f, h, sizeof h); read(f, &n, 4);
        if (!ok || memcmp(magic, "MCLM", 4) || h[0] != 1 || n < 0 || n > 65000) { fclose(f); return false; }
        vocab = h[1]; dim = h[2]; layers = h[3]; heads = h[4]; ffn = h[5]; ctx = h[6];
        if (vocab < FIRST + n || vocab > 65536 || dim < 2 || dim > 4096 || heads < 1 || layers < 1 || layers > 128 || ffn < 1 || ffn > 16384 || ctx < 8 || ctx > 8192) { fclose(f); return false; }
        merges.resize(n); table.assign(vocab, ""); rank.clear();
        for (int i = 0; i < 256; i++) table[i] = std::string(1, (char)i);
        for (int i = 0; i < n && ok; i++) {
            uint16_t p[2]; read(f, p, 4);
            if (p[0] >= FIRST + i || p[1] >= FIRST + i) { ok = false; break; }
            rank[{p[0], p[1]}] = i; table[FIRST + i] = table[p[0]] + table[p[1]];
        }
        q8(f, emb, vocab, dim);
        L.assign(layers, Layer());
        for (auto& l : L) {
            vec(f, l.n1, dim);
            q8(f, l.q, dim, dim); q8(f, l.k, dim, dim); q8(f, l.v, dim, dim); q8(f, l.o, dim, dim);
            vec(f, l.n2, dim);
            q8(f, l.w1, ffn, dim); q8(f, l.w2, dim, ffn); q8(f, l.w3, ffn, dim);
        }
        vec(f, last, dim);
        fclose(f);
        return ok;
    }

    std::vector<int> encode(const std::string& s) const {
        std::vector<int> out;
        size_t start = 0;
        for (size_t i = 1; i <= s.size(); i++) {
            if (i < s.size()) {
                int p = cls(s[i - 1]);
                if (p == 0 || cls(s[i]) == p) continue;
            }
            std::vector<int> w;
            for (size_t j = start; j < i; j++) w.push_back((uint8_t)s[j]);
            while (w.size() > 1) {
                int best = 1 << 30; size_t at = 0;
                for (size_t j = 0; j + 1 < w.size(); j++) {
                    auto it = rank.find({w[j], w[j + 1]});
                    if (it != rank.end() && it->second < best) { best = it->second; at = j; }
                }
                if (best == 1 << 30) break;
                int a = w[at], b = w[at + 1];
                for (size_t j = at; j + 1 < w.size(); j++)
                    if (w[j] == a && w[j + 1] == b) { w[j] = FIRST + best; w.erase(w.begin() + j + 1); }
            }
            out.insert(out.end(), w.begin(), w.end());
            start = i;
        }
        return out;
    }

    std::string decode(const std::vector<int>& ids) const {
        std::string s;
        for (int i : ids) s += table[i];
        return s;
    }

    void reset() { K.assign(layers, std::vector<float>((size_t)ctx * dim)); V = K; pos = 0; }

    // Feeds one token; fills logits when requested.
    void forward(int tok, std::vector<float>* logits) {
        std::vector<float> x(dim), y(dim), q(dim), a(dim), h1(ffn), h3(ffn);
        for (int i = 0; i < dim; i++) x[i] = emb.w[(size_t)tok * dim + i] * emb.s[tok];
        int hd = dim / heads;
        for (int li = 0; li < layers; li++) {
            const Layer& l = L[li];
            norm(x, l.n1, y);
            float* k = &K[li][(size_t)pos * dim];
            float* v = &V[li][(size_t)pos * dim];
            matvec(l.q, y.data(), q.data()); matvec(l.k, y.data(), k); matvec(l.v, y.data(), v);
            for (int h = 0; h < heads; h++) {
                rope(&q[h * hd], hd); rope(k + h * hd, hd);
                std::vector<float> s(pos + 1);
                float mx = -1e30f, sum = 0;
                for (int t = 0; t <= pos; t++) {
                    const float* kt = &K[li][(size_t)t * dim + h * hd];
                    float d = 0;
                    for (int i = 0; i < hd; i++) d += q[h * hd + i] * kt[i];
                    s[t] = d / std::sqrt((float)hd); mx = std::max(mx, s[t]);
                }
                for (auto& z : s) { z = std::exp(z - mx); sum += z; }
                for (int i = 0; i < hd; i++) a[h * hd + i] = 0;
                for (int t = 0; t <= pos; t++) {
                    const float* vt = &V[li][(size_t)t * dim + h * hd];
                    for (int i = 0; i < hd; i++) a[h * hd + i] += s[t] / sum * vt[i];
                }
            }
            matvec(l.o, a.data(), y.data());
            for (int i = 0; i < dim; i++) x[i] += y[i];
            norm(x, l.n2, y);
            matvec(l.w1, y.data(), h1.data()); matvec(l.w3, y.data(), h3.data());
            for (int i = 0; i < ffn; i++) h1[i] *= h3[i] / (1 + std::exp(-h1[i]));
            matvec(l.w2, h1.data(), y.data());
            for (int i = 0; i < dim; i++) x[i] += y[i];
        }
        pos++;
        if (logits) { norm(x, last, y); logits->resize(vocab); matvec(emb, y.data(), logits->data()); }
    }

    // turns: user, bot, user, ... (last one is from the user)
    std::vector<int> prompt(const std::vector<std::string>& turns, int room) const {
        std::vector<int> body;
        for (int i = (int)turns.size() - 1; i >= 0; i -= 2) {
            std::vector<int> pair{USER};
            auto u = encode(turns[i]);
            pair.insert(pair.end(), u.begin(), u.end()); pair.push_back(BOT);
            if (i + 1 < (int)turns.size()) {
                auto b = encode(turns[i + 1]);
                pair.insert(pair.end(), b.begin(), b.end()); pair.push_back(END);
            }
            if ((int)(pair.size() + body.size()) + 1 > room) {
                if (body.empty()) {  // one huge message: keep its tail
                    body.assign(pair.end() - (room - 2), pair.end());
                    body.insert(body.begin(), USER);
                }
                break;
            }
            body.insert(body.begin(), pair.begin(), pair.end());
        }
        body.insert(body.begin(), BOS);
        return body;
    }

    void generate(const std::vector<std::string>& turns, Params p, const std::function<void(const std::string&)>& out,
                  const std::function<void(const std::string&)>& note = {}) {
        std::vector<int> ids = prompt(turns, std::max(ctx / 2, ctx - 96));  // room stays for the answer
        int maxNew = std::max(1, std::min(p.maxNew, ctx - (int)ids.size()));
        reset();
        std::vector<float> first;
        for (size_t i = 0; i < ids.size() && !stop; i++) forward(ids[i], i + 1 == ids.size() ? &first : nullptr);
        if (first.empty()) return;
        std::mt19937 rng(std::random_device{}());
        int count = std::max(1, std::min(p.candidates, 8));
        std::vector<Candidate> all;
        for (int c = 0; c < count && !stop; c++) {
            Params q = p;
            // several drafts: one careful, the rest more varied
            if (count > 1) q.temp = c == 0 ? 0.f : std::max(p.temp, 0.3f + 0.1f * c);
            pos = (int)ids.size();  // the prompt stays in the cache
            all.push_back(draft(first, q, maxNew, rng, count == 1 ? &out : nullptr));
        }
        if (count == 1 || all.empty()) return;
        // Prefer answers that are likely for THIS question, not likely after any question.
        size_t best = 0;
        float top = -1e30f;
        for (size_t i = 0; i < all.size(); i++) {
            const Candidate& a = all[i];
            if (a.tokens.empty()) continue;
            float any = stop ? 0 : unprompted(a);
            float score = (a.logp - 0.5f * any) / a.steps - 2 * repeated(a.tokens);
            if (score > top) { top = score; best = i; }
            char head[64];
            snprintf(head, sizeof head, "Вариант %d (оценка %.2f): ", (int)i + 1, score);
            if (note) note(head + a.text);
        }
        if (note) note("Выбран вариант " + std::to_string(best + 1));
        out(all[best].text);
    }

private:
    struct Candidate { std::vector<int> tokens; std::string text; float logp = 0; int steps = 0; bool ended = false; };

    static float logprob(const std::vector<float>& lg, int t) {
        float mx = *std::max_element(lg.begin(), lg.end());
        double sum = 0;
        for (float v : lg) sum += std::exp(v - mx);
        return lg[t] - mx - (float)std::log(sum);
    }

    Candidate draft(std::vector<float> lg, const Params& p, int maxNew, std::mt19937& rng,
                    const std::function<void(const std::string&)>* out) {
        Candidate c;
        std::string pending;
        for (int n = 0; n < maxNew && !stop; n++) {
            Params now = p;
            size_t fences = 0;  // inside a code block repeats are normal, so they are not punished
            for (size_t at = 0; (at = c.text.find("```", at)) != std::string::npos; at += 3) fences++;
            if (fences % 2) now.penalty = 1;
            int t = sample(lg, c.tokens, now, rng);
            bool end = t == END || t == USER || t == BOS;
            c.logp += logprob(lg, t); c.steps++;
            if (end) { c.ended = true; break; }
            c.tokens.push_back(t); pending += table[t];
            size_t done = complete(pending);
            if (done) {
                std::string piece = pending.substr(0, done);
                c.text += piece; pending.erase(0, done);
                if (out) (*out)(piece);
            }
            if (pos >= ctx) break;
            forward(t, &lg);
        }
        return c;
    }

    // Log-probability of the same answer after an empty question.
    float unprompted(const Candidate& c) {
        pos = 0;
        std::vector<float> lg;
        forward(BOS, nullptr); forward(USER, nullptr); forward(BOT, &lg);
        float sum = 0;
        for (size_t i = 0; i < c.tokens.size() && !stop; i++) {
            sum += logprob(lg, c.tokens[i]);
            if (pos >= ctx) return sum;
            forward(c.tokens[i], &lg);
        }
        if (c.ended && !stop) sum += logprob(lg, END);
        return sum;
    }

    // Share of 4-token runs that occur more than once: catches loops.
    static float repeated(const std::vector<int>& t) {
        if (t.size() < 8) return 0;
        std::map<std::vector<int>, int> seen;
        int again = 0;
        for (size_t i = 0; i + 4 <= t.size(); i++)
            if (seen[std::vector<int>(t.begin() + i, t.begin() + i + 4)]++) again++;
        return (float)again / (t.size() - 3);
    }

    bool ok = true;
    int pos = 0;
    Q emb;
    std::vector<Layer> L;
    std::vector<float> last;
    std::vector<std::pair<uint16_t, uint16_t>> merges;
    std::map<std::pair<int, int>, int> rank;
    std::vector<std::string> table;
    std::vector<std::vector<float>> K, V;

    void read(FILE* f, void* p, size_t n) { if (ok && fread(p, 1, n, f) != n) ok = false; }
    void vec(FILE* f, std::vector<float>& v, int n) { v.resize(n); read(f, v.data(), n * 4); }
    void q8(FILE* f, Q& q, int r, int c) {
        if (!ok) return;
        q.rows = r; q.cols = c; vec(f, q.s, r);
        size_t n = (size_t)r * c;
        q.w.resize(n); read(f, q.w.data(), n);
        char pad[4]; read(f, pad, (4 - n % 4) % 4);
    }
    static int cls(char ch) {
        uint8_t b = ch;
        if (b == 32 || b == 9 || b == 10 || b == 13) return 0;
        if (b >= 128 || (b >= '0' && b <= '9') || (b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z')) return 1;
        return 2;
    }
    static void norm(const std::vector<float>& x, const std::vector<float>& w, std::vector<float>& y) {
        float m = 0;
        for (float v : x) m += v * v;
        float r = 1 / std::sqrt(m / x.size() + 1e-5f);
        for (size_t i = 0; i < x.size(); i++) y[i] = x[i] * r * w[i];
    }
    void rope(float* x, int d) const {
        for (int i = 0; i + 1 < d; i += 2) {
            float a = pos / std::pow(10000.f, (float)i / d), c = std::cos(a), s = std::sin(a), u = x[i], v = x[i + 1];
            x[i] = u * c - v * s; x[i + 1] = u * s + v * c;
        }
    }
    int sample(std::vector<float> lg, const std::vector<int>& made, const Params& p, std::mt19937& rng) const {
        size_t from = made.size() > 64 ? made.size() - 64 : 0;
        std::vector<char> seen(vocab, 0);
        for (size_t i = from; i < made.size(); i++) seen[made[i]] = 1;
        for (int i = 0; i < vocab; i++) if (seen[i]) lg[i] = lg[i] > 0 ? lg[i] / p.penalty : lg[i] * p.penalty;
        int best = (int)(std::max_element(lg.begin(), lg.end()) - lg.begin());
        if (p.temp < 0.05f) return best;
        float mx = lg[best], sum = 0;
        std::vector<std::pair<float, int>> pr(vocab);
        for (int i = 0; i < vocab; i++) { float e = std::exp((lg[i] - mx) / p.temp); pr[i] = {e, i}; sum += e; }
        std::sort(pr.rbegin(), pr.rend());
        float acc = 0; int n = 0;
        while (n < vocab && acc < p.topP * sum) acc += pr[n++].first;
        if (n == 0) return best;
        float r = std::uniform_real_distribution<float>(0, acc)(rng);
        for (int i = 0; i < n; i++) if ((r -= pr[i].first) <= 0) return pr[i].second;
        return pr[n - 1].second;
    }
    // Length of the prefix that does not end inside a UTF-8 character.
    static size_t complete(const std::string& s) {
        size_t n = s.size(), i = n;
        while (i > 0 && n - i < 4) {
            uint8_t b = s[--i];
            if ((b & 0xC0) != 0x80) {
                size_t len = b >= 0xF0 ? 4 : b >= 0xE0 ? 3 : b >= 0xC0 ? 2 : 1;
                return i + len <= n ? n : i;
            }
        }
        return n;
    }
};
}  // namespace mc
