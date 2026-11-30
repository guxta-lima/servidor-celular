package br.servidorcelular.painel;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Vigia: a cada ~15 min (com internet) confere se o servidor responde no endereço público do painel.
 * Avisa por notificação quando o acesso externo cai (túnel parado, Wi-Fi com página de login,
 * celular desligado...) e quando volta. Só avisa na mudança, para não encher de notificações.
 * Precisão: antes de dizer "fora do ar", confere se ESTE celular tem internet (senão o problema é aqui,
 * não no servidor) e exige duas conferidas seguidas com falha (~15 min) para descartar oscilação.
 */
public class Vigia extends JobService {
    static final int JOB = 5012;
    static final String CANAL = "servidor";

    static void agendar(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(JOB_SCHEDULER_SERVICE);
        if (js.getPendingJob(JOB) != null) return;
        js.schedule(new JobInfo.Builder(JOB, new ComponentName(c, Vigia.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true) // continua depois de reiniciar o aparelho
                .build());
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        new Thread(() -> {
            if (MainActivity.externo(this).isEmpty()) { jobFinished(p, false); return; }   // ainda sem endereço configurado
            boolean ok = false;
            for (int tentativa = 0; tentativa < 2 && !ok; tentativa++) {
                ok = responde(MainActivity.externo(this), 200);
                if (!ok) try { Thread.sleep(20000); } catch (InterruptedException ignored) { }
            }
            SharedPreferences sp = getSharedPreferences("vigia", MODE_PRIVATE);
            if (!ok && !responde("https://connectivitycheck.gstatic.com/generate_204", 204)
                    && !responde("https://www.cloudflare.com/cdn-cgi/trace", 200)) {
                jobFinished(p, false); return;   // este celular está sem internet: não dá para saber do servidor
            }
            int falhas = ok ? 0 : sp.getInt("falhas", 0) + 1;
            sp.edit().putInt("falhas", falhas).apply();
            boolean antes = sp.getBoolean("ok", true);
            if (!ok && falhas < 2) { jobFinished(p, false); return; }   // primeira falha: confirma na próxima conferida
            if (antes != ok) {
                sp.edit().putBoolean("ok", ok).putLong("mudou", System.currentTimeMillis()).apply();
                String nome = android.net.Uri.parse(MainActivity.externo(this)).getHost();
                avisar(ok ? "Servidor de volta" : "Servidor fora do ar",
                       ok ? nome + " voltou a responder."
                          : nome + " não responde. Veja se o celular-servidor está ligado e com internet (Wi-Fi com página de login bloqueia o túnel).");
            }
            jobFinished(p, false);
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return true; }

    /** true se o endereço responde com o código esperado (sem seguir redirecionamento). */
    private static boolean responde(String url, int codigo) {
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(15000); h.setReadTimeout(15000); h.setInstanceFollowRedirects(false);
            boolean r = h.getResponseCode() == codigo;
            h.disconnect();
            return r;
        } catch (Exception e) { return false; }
    }

    private void avisar(String titulo, String texto) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CANAL, "Estado do servidor", NotificationManager.IMPORTANCE_DEFAULT));
            b = new Notification.Builder(this, CANAL);
        } else b = new Notification.Builder(this);
        PendingIntent abrir = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        nm.notify(1, b.setSmallIcon(android.R.drawable.stat_notify_error)
                .setContentTitle(titulo).setContentText(texto)
                .setStyle(new Notification.BigTextStyle().bigText(texto))
                .setContentIntent(abrir).setAutoCancel(true).build());
    }
}
