package clinic.jbeauty.pos

import android.os.Bundle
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
    val scope = rememberCoroutineScope()
    val config = LocalConfiguration.current
    val isTablet = config.screenWidthDp >= 720

    var activeTab by remember { mutableStateOf(AppTab.POS) }
    var bootstrap by remember { mutableStateOf(BootstrapData()) }
    var loadingInitial by remember { mutableStateOf(true) }
    var isOnline by remember { mutableStateOf(true) }
    var pendingSyncCount by remember { mutableStateOf(0) }
    var refreshKey by remember { mutableStateOf(0) }
    var activeReceipt by remember { mutableStateOf<Invoice?>(null) }
    var linkedAppointment by remember { mutableStateOf<Appointment?>(null) }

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

    // Initial load + automatic background sync every 30s
    LaunchedEffect(Unit) {
        refreshAll()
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
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("jBeauty", fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, fontStyle = FontStyle.Italic, color = JBeautyColors.Plum)
                        CircularProgressIndicator(color = JBeautyColors.Plum)
                    }
                }
            } else {
                when (activeTab) {
                    AppTab.POS -> PosScreen(
                        isTablet = isTablet,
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
            // Sleek permanent Tablet Sidebar (RTL right side)
            Surface(
                modifier = Modifier
                    .width(208.dp)
                    .fillMaxHeight(),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(14.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        // Brand header
                        Column(modifier = Modifier.padding(horizontal = 8.dp, vertical = 10.dp)) {
                            Text(
                                text = bootstrap.settings.clinicName.ifBlank { "jBeauty" },
                                fontSize = 26.sp,
                                fontWeight = FontWeight.ExtraBold,
                                fontStyle = FontStyle.Italic,
                                color = JBeautyColors.Plum,
                            )
                            Text(
                                text = bootstrap.staff.firstOrNull()?.nameAr ?: "د. جومانه",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = JBeautyColors.TextSecondary,
                            )
                        }

                        Spacer(Modifier.height(6.dp))

                        AppTab.entries.forEach { tab ->
                            val selected = activeTab == tab
                            Surface(
                                onClick = { activeTab = tab },
                                shape = RoundedCornerShape(13.dp),
                                color = if (selected) JBeautyColors.PeonySoft else Color.Transparent,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 13.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(11.dp),
                                ) {
                                    Icon(
                                        imageVector = tab.icon,
                                        contentDescription = null,
                                        tint = if (selected) JBeautyColors.Plum else JBeautyColors.TextSecondary,
                                        modifier = Modifier.size(21.dp),
                                    )
                                    Text(
                                        text = tab.label,
                                        fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold,
                                        fontSize = 15.sp,
                                        color = if (selected) JBeautyColors.Plum else JBeautyColors.TextPrimary,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (tab == AppTab.BOOKINGS && bootstrap.pendingBookings > 0) {
                                        Box(
                                            modifier = Modifier
                                                .size(22.dp)
                                                .clip(CircleShape)
                                                .background(JBeautyColors.Plum),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text("${bootstrap.pendingBookings}", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Bottom Sync & Shift Indicator
                    Surface(
                        color = JBeautyColors.SurfaceSoft,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(if (isOnline) JBeautyColors.Emerald else JBeautyColors.Amber)
                                )
                                Text(
                                    text = if (isOnline) "متصل ومتزامن" else "وضع بدون إنترنت",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (isOnline) JBeautyColors.Emerald else JBeautyColors.Amber,
                                )
                            }
                            if (pendingSyncCount > 0) {
                                Text("قيد المزامنة: $pendingSyncCount", fontSize = 11.5.sp, color = JBeautyColors.Amber, fontWeight = FontWeight.Bold)
                            }
                            Text(
                                text = if (bootstrap.activeShift != null) "الوردية مفتوحة" else "الوردية مغلقة",
                                fontSize = 12.sp,
                                color = JBeautyColors.TextSecondary,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }

            // Main content area
            Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                contentBody()
            }
        }
    } else {
        // Phone / Portrait Compact Shell
        Scaffold(
            containerColor = JBeautyColors.Background,
            bottomBar = {
                NavigationBar(containerColor = Color.White, tonalElevation = 0.dp) {
                    AppTab.entries.forEach { tab ->
                        val selected = activeTab == tab
                        NavigationBarItem(
                            selected = selected,
                            onClick = { activeTab = tab },
                            icon = { Icon(tab.icon, contentDescription = tab.label, modifier = Modifier.size(21.dp)) },
                            label = { Text(tab.label, fontSize = 10.5.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal, maxLines = 1) },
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

    // Active Receipt Modal (after checkout or tapping any invoice)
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
}
