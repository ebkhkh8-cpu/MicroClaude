#include "../app/src/main/cpp/engine.h"
int main(int, char** v) {
    mc::Model m;
    if (!m.load(v[1])) return 1;
    auto ids = m.encode(v[2]);
    for (int i : ids) printf("%d ", i);
    printf("\n");
    std::string back = m.decode(ids);
    if (back != v[2]) { fprintf(stderr, "round-trip mismatch\n"); return 2; }
    m.reset();
    std::vector<float> lg;
    for (int i : ids) m.forward(i, &lg);
    for (float x : lg) printf("%f ", x);
    printf("\n");
    m.generate({v[2]}, mc::Params(), [](const std::string&) {});
}
