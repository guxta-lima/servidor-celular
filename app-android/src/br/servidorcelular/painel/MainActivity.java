package br.servidorcelular.painel;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.KeyEvent;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.net.InetSocketAddress;
import java.net.Socket;

/**
 * App do painel do servidor: abre o mesmo painel web em tela cheia.
 * No próprio celular-servidor usa http://127.0.0.1:8090 (funciona até sem internet);
 * em qualquer outro aparelho usa o domínio configurado na compilação (res/values/config.xml, gerado pelo compilar.sh).
 */
public class MainActivity extends Activity {
    static final String LOCAL = "http://127.0.0.1:8090/";
    /** Endereço público do painel (vem do compilar.sh: URL_EXTERNA). */
    static String externo(android.content.Context c) {
        // 1º o endereço que a pessoa digitou no app; 2º o que veio na compilação (opcional)
        String u = c.getSharedPreferences("app", MODE_PRIVATE).getString("servidor", "");
        if (u.isEmpty()) u = c.getString(R.string.url_externa).trim();
        if (u.isEmpty()) return "";
        if (!u.startsWith("http")) u = "https://" + u;
        return u.endsWith("/") ? u : u + "/";
    }
    static final int ESCOLHER_ARQUIVO = 1;

    private WebView web;
    private ValueCallback<Uri[]> arquivos;
    private String base = "";

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#202020"));
        setContentView(web);

        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setSupportMultipleWindows(false); // links "abrir em nova aba" abrem aqui mesmo
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setUserAgentString(ws.getUserAgentString() + " A5PainelApp/2.4 ServidorCelularApp/2.4");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("app".equals(u.getScheme())) { pedirEndereco(); return true; }   // link "trocar endereço" da página de erro
                String h = u.getHost() == null ? "" : u.getHost();
                if (h.equals("127.0.0.1") || h.equals("localhost") || h.equals(Uri.parse(externo(MainActivity.this)).getHost())
                        || h.startsWith("192.168.") || h.startsWith("10.")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* sem navegador */ }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                v.loadDataWithBaseURL(null, paginaErro(String.valueOf(e.getDescription())), "text/html", "utf-8", null);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (arquivos != null) arquivos.onReceiveValue(null);
                arquivos = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(Intent.createChooser(i, "Escolher arquivo"), ESCOLHER_ARQUIVO); }
                catch (ActivityNotFoundException e) { arquivos = null; return false; }
                return true;
            }
        });

        // Exportar banco (.sql) e outros downloads: vão para a pasta Downloads, com o login do painel.
        web.setDownloadListener((url, agente, disposicao, tipo, tamanho) -> {
            if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 2);
                Toast.makeText(this, "Permita o acesso aos arquivos e toque de novo em exportar.", Toast.LENGTH_LONG).show();
                return;
            }
            try {
                String nome = URLUtil.guessFileName(url, disposicao, tipo);
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
                req.addRequestHeader("User-Agent", agente);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, nome);
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(req);
                Toast.makeText(this, "Baixando " + nome + " para Downloads", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "Não deu para baixar: " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        });

        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 3);
        Vigia.agendar(this);

        if (estado != null && web.restoreState(estado) != null) return;
        abrir();
    }

    /** Decide o endereço: se o painel responde neste aparelho, usa o local; senão, o externo. */
    private void abrir() {
        new Thread(() -> {
            boolean local;
            try (Socket s = new Socket()) { s.connect(new InetSocketAddress("127.0.0.1", 8090), 500); local = true; }
            catch (Exception e) { local = false; }
            base = local ? LOCAL : externo(this);
            runOnUiThread(() -> { if (base.isEmpty()) pedirEndereco(); else web.loadUrl(base); });
        }).start();
    }

    /** Primeira abertura (ou "trocar endereço"): pergunta o endereço do painel e guarda. */
    private void pedirEndereco() {
        final android.widget.EditText campo = new android.widget.EditText(this);
        campo.setHint("painel.seudominio.com.br ou 192.168.0.50:8090");
        campo.setSingleLine(true);
        campo.setText(getSharedPreferences("app", MODE_PRIVATE).getString("servidor", ""));
        int p = (int) (20 * getResources().getDisplayMetrics().density);
        android.widget.FrameLayout caixa = new android.widget.FrameLayout(this);
        caixa.setPadding(p, p / 2, p, 0); caixa.addView(campo);
        new android.app.AlertDialog.Builder(this)
            .setTitle("Endereço do servidor")
            .setMessage("Digite o endereço do painel (o domínio configurado em Acesso, ou o IP do celular-servidor na mesma rede Wi-Fi).")
            .setView(caixa)
            .setCancelable(false)
            .setPositiveButton("abrir", (d, w) -> {
                String u = campo.getText().toString().trim();
                if (u.isEmpty()) { pedirEndereco(); return; }
                if (!u.startsWith("http")) u = (u.matches("^(\\d+\\.){3}\\d+(:\\d+)?$") || u.contains(":") ? "http://" : "https://") + u;
                getSharedPreferences("app", MODE_PRIVATE).edit().putString("servidor", u).apply();
                abrir();
            })
            .show();
    }

    private String paginaErro(String motivo) {
        // mesmo visual do painel e do app do Windows (Fluent escuro)
        return "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head>"
            + "<body style='margin:0;background:#202020;color:#fff;font:15px \"Segoe UI\",system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center'>"
            + "<div style='margin:16px;padding:28px 24px;max-width:360px;background:#2d2d2d;border:1px solid #ffffff14;border-radius:8px'>"
            + "<div style='display:inline-grid;place-items:center;width:48px;height:48px;border-radius:10px;background:#3fb95026;border:1px solid #3fb95055;color:#3fb950;font:700 18px monospace'>&gt;_</div>"
            + "<h2 style='margin:14px 0 6px;font-size:20px;font-weight:600'>Servidor fora do alcance</h2>"
            + "<p style='color:#c5c5c5;margin:0'>Sem resposta do painel (" + motivo.replace("<", "") + ").<br>"
            + "Confira a internet. Se o Wi-Fi tiver página de login, faça o login no navegador.</p>"
            + "<a href='" + base + "' style='display:block;margin-top:18px;padding:10px 22px;border-radius:4px;background:#a3d9a5;color:#0a1f0c;font-weight:600;text-decoration:none'>Tentar de novo</a>"
            + "<a href='app://trocar' style='display:block;margin-top:10px;padding:10px 22px;border-radius:4px;background:#ffffff0f;border:1px solid #ffffff14;color:#fff;text-decoration:none'>Trocar o endereço do servidor</a>"
            + "</div></body></html>";
    }

    @Override
    protected void onActivityResult(int req, int res, Intent dados) {
        if (req != ESCOLHER_ARQUIVO || arquivos == null) { super.onActivityResult(req, res, dados); return; }
        Uri[] r = null;
        if (res == RESULT_OK && dados != null) {
            if (dados.getClipData() != null) {
                r = new Uri[dados.getClipData().getItemCount()];
                for (int i = 0; i < r.length; i++) r[i] = dados.getClipData().getItemAt(i).getUri();
            } else if (dados.getData() != null) r = new Uri[]{dados.getData()};
        }
        arquivos.onReceiveValue(r);
        arquivos = null;
    }

    @Override
    public boolean onKeyDown(int tecla, KeyEvent ev) {
        if (tecla == KeyEvent.KEYCODE_BACK && web.canGoBack()) { web.goBack(); return true; }
        return super.onKeyDown(tecla, ev);
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onPause() { super.onPause(); CookieManager.getInstance().flush(); }
}
