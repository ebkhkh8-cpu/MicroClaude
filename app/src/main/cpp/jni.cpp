#include <jni.h>
#include "engine.h"

static mc::Model* model = nullptr;

static std::string bytes(JNIEnv* e, jbyteArray a) {
    std::string s(e->GetArrayLength(a), 0);
    if (!s.empty()) e->GetByteArrayRegion(a, 0, s.size(), (jbyte*)&s[0]);
    return s;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_app_microclaude_Engine_load(JNIEnv* e, jclass, jstring path) {
    delete model;
    model = new mc::Model();
    const char* p = e->GetStringUTFChars(path, nullptr);
    bool ok = model->load(p);
    e->ReleaseStringUTFChars(path, p);
    if (!ok) { delete model; model = nullptr; }
    return ok;
}

extern "C" JNIEXPORT void JNICALL
Java_app_microclaude_Engine_stop(JNIEnv*, jclass) { mc::Model::stop = true; }

extern "C" JNIEXPORT void JNICALL
Java_app_microclaude_Engine_resume(JNIEnv*, jclass) { mc::Model::stop = false; }

extern "C" JNIEXPORT void JNICALL
Java_app_microclaude_Engine_generate(JNIEnv* e, jclass, jobjectArray turns, jfloat temp, jfloat topP, jint maxNew, jint candidates, jobject sink) {
    if (!model) return;
    std::vector<std::string> t;
    for (int i = 0; i < e->GetArrayLength(turns); i++) {
        auto a = (jbyteArray)e->GetObjectArrayElement(turns, i);
        t.push_back(bytes(e, a));
        e->DeleteLocalRef(a);
    }
    jmethodID on = e->GetMethodID(e->GetObjectClass(sink), "piece", "([B)V");
    jmethodID log = e->GetMethodID(e->GetObjectClass(sink), "note", "([B)V");
    mc::Params p; p.temp = temp; p.topP = topP; p.maxNew = maxNew; p.candidates = candidates;
    auto send = [&](jmethodID to, const std::string& s) {
        jbyteArray a = e->NewByteArray(s.size());
        e->SetByteArrayRegion(a, 0, s.size(), (const jbyte*)s.data());
        e->CallVoidMethod(sink, to, a);
        e->DeleteLocalRef(a);
    };
    model->generate(t, p, [&](const std::string& s) { send(on, s); },
                    [&](const std::string& s) { send(log, s); });
}
