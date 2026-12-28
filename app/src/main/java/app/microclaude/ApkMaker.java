package app.microclaude;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import com.android.apksig.ApkSigner;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.Collections;
import java.util.zip.*;

/** Turns the bundled template APK into a signed game APK, entirely on the phone. */
final class ApkMaker {
    private static final String PACKAGE = "app.microgame.g0000000000";
    private static final String LABEL = "MicroGameTitle__________";

    static File build(Context c, String name, String html) throws Exception {
        File unsigned = new File(c.getCacheDir(), "game-unsigned.apk"), signed = new File(c.getCacheDir(), "game.apk");
        // same length as the placeholders, so the binary manifest keeps its layout
        String id = "app.microgame.g" + String.format("%010d", (name.hashCode() & 0xffffffffL));
        String label = (name + "                        ").substring(0, LABEL.length());
        Counter count = new Counter(new FileOutputStream(unsigned));
        try (ZipInputStream in = new ZipInputStream(c.getAssets().open("player.apk")); ZipOutputStream out = new ZipOutputStream(count)) {
            for (ZipEntry e; (e = in.getNextEntry()) != null; ) {
                String n = e.getName();
                if (n.startsWith("META-INF/") || n.startsWith("assets/")) continue;
                byte[] data = read(in);
                if (n.equals("AndroidManifest.xml")) {
                    if (!replace(data, PACKAGE, id) || !replace(data, LABEL, label)) throw new IOException("Шаблон APK повреждён");
                }
                put(out, count, n, data, n.equals("resources.arsc"));
            }
            put(out, count, "assets/index.html", html.getBytes(StandardCharsets.UTF_8), false);
        }
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias("games")) {
            KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore");
            g.initialize(new KeyGenParameterSpec.Builder("games", KeyProperties.PURPOSE_SIGN)
                .setKeySize(2048)
                .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA512)
                .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1).build());
            g.generateKeyPair();
        }
        ApkSigner.SignerConfig signer = new ApkSigner.SignerConfig.Builder("game", (PrivateKey) ks.getKey("games", null),
            Collections.singletonList((X509Certificate) ks.getCertificate("games"))).build();
        new ApkSigner.Builder(Collections.singletonList(signer))
            .setInputApk(unsigned).setOutputApk(signed)
            .setMinSdkVersion(26).setV1SigningEnabled(false).setV2SigningEnabled(true).build().sign();
        unsigned.delete();
        return signed;
    }

    private static void put(ZipOutputStream out, Counter count, String name, byte[] data, boolean stored) throws IOException {
        ZipEntry e = new ZipEntry(name);
        if (stored) {  // Android needs resources.arsc uncompressed and 4-byte aligned
            CRC32 crc = new CRC32();
            crc.update(data);
            e.setMethod(ZipEntry.STORED);
            e.setSize(data.length);
            e.setCompressedSize(data.length);
            e.setCrc(crc.getValue());
            long start = count.total + 30 + name.getBytes(StandardCharsets.UTF_8).length;
            e.setExtra(new byte[(int) ((4 - start % 4) % 4)]);
        }
        out.putNextEntry(e);
        out.write(data);
        out.closeEntry();
    }

    /** Replaces a string in the binary manifest, stored as UTF-16 or UTF-8. */
    private static boolean replace(byte[] data, String from, String to) {
        for (java.nio.charset.Charset cs : new java.nio.charset.Charset[]{StandardCharsets.UTF_16LE, StandardCharsets.UTF_8}) {
            byte[] a = from.getBytes(cs), b = to.getBytes(cs);
            if (a.length != b.length) continue;
            boolean found = false;
            for (int i = 0; i + a.length <= data.length; i++) {
                int j = 0;
                while (j < a.length && data[i + j] == a[j]) j++;
                if (j == a.length) { System.arraycopy(b, 0, data, i, b.length); found = true; }
            }
            if (found) return true;
        }
        return false;
    }

    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        for (int n; (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
        return o.toByteArray();
    }

    private static final class Counter extends FilterOutputStream {
        long total;
        Counter(OutputStream o) { super(o); }
        @Override public void write(int b) throws IOException { out.write(b); total++; }
        @Override public void write(byte[] b, int off, int len) throws IOException { out.write(b, off, len); total += len; }
    }
}
