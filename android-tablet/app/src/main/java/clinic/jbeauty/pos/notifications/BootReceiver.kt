package clinic.jbeauty.pos.notifications

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            BookingNotifier.ensureChannels(context)
            if (BookingNotifier.isAlertsEnabled(context)) {
                BookingAlarmReceiver.schedule(context)
                BookingMonitorService.start(context)
                val pending = goAsync()
                CoroutineScope(Dispatchers.IO).launch {
                    try {
                        BookingNotifier.checkAndNotifyNewBookings(context)
                    } finally {
                        pending.finish()
                    }
                }
            }
        }
    }
}
