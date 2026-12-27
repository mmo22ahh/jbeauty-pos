package clinic.jbeauty.pos.notifications

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import androidx.core.content.ContextCompat
import kotlinx.coroutines.*
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

class BookingMonitorService : Service() {

    private val job = SupervisorJob()
    private val scope = CoroutineScope(job + Dispatchers.IO)

    @Volatile
    private var activeConn: HttpURLConnection? = null

    @Volatile
    private var running = false

    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    companion object {
        fun start(context: Context) {
            if (!BookingNotifier.isAlertsEnabled(context)) return
            val intent = Intent(context.applicationContext, BookingMonitorService::class.java)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ContextCompat.startForegroundService(context.applicationContext, intent)
                } else {
                    context.applicationContext.startService(intent)
                }
            } catch (_: Throwable) {
                // On strict OEM / Android 14+ background restrictions, AlarmReceiver acts as fallback
            }
        }

        fun stop(context: Context) {
            try {
                context.applicationContext.stopService(
                    Intent(context.applicationContext, BookingMonitorService::class.java),
                )
            } catch (_: Throwable) {
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        startForegroundCompat()
        registerNetworkWakeup()
        startLoop()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!BookingNotifier.isAlertsEnabled(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        startForegroundCompat()
        startLoop()
        return START_STICKY
    }

    private fun startForegroundCompat() {
        val notif = BookingNotifier.buildMonitorNotification(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                BookingNotifier.MONITOR_NOTIF_ID,
                notif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING,
            )
        } else {
            startForeground(BookingNotifier.MONITOR_NOTIF_ID, notif)
        }
    }

    private fun registerNetworkWakeup() {
        try {
            val cm = getSystemService(ConnectivityManager::class.java) ?: return
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    scope.launch {
                        BookingNotifier.checkAndNotifyNewBookings(applicationContext)
                    }
                }
            }
            cm.registerDefaultNetworkCallback(cb)
            networkCallback = cb
        } catch (_: Throwable) {
        }
    }

    private fun startLoop() {
        if (running) return
        running = true
        scope.launch {
            // Immediate sync when monitor boots
            BookingNotifier.checkAndNotifyNewBookings(applicationContext)

            var retryDelayMs = 5_000L
            while (isActive && BookingNotifier.isAlertsEnabled(applicationContext)) {
                val topic = BookingNotifier.getTopic(applicationContext)
                try {
                    val url = URL("https://ntfy.sh/$topic/sse")
                    val conn = (url.openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 15_000
                        readTimeout = 75_000 // ntfy sends keepalive every ~45s
                        setRequestProperty("Accept", "text/event-stream")
                        setRequestProperty("Cache-Control", "no-cache")
                    }
                    activeConn = conn
                    val code = conn.responseCode
                    if (code in 200..299) {
                        retryDelayMs = 5_000L
                        BufferedReader(InputStreamReader(conn.inputStream)).use { reader ->
                            while (isActive && BookingNotifier.isAlertsEnabled(applicationContext)) {
                                val line = reader.readLine() ?: break
                                if (line.startsWith("data:")) {
                                    val payload = line.removePrefix("data:").trim()
                                    if (payload.isNotEmpty()) {
                                        try {
                                            val ev = JSONObject(payload).optString("event", "")
                                            if (ev == "message") {
                                                BookingNotifier.checkAndNotifyNewBookings(applicationContext)
                                            }
                                        } catch (_: Exception) {
                                        }
                                    }
                                }
                            }
                        }
                    }
                } catch (_: Exception) {
                    // Network sleep or brief drop; fall back cleanly below
                } finally {
                    try {
                        activeConn?.disconnect()
                    } catch (_: Exception) {
                    }
                    activeConn = null
                }

                if (!isActive || !BookingNotifier.isAlertsEnabled(applicationContext)) break
                // Catch any booking missed while socket reconnected
                BookingNotifier.checkAndNotifyNewBookings(applicationContext)
                delay(retryDelayMs)
                retryDelayMs = (retryDelayMs * 2).coerceAtMost(45_000L)
            }
            running = false
        }
    }

    override fun onDestroy() {
        running = false
        try {
            activeConn?.disconnect()
        } catch (_: Exception) {
        }
        try {
            networkCallback?.let { getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(it) }
        } catch (_: Throwable) {
        }
        job.cancel()
        super.onDestroy()
    }
}
