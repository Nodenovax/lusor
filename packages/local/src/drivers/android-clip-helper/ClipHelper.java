/*
 * Copyright (c) 2026 Lusor, Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
package ai.lusor.local;

import android.content.ClipData;
import android.os.IBinder;
import android.os.PersistableBundle;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

public final class ClipHelper {
    private static final String CALLING_PACKAGE = "com.android.shell";
    private static final String EXTRA_IS_SENSITIVE = "android.content.extra.IS_SENSITIVE";

    private ClipHelper() {}

    public static void main(String[] args) {
        if (args.length < 1) {
            fail("usage: ClipHelper <get | set <base64> | set-file <path> | set-secret-file <path>>");
        }
        try {
            Object clipboard = getClipboardService();
            String cmd = args[0];
            if ("get".equals(cmd)) {
                if (args.length != 1) {
                    fail("usage: ClipHelper get");
                }
                String text = getPrimaryText(clipboard);
                String encoded = Base64.getEncoder().encodeToString(text.getBytes(StandardCharsets.UTF_8));
                System.out.println("text:" + encoded);
            } else if ("set".equals(cmd)) {
                if (args.length != 2) {
                    fail("usage: ClipHelper set <base64>");
                }
                byte[] decoded = Base64.getDecoder().decode(args[1]);
                setPrimaryText(clipboard, new String(decoded, StandardCharsets.UTF_8), false);
            } else if ("set-file".equals(cmd)) {
                if (args.length != 2) {
                    fail("usage: ClipHelper set-file <path>");
                }
                byte[] bytes = readFileBytes(args[1]);
                setPrimaryText(clipboard, new String(bytes, StandardCharsets.UTF_8), false);
            } else if ("set-secret-file".equals(cmd)) {
                if (args.length != 2) {
                    fail("usage: ClipHelper set-secret-file <path>");
                }
                byte[] bytes = readFileBytes(args[1]);
                setPrimaryText(clipboard, new String(bytes, StandardCharsets.UTF_8), true);
            } else {
                fail("unknown command: " + cmd);
            }
        } catch (InvocationTargetException e) {
            Throwable cause = e.getCause() != null ? e.getCause() : e;
            fail(cause.getClass().getSimpleName() + ": " + cause.getMessage());
        } catch (Throwable t) {
            fail(t.getClass().getSimpleName() + ": " + t.getMessage());
        }
    }

    private static void fail(String message) {
        System.err.println(message);
        System.exit(1);
    }

    private static Object getClipboardService() throws Exception {
        Class<?> serviceManager = Class.forName("android.os.ServiceManager");
        Method getService = serviceManager.getMethod("getService", String.class);
        IBinder binder = (IBinder) getService.invoke(null, "clipboard");
        if (binder == null) {
            throw new IllegalStateException("clipboard service unavailable");
        }
        Class<?> stub = Class.forName("android.content.IClipboard$Stub");
        Method asInterface = stub.getMethod("asInterface", IBinder.class);
        Object clipboard = asInterface.invoke(null, binder);
        if (clipboard == null) {
            throw new IllegalStateException("IClipboard.Stub.asInterface returned null");
        }
        return clipboard;
    }

    private static String getPrimaryText(Object clipboard) throws Exception {
        Method method = findClipboardMethod(clipboard, "getPrimaryClip", false);
        Object[] callArgs = buildCallArgs(method.getParameterTypes(), null);
        ClipData clip = (ClipData) method.invoke(clipboard, callArgs);
        if (clip == null || clip.getItemCount() <= 0) {
            return "";
        }
        ClipData.Item item = clip.getItemAt(0);
        if (item == null) {
            return "";
        }
        CharSequence seq = item.getText();
        return seq != null ? seq.toString() : "";
    }

    private static void setPrimaryText(Object clipboard, String text, boolean sensitive) throws Exception {
        Method method = findClipboardMethod(clipboard, "setPrimaryClip", true);
        ClipData clip = ClipData.newPlainText(null, text);
        if (sensitive) {
            PersistableBundle extras = new PersistableBundle();
            extras.putBoolean(EXTRA_IS_SENSITIVE, true);
            clip.getDescription().setExtras(extras);
        }
        Object[] callArgs = buildCallArgs(method.getParameterTypes(), clip);
        method.invoke(clipboard, callArgs);
    }

    private static Method findClipboardMethod(Object clipboard, String name, boolean expectsClipData) {
        for (Method m : clipboard.getClass().getMethods()) {
            if (!m.getName().equals(name)) {
                continue;
            }
            Class<?>[] params = m.getParameterTypes();
            int start = expectsClipData ? 1 : 0;
            if (expectsClipData && (params.length == 0 || params[0] != ClipData.class)) {
                continue;
            }
            if (isSupportedParamTail(params, start)) {
                return m;
            }
        }
        throw new UnsupportedOperationException("no compatible " + name + " method on IClipboard");
    }

    private static boolean isSupportedParamTail(Class<?>[] params, int start) {
        for (int i = start; i < params.length; i++) {
            Class<?> p = params[i];
            if (p != String.class && p != int.class && p != boolean.class) {
                return false;
            }
        }
        return true;
    }

    private static Object[] buildCallArgs(Class<?>[] params, ClipData clip) {
        Object[] args = new Object[params.length];
        int start = 0;
        if (clip != null) {
            args[0] = clip;
            start = 1;
        }
        boolean usedCallingPkg = false;
        for (int i = start; i < params.length; i++) {
            Class<?> p = params[i];
            if (p == String.class) {
                if (!usedCallingPkg) {
                    args[i] = CALLING_PACKAGE;
                    usedCallingPkg = true;
                } else {
                    args[i] = null;
                }
            } else if (p == int.class) {
                args[i] = 0;
            } else if (p == boolean.class) {
                args[i] = Boolean.FALSE;
            }
        }
        return args;
    }

    private static byte[] readFileBytes(String path) throws IOException {
        try (FileInputStream in = new FileInputStream(path);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        }
    }
}
