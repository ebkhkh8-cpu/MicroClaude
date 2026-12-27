package app.microclaude;

public final class Engine {
    static { System.loadLibrary("microclaude"); }
    public interface Sink { void piece(byte[] utf8); void note(byte[] utf8); }
    static native boolean load(String path);
    static native void generate(byte[][] turns, float temp, float topP, int maxNew, int candidates, Sink sink);
    static native void stop();
    static native void resume();
}
