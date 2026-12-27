package clinic.jbeauty.pos.notifications

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import clinic.jbeauty.pos.MainActivity
import clinic.jbeauty.pos.R
import clinic.jbeauty.pos.data.ApiClient
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

data class BookingAlertItem(
    val id: Int,
    val bookingCode: String,
    val clientName: String,
    val serviceNameAr: String,
    val appointmentDate: String,
    val appointmentTime: String,
)

object BookingNotifier {
    const val CHANNEL_BOOKINGS = "jbeauty_new_bookings"
    const val CHANNEL_MONITOR = "jbeauty_monitor_status"
    const val MONITOR_NOTIF_ID = 9001
    const val EXTRA_OPEN_TAB = "open_tab"
    const val TAB_BOOKINGS = "BOOKINGS"

    private const val PREFS = "jbeauty_booking_alerts"
    private const val KEY_LAST_SEEN_ID = "last_seen_booking_id"
    private const val KEY_TOPIC = "push_topic"
    private const val KEY_ALERTS_ENABLED = "alerts_enabled"
    private const val DEFAULT_TOPIC = "jb-pos-9f4e2a7c1d8b-alerts"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun isAlertsEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ALERTS_ENABLED, true)

    fun setAlertsEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_ALERTS_ENABLED, enabled).apply()
    }

    fun getTopic(context: Context): String =
        prefs(context).getString(KEY_TOPIC, DEFAULT_TOPIC)?.takeIf { it.isNotBlank() } ?: DEFAULT_TOPIC

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return

        val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val audioAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val bookingsChannel = NotificationChannel(
            CHANNEL_BOOKINGS,
            "الحجوزات الأونلاين الجديدة",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "إشعارات فورية بصوت عند وصول حجز أونلاين جديد من صفحة الحجز"
            enableLights(true)
            lightColor = 0xFFF4C9D6.toInt()
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 220, 110, 220)
            setSound(soundUri, audioAttrs)
            setShowBadge(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        val monitorChannel = NotificationChannel(
            CHANNEL_MONITOR,
            "متابعة الحجوزات الفورية",
            NotificationManager.IMPORTANCE_MIN,
        ).apply {
            description = "اتصال خفيف لاستقبال إشعارات الحجوزات فورياً حتى عند إغلاق التطبيق"
            setShowBadge(false)
            setSound(null, null)
            enableVibration(false)
        }

        manager.createNotificationChannel(bookingsChannel)
        manager.createNotificationChannel(monitorChannel)
    }

    fun hasNotificationPermission(context: Context): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    }

    fun buildMonitorNotification(context: Context): Notification {
        ensureChannels(context)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_OPEN_TAB, TAB_BOOKINGS)
        }
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getActivity(context, 101, openIntent, piFlags)

        return NotificationCompat.Builder(context, CHANNEL_MONITOR)
            .setSmallIcon(R.drawable.ic_notif_jbeauty)
            .setColor(0xFF7D1234.toInt())
            .setContentTitle("jBeauty POS")
            .setContentText("متصل لاستقبال إشعارات الحجوزات الجديدة")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .setContentIntent(pendingIntent)
            .build()
    }

    private fun formatHour12Ar(time24: String): String {
        val h = time24.substringBefore(":").toIntOrNull() ?: return time24
        val m = time24.substringAfter(":", "00").take(2).padStart(2, '0')
        val suffix = if (h >= 12) "م" else "ص"
        val h12 = if (h % 12 == 0) 12 else h % 12
        return "$h12:$m $suffix"
    }

    fun showNewBookingNotification(context: Context, item: BookingAlertItem) {
        if (!hasNotificationPermission(context)) return
        ensureChannels(context)

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_OPEN_TAB, TAB_BOOKINGS)
        }
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getActivity(context, 2000 + (item.id % 5000), openIntent, piFlags)

        val largeIcon = try {
            BitmapFactory.decodeResource(context.resources, R.mipmap.ic_launcher)
        } catch (_: Exception) {
            null
        }

        val niceTime = formatHour12Ar(item.appointmentTime)
        val title = "حجز أونلاين جديد — ${item.clientName}"
        val summary = "${item.serviceNameAr} • ${item.appointmentDate} الساعة $niceTime"
        val expanded = "$summary\nكود الحجز: ${item.bookingCode} • اضغطي لفتح الحجوزات"

        val builder = NotificationCompat.Builder(context, CHANNEL_BOOKINGS)
            .setSmallIcon(R.drawable.ic_notif_jbeauty)
            .setColor(0xFF7D1234.toInt())
            .setContentTitle(title)
            .setContentText(summary)
            .setSubText(item.bookingCode)
            .setStyle(NotificationCompat.BigTextStyle().bigText(expanded))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)

        if (largeIcon != null) {
            builder.setLargeIcon(largeIcon)
        }

        try {
            NotificationManagerCompat.from(context).notify(10000 + (item.id % 5000), builder.build())
        } catch (_: SecurityException) {
            // Ignored if user denied notification permission
        }
    }

    fun sendLocalTestNotification(context: Context) {
        showNewBookingNotification(
            context,
            BookingAlertItem(
                id = (System.currentTimeMillis() % 4000L).toInt() + 1,
                bookingCode = "JB-TEST",
                clientName = "نور محمد (تجربة)",
                serviceNameAr = "Deep Cleansing Facial",
                appointmentDate = "اليوم",
                appointmentTime = "16:00",
            ),
        )
    }

    /**
     * Fetches the latest online pending bookings and fires high-priority Android notifications
     * for any booking newer than the last notified ID. Returns true if new bookings arrived.
     */
    @Synchronized
    fun checkAndNotifyNewBookings(context: Context): Boolean {
        if (!isAlertsEnabled(context)) return false
        val appCtx = context.applicationContext
        val baseUrl = ApiClient(appCtx).getBaseUrl()
        val url = URL("$baseUrl/api/booking-alert-latest")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 9000
            readTimeout = 9000
            setRequestProperty("Accept", "application/json")
        }

        return try {
            val code = conn.responseCode
            if (code !in 200..299) return false
            val body = BufferedReader(InputStreamReader(conn.inputStream)).use { it.readText() }
            val obj = JSONObject(body)
            val remoteTopic = obj.optString("topic", "").trim()
            if (remoteTopic.isNotBlank()) {
                prefs(appCtx).edit().putString(KEY_TOPIC, remoteTopic).apply()
            }

            val arr = obj.optJSONArray("latest") ?: return false
            val items = mutableListOf<BookingAlertItem>()
            var maxId = 0
            for (i in 0 until arr.length()) {
                val row = arr.getJSONObject(i)
                val id = row.optInt("id", 0)
                if (id > maxId) maxId = id
                items.add(
                    BookingAlertItem(
                        id = id,
                        bookingCode = row.optString("booking_code", ""),
                        clientName = row.optString("client_name", "عميلة جديدة"),
                        serviceNameAr = row.optString("service_name_ar", "حجز جلسة"),
                        appointmentDate = row.optString("appointment_date", ""),
                        appointmentTime = row.optString("appointment_time", ""),
                    ),
                )
            }

            val p = prefs(appCtx)
            val lastSeen = p.getInt(KEY_LAST_SEEN_ID, -1)
            if (lastSeen < 0) {
                // First baseline sync: seed current max ID so old pending bookings don't spam on install
                p.edit().putInt(KEY_LAST_SEEN_ID, maxId).apply()
                return false
            }

            val fresh = items.filter { it.id > lastSeen }.sortedBy { it.id }
            if (fresh.isNotEmpty()) {
                fresh.takeLast(3).forEach { showNewBookingNotification(appCtx, it) }
                p.edit().putInt(KEY_LAST_SEEN_ID, maxId).apply()
                true
            } else {
                false
            }
        } catch (_: Exception) {
            false
        } finally {
            conn.disconnect()
        }
    }
}
