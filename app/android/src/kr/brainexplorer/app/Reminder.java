package kr.brainexplorer.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;

/** 하루 한 번 알림. 잠금 화면에 보여도 되는 말만 적는다. 정확한 알람 권한을 쓰지 않아 몇 분 늦을 수 있다. */
public class Reminder extends BroadcastReceiver {
    private static final String RING = "kr.brainexplorer.app.RING", CHANNEL = "daily";
    /** 이만큼 앱을 열지 않으면 더 조르지 않는다 */
    private static final long QUIET_AFTER = 7 * 86_400_000L;

    @Override
    public void onReceive(Context c, Intent i) {
        if (RING.equals(i.getAction())) ring(c);
        schedule(c);
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("app", Context.MODE_PRIVATE);
    }

    static void schedule(Context c) {
        SharedPreferences p = prefs(c);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminder.class).setAction(RING), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (!p.getBoolean("on", false)) {
            am.cancel(pi);
            return;
        }
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime at = now.toLocalDate().atTime(p.getInt("hour", 19), p.getInt("minute", 0));
        if (!at.isAfter(now)) at = at.plusDays(1);
        am.setWindow(AlarmManager.RTC_WAKEUP, at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(), 10 * 60_000L, pi);
    }

    private static void ring(Context c) {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("on", false) || LocalDate.now().toString().equals(p.getString("done", "")) || System.currentTimeMillis() - p.getLong("opened", 0) > QUIET_AFTER) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.channel), NotificationManager.IMPORTANCE_DEFAULT));
        nm.notify(1, new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_mark)
                .setColor(0xFF0C4F49)
                .setContentTitle("오늘의 세 게임이 기다려요")
                .setContentText("뇌를 돌려 보고 3분만 놀아요.")
                .setContentIntent(PendingIntent.getActivity(c, 1, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .setAutoCancel(true)
                .build());
    }

    static void clear(Context c) {
        c.getSystemService(NotificationManager.class).cancel(1);
    }
}
