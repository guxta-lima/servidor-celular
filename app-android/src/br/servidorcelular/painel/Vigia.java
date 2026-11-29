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
                try {
                    HttpURLConnection h = (HttpURLConnection) new URL(MainActivity.externo(this)).openConnection();
                    h.setConnectTimeout(15000); h.setReadTimeout(15000); h.setInstanceFollowRedirects(false);
                    ok = h.getResponseCode() == 200;
                    h.disconnect();
                } catch (Exception e) { ok = false; }
                if (!ok) try { Thread.sleep(20000); } catch (InterruptedException ignored) { }
            }
            SharedPreferences sp = getSharedPreferences("vigia", MODE_PRIVATE);
            boolean antes = sp.getBoolean("ok", true);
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
