package clinic.jbeauty.pos.notifications

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class BookingAlarmReceiver : BroadcastReceiver() {

    companion object {
        private const val REQUEST_CODE = 4412

        fun schedule(context: Context) {
            if (!BookingNotifier.isAlertsEnabled(context)) return
            val appCtx = context.applicationContext
            val alarmMgr = appCtx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val intent = Intent(appCtx, BookingAlarmReceiver::class.java)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val pi = PendingIntent.getBroadcast(appCtx, REQUEST_CODE, intent, flags)

            alarmMgr.setInexactRepeating(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + AlarmManager.INTERVAL_FIFTEEN_MINUTES,
                AlarmManager.INTERVAL_FIFTEEN_MINUTES,
                pi,
            )
        }

        fun cancel(context: Context) {
            val appCtx = context.applicationContext
            val alarmMgr = appCtx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val intent = Intent(appCtx, BookingAlarmReceiver::class.java)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val pi = PendingIntent.getBroadcast(appCtx, REQUEST_CODE, intent, flags)
            alarmMgr.cancel(pi)
        }
    }

    override fun onReceive(context: Context, intent: Intent?) {
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                BookingNotifier.checkAndNotifyNewBookings(context)
                BookingMonitorService.start(context)
            } finally {
                pending.finish()
            }
        }
    }
}
