package clinic.jbeauty.pos

import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.ui.components.ReceiptDialog
import clinic.jbeauty.pos.ui.screens.*
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import clinic.jbeauty.pos.ui.theme.JBeautyTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class AppTab(val label: String, val icon: ImageVector) {
    POS("الكاشير", Icons.Default.PointOfSale),
    INVOICES("الفواتير", Icons.AutoMirrored.Filled.ReceiptLong),
    BOOKINGS("الحجوزات", Icons.Default.EventAvailable),
    CLIENTS("العملاء", Icons.Default.People),
    TREASURY("الخزنة", Icons.Default.AccountBalanceWallet),
    SETTINGS("الإدارة", Icons.Default.Settings),
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val api = ApiClient(applicationContext)
        setContent {
            JBeautyTheme {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                    JBeautyTabletApp(api)
                }
            }
        }
    }
}

@Composable
private fun JBeautyTabletApp(api: ApiClient) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val config = LocalConfiguration.current
    // Samsung Galaxy Tab A (2016) is ~960dp wide in landscape (7" & 10.1") and ~600dp in portrait
    val isTablet = config.screenWidthDp >= 640
    val isCompactTablet = config.screenWidthDp in 640..1080
    val sidebarWidth = if (isCompactTablet) 144.dp else 168.dp

    var activeTab by remember { mutableStateOf(AppTab.POS) }
    var bootstrap by remember { mutableStateOf(BootstrapData()) }
    var loadingInitial by remember { mutableStateOf(true) }
    var isOnline by remember { mutableStateOf(true) }
    var pendingSyncCount by remember { mutableStateOf(0) }
    var refreshKey by remember { mutableStateOf(0) }
    var activeReceipt by remember { mutableStateOf<Invoice?>(null) }
    var linkedAppointment by remember { mutableStateOf<Appointment?>(null) }

    // Native In-App Auto-Updater state
    var availableUpdate by remember { mutableStateOf<AndroidUpdateInfo?>(null) }
    var downloadingUpdate by remember { mutableStateOf(false) }
    var downloadProgress by remember { mutableStateOf(0) }

    fun checkForAppUpdate(notifyIfLatest: Boolean = false) {
        scope.launch {
            val remote = api.checkAndroidUpdate()
            val installedCode = AppUpdater.getInstalledVersionCode(context)
            if (remote != null && remote.versionCode > installedCode) {
                availableUpdate = remote
            } else if (notifyIfLatest) {
                Toast.makeText(context, "أنت تستخدم أحدث إصدار من التطبيق (v${AppUpdater.getInstalledVersionName(context)})", Toast.LENGTH_SHORT).show()
            }
        }
    }

    fun refreshAll() {
        scope.launch {
            try {
                api.flushOfflineQueue()
                bootstrap = api.getBootstrap()
                isOnline = api.isOnline
                pendingSyncCount = api.getPendingQueueCount()
                refreshKey++
            } catch (_: Exception) {
                isOnline = api.isOnline
                pendingSyncCount = api.getPendingQueueCount()
            } finally {
                loadingInitial = false
            }
        }
    }

    LaunchedEffect(Unit) {
        refreshAll()
        checkForAppUpdate(notifyIfLatest = false)
        while (true) {
            delay(30_000)
            try {
                val flushed = api.flushOfflineQueue()
                val latest = api.getBootstrap()
                bootstrap = latest
                isOnline = api.isOnline
                pendingSyncCount = api.getPendingQueueCount()
                if (flushed > 0) refreshKey++
            } catch (_: Exception) {
                isOnline = api.isOnline
                pendingSyncCount = api.getPendingQueueCount()
            }
        }
    }

    val contentBody: @Composable () -> Unit = {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(JBeautyColors.Background),
        ) {
            if (loadingInitial && bootstrap.catalog.isEmpty()) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("jBeauty", fontSize = 24.sp, fontWeight = FontWeight.ExtraBold, fontStyle = FontStyle.Italic, color = JBeautyColors.Plum)
                        CircularProgressIndicator(color = JBeautyColors.Plum, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                    }
                }
            } else {
                when (activeTab) {
                    AppTab.POS -> PosScreen(
                        isTablet = isTablet,
                        isCompactTablet = isCompactTablet,
                        bootstrap = bootstrap,
                        api = api,
                        linkedAppointment = linkedAppointment,
                        onClearLinkedAppointment = { linkedAppointment = null },
                        onInvoiceCreated = { inv -> activeReceipt = inv },
                        onRefreshData = { refreshAll() },
                    )
                    AppTab.INVOICES -> InvoicesScreen(
                        api = api,
                        refreshKey = refreshKey,
                        onOpenInvoice = { inv -> activeReceipt = inv },
                    )
                    AppTab.BOOKINGS -> BookingsScreen(
                        api = api,
                        bootstrap = bootstrap,
                        refreshKey = refreshKey,
                        onCheckoutAppointment = { appt ->
                            linkedAppointment = appt
                            activeTab = AppTab.POS
                        },
                        onRefreshBootstrap = { refreshAll() },
                    )
                    AppTab.CLIENTS -> ClientsScreen(
                        isTablet = isTablet,
                        api = api,
                        bootstrap = bootstrap,
                        refreshKey = refreshKey,
                        onOpenInvoice = { inv -> activeReceipt = inv },
                        onRefreshBootstrap = { refreshAll() },
                    )
                    AppTab.TREASURY -> TreasuryAndReportsScreen(
                        api = api,
                        settings = bootstrap.settings,
                        refreshKey = refreshKey,
                        onOpenInvoice = { inv -> activeReceipt = inv },
                        onRefreshBootstrap = { refreshAll() },
                    )
                    AppTab.SETTINGS -> SettingsScreen(
                        api = api,
                        bootstrap = bootstrap,
                        onCheckAppUpdate = { checkForAppUpdate(notifyIfLatest = true) },
                        onRefreshBootstrap = { refreshAll() },
                    )
                }
            }
        }
    }

    if (isTablet) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .background(JBeautyColors.Background)
                .windowInsetsPadding(WindowInsets.systemBars),
        ) {
            // Sleek, space-efficient Tablet Sidebar tailored for Samsung Tab A (2016)
            Surface(
                modifier = Modifier
                    .width(sidebarWidth)
                    .fillMaxHeight(),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 9.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Column(modifier = Modifier.padding(horizontal = 6.dp, vertical = 6.dp)) {
                            Text(
                                text = bootstrap.settings.clinicName.ifBlank { "jBeauty" },
                                fontSize = 20.sp,
                                fontWeight = FontWeight.ExtraBold,
                                fontStyle = FontStyle.Italic,
                                color = JBeautyColors.Plum,
                            )
                            Text(
                                text = bootstrap.staff.firstOrNull()?.nameAr ?: "د. جومانه",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = JBeautyColors.TextSecondary,
                            )
                        }

                        HorizontalDivider(color = JBeautyColors.Border, modifier = Modifier.padding(vertical = 4.dp))

                        AppTab.entries.forEach { tab ->
                            val selected = activeTab == tab
                            Surface(
                                onClick = { activeTab = tab },
                                shape = RoundedCornerShape(10.dp),
                                color = if (selected) JBeautyColors.PeonySoft else Color.Transparent,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 9.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(
                                        imageVector = tab.icon,
                                        contentDescription = null,
                                        tint = if (selected) JBeautyColors.Plum else JBeautyColors.TextSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Text(
                                        text = tab.label,
                                        fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold,
                                        fontSize = 13.sp,
                                        color = if (selected) JBeautyColors.Plum else JBeautyColors.TextPrimary,
                                        modifier = Modifier.weight(1f),
                                        maxLines = 1,
                                    )
                                    if (tab == AppTab.BOOKINGS && bootstrap.pendingBookings > 0) {
                                        Box(
                                            modifier = Modifier
                                                .size(18.dp)
                                                .clip(CircleShape)
                                                .background(JBeautyColors.Plum),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text("${bootstrap.pendingBookings}", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Compact Sync & Shift Pill
                    Surface(
                        color = JBeautyColors.SurfaceSoft,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 9.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                Box(
                                    modifier = Modifier
                                        .size(7.dp)
                                        .clip(CircleShape)
                                        .background(if (isOnline) JBeautyColors.Emerald else JBeautyColors.Amber)
                                )
                                Text(
                                    text = if (isOnline) "متصل" else "بدون نت",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (isOnline) JBeautyColors.Emerald else JBeautyColors.Amber,
                                )
                            }
                            if (pendingSyncCount > 0) {
                                Text("مزامنة: $pendingSyncCount", fontSize = 10.5.sp, color = JBeautyColors.Amber, fontWeight = FontWeight.Bold)
                            }
                            Text(
                                text = if (bootstrap.activeShift != null) "الوردية مفتوحة" else "الوردية مغلقة",
                                fontSize = 10.5.sp,
                                color = JBeautyColors.TextSecondary,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }

            Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                contentBody()
            }
        }
    } else {
        Scaffold(
            containerColor = JBeautyColors.Background,
            bottomBar = {
                NavigationBar(containerColor = Color.White, tonalElevation = 0.dp) {
                    AppTab.entries.forEach { tab ->
                        val selected = activeTab == tab
                        NavigationBarItem(
                            selected = selected,
                            onClick = { activeTab = tab },
                            icon = { Icon(tab.icon, contentDescription = tab.label, modifier = Modifier.size(20.dp)) },
                            label = { Text(tab.label, fontSize = 10.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal, maxLines = 1) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = JBeautyColors.Plum,
                                selectedTextColor = JBeautyColors.Plum,
                                indicatorColor = JBeautyColors.PeonySoft,
                            ),
                        )
                    }
                }
            },
        ) { innerPadding ->
            Box(modifier = Modifier.padding(innerPadding).fillMaxSize()) {
                contentBody()
            }
        }
    }

    activeReceipt?.let { inv ->
        ReceiptDialog(
            invoice = inv,
            settings = bootstrap.settings,
            api = api,
            onDismiss = { activeReceipt = null },
            onChanged = { updated ->
                if (updated != null) activeReceipt = updated
                refreshAll()
            },
        )
    }

    // 1-Tap Native In-App Update Dialog (pops automatically when a newer APK is published)
    availableUpdate?.let { upd ->
        AlertDialog(
            onDismissRequest = { if (!downloadingUpdate) availableUpdate = null },
            title = {
                Text(
                    text = "تحديث جديد للبرنامج (v${upd.versionName})",
                    fontWeight = FontWeight.ExtraBold,
                    color = JBeautyColors.Plum,
                    fontSize = 15.5.sp,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(upd.notesAr, fontSize = 13.sp, color = JBeautyColors.TextPrimary)
                    if (downloadingUpdate) {
                        LinearProgressIndicator(
                            progress = { (downloadProgress / 100f).coerceIn(0f, 1f) },
                            color = JBeautyColors.Plum,
                            trackColor = JBeautyColors.PeonySoft,
                            modifier = Modifier.fillMaxWidth().height(7.dp).clip(RoundedCornerShape(99.dp)),
                        )
                        Text("جاري تحميل التحديث... $downloadProgress%", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.Plum)
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = !downloadingUpdate,
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    onClick = {
                        scope.launch {
                            downloadingUpdate = true
                            downloadProgress = 0
                            try {
                                AppUpdater.downloadAndLaunchInstaller(context, upd.apkUrl) { pct ->
                                    downloadProgress = pct
                                }
                            } catch (e: Exception) {
                                Toast.makeText(context, e.message ?: "تعذر تحميل التحديث", Toast.LENGTH_LONG).show()
                            } finally {
                                downloadingUpdate = false
                            }
                        }
                    },
                ) {
                    Text(if (downloadingUpdate) "جاري التحميل..." else "تحديث الآن", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                if (!downloadingUpdate) {
                    TextButton(onClick = { availableUpdate = null }) { Text("لاحقاً") }
                }
            },
        )
    }
}
