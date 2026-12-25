package kr.brainexplorer.app;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Map;

/** 앱 안에 넣어 둔 웹사이트 파일을 웹 주소로 내어 준다. 네트워크로 나가는 것은 잠긴 보관함(앱과 웹 잇기) 하나뿐이다. */
final class Site {
    static final String HOST = "app.brain-explorer.example", ORIGIN = "https://" + HOST;
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "js", "text/javascript", "css", "text/css", "txt", "text/plain", "json", "application/json",
            "png", "image/png", "ico", "image/x-icon", "svg", "image/svg+xml", "woff2", "font/woff2", "webmanifest", "application/manifest+json");

    static boolean vault(Uri u) {
        return "https".equals(u.getScheme()) && "curriculum-routine-v3.vercel.app".equals(u.getHost()) && "/api/v1/vault".equals(u.getPath());
    }

    static boolean mine(Uri u) {
        return u != null && "https".equals(u.getScheme()) && HOST.equals(u.getHost());
    }

    /** null이면 진짜 인터넷으로 나간다. */
    static WebResourceResponse get(AssetManager assets, Uri u) {
        if (vault(u)) return null;
        if (mine(u) && u.getPath() != null) {
            String p = file(u.getPath());
            try {
                return reply(200, "OK", p, assets.open(p));
            } catch (IOException e) {
                // 아래에서 404
            }
        }
        return reply(404, "Not Found", "x.txt", new ByteArrayInputStream(new byte[0]));
    }

    /** 주소를 파일 이름으로: / → index.html */
    static String file(String path) {
        String p = path.replaceAll("^/+", "");
        if (p.isEmpty() || p.endsWith("/")) return p + "index.html";
        return p.substring(p.lastIndexOf('/') + 1).contains(".") ? p : p + "/index.html";
    }

    private static WebResourceResponse reply(int code, String word, String name, java.io.InputStream in) {
        String type = TYPES.getOrDefault(name.substring(name.lastIndexOf('.') + 1), "application/octet-stream");
        boolean text = type.startsWith("text/") || type.contains("json");
        return new WebResourceResponse(type, text ? "utf-8" : null, code, word, Map.of("Cache-Control", "no-cache"), in);
    }

    private Site() {}
}
