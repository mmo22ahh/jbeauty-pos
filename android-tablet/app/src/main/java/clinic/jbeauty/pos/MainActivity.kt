package clinic.jbeauty.pos

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.notifications.BookingAlarmReceiver
import clinic.jbeauty.pos.notifications.BookingMonitorService
import clinic.jbeauty.pos.notifications.BookingNotifier
import clinic.jbeauty.pos.ui.components.ReceiptDialog
import clinic.jbeauty.pos.ui.components.SnakeGameDialog
import clinic.jbeauty.pos.ui.screens.*
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import clinic.jbeauty.pos.ui.theme.JBeautyTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class AppTab(val label: String, val icon: ImageVector) {
    POS("الكاشير", Icons.Default.PointOfSale),
    INVOICES("الفواتير", Icons.AutoMirrored.Filled.ReceiptLong),
    BOOKINGS("الحجوزات", Icons.Default.EventAvailable),
    CLIENTS("العملاء", Icons.Default.People),
    TREASURY("الخزنة", Icons.Default.AccountBalanceWallet),
    SETTINGS("الإدارة", Icons.Default.Settings),
}

class MainActivity : ComponentActivity() {
    private val openBookingsCounter = mutableIntStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        handleIncomingIntent(intent)
        BookingNotifier.ensureChannels(this)
        if (BookingNotifier.isAlertsEnabled(this)) {
            BookingAlarmReceiver.schedule(this)
            BookingMonitorService.start(this)
        }

        val api = ApiClient(applicationContext)
        setContent {
            JBeautyTheme {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                    JBeautyTabletApp(api, openBookingsSignal = openBookingsCounter.intValue)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent?.getStringExtra(BookingNotifier.EXTRA_OPEN_TAB) == BookingNotifier.TAB_BOOKINGS) {
            openBookingsCounter.intValue = openBookingsCounter.intValue + 1
            intent.removeExtra(BookingNotifier.EXTRA_OPEN_TAB)
        }
    }
}

@Composable
private fun JBeautyTabletApp(api: ApiClient, openBookingsSignal: Int = 0) {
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

    // Role & PIN Protection state (Cashier mode hides Treasury & Admin Settings)
    var userRole by remember { mutableStateOf("admin") } // admin | cashier
    var screenLocked by remember { mutableStateOf(false) }
    var showSnakeGame by remember { mutableStateOf(false) }
    var showPinModal by remember { mutableStateOf(false) }
    var pinInput by remember { mutableStateOf("") }
    var pinError by remember { mutableStateOf("") }
    val isAdmin = userRole == "admin"
    val visibleTabs = remember(isAdmin) {
        if (isAdmin) AppTab.entries else AppTab.entries.filter { it != AppTab.TREASURY && it != AppTab.SETTINGS }
    }
    LaunchedEffect(isAdmin) {
        if (!isAdmin && (activeTab == AppTab.TREASURY || activeTab == AppTab.SETTINGS)) {
            activeTab = AppTab.POS
        }
    }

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

    // Runtime notification permission request (Android 13+)
    val notifPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted && BookingNotifier.isAlertsEnabled(context)) {
            BookingMonitorService.start(context)
        }
    }

    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !BookingNotifier.hasNotificationPermission(context)
        ) {
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    LaunchedEffect(openBookingsSignal) {
        if (openBookingsSignal > 0) {
            activeTab = AppTab.BOOKINGS
            refreshAll()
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
                if (latest.pendingBookings > bootstrap.pendingBookings) {
                    withContext(Dispatchers.IO) {
                        BookingNotifier.checkAndNotifyNewBookings(context)
                    }
                    refreshKey++
                }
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

    val bgBrush = Brush.verticalGradient(listOf(JBeautyColors.BackgroundTop, JBeautyColors.BackgroundBottom))

    val contentBody: @Composable () -> Unit = {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(bgBrush),
        ) {
            if (loadingInitial && bootstrap.catalog.isEmpty()) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Image(
                            painter = painterResource(id = R.drawable.jbeauty_logo),
                            contentDescription = "Jbeauty BY.JUMANA",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.height(52.dp),
                        )
                        CircularProgressIndicator(color = JBeautyColors.BurgundyStart, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                    }
                }
            } else {
                AnimatedContent(
                    targetState = activeTab,
                    transitionSpec = {
                        (fadeIn(tween(180)) + slideInVertically(tween(180)) { it / 48 })
                            .togetherWith(fadeOut(tween(120)))
                    },
                    label = "tabTransition",
                ) { tab ->
                    when (tab) {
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
                            isAdmin = isAdmin,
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
    }

    if (isTablet) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .background(bgBrush)
                .windowInsetsPadding(WindowInsets.systemBars),
        ) {
            // Sleek, space-efficient Tablet Sidebar tailored for Samsung Tab A (2016)
            Surface(
                modifier = Modifier
                    .width(sidebarWidth)
                    .fillMaxHeight(),
                color = Color(0xFFFFFDFE),
                border = BorderStroke(1.dp, JBeautyColors.Border),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 9.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        // Top Burgundy accent bar
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(3.dp)
                                .clip(RoundedCornerShape(99.dp))
                                .background(Brush.horizontalGradient(listOf(JBeautyColors.BurgundyStart, JBeautyColors.BurgundyEnd))),
                        )
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = JBeautyColors.PeonySoft,
                            border = BorderStroke(1.dp, JBeautyColors.Border),
                            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Image(
                                    painter = painterResource(id = R.drawable.jbeauty_logo),
                                    contentDescription = "Jbeauty BY.JUMANA",
                                    contentScale = ContentScale.Fit,
                                    modifier = Modifier.height(34.dp).fillMaxWidth(),
                                )
                                Text(
                                    text = bootstrap.staff.firstOrNull()?.nameAr ?: "د. جومانه",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = JBeautyColors.TextSecondary,
                                )
                            }
                        }

                        HorizontalDivider(color = JBeautyColors.Border, modifier = Modifier.padding(vertical = 4.dp))

                        visibleTabs.forEach { tab ->
                            val selected = activeTab == tab
                            Surface(
                                onClick = { activeTab = tab },
                                shape = RoundedCornerShape(11.dp),
                                color = if (selected) JBeautyColors.PeonyMuted else Color.Transparent,
                                border = if (selected) BorderStroke(1.dp, JBeautyColors.BorderStrong) else null,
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
                                        tint = if (selected) JBeautyColors.BurgundyStart else JBeautyColors.TextSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Text(
                                        text = tab.label,
                                        fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold,
                                        fontSize = 13.sp,
                                        color = if (selected) JBeautyColors.BurgundyStart else JBeautyColors.TextPrimary,
                                        modifier = Modifier.weight(1f),
                                        maxLines = 1,
                                    )
                                    if (tab == AppTab.BOOKINGS && bootstrap.pendingBookings > 0) {
                                        Box(
                                            modifier = Modifier
                                                .size(18.dp)
                                                .clip(CircleShape)
                                                .background(JBeautyColors.BurgundyStart),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text("${bootstrap.pendingBookings}", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Compact Sync, Role Switcher & Screen Lock Footer
                    Surface(
                        color = JBeautyColors.SurfaceSoft,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 9.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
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
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        imageVector = Icons.Default.SportsEsports,
                                        contentDescription = "لعبة الثعبان",
                                        tint = JBeautyColors.BurgundyStart,
                                        modifier = Modifier
                                            .size(17.dp)
                                            .clickable { showSnakeGame = true },
                                    )
                                    Icon(
                                        imageVector = Icons.Default.Lock,
                                        contentDescription = "قفل الشاشة",
                                        tint = JBeautyColors.TextSecondary,
                                        modifier = Modifier
                                            .size(16.dp)
                                            .clickable {
                                                pinInput = ""
                                                pinError = ""
                                                screenLocked = true
                                            },
                                    )
                                }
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
                            Surface(
                                onClick = {
                                    if (isAdmin) {
                                        userRole = "cashier"
                                        Toast.makeText(context, "تم التبديل لوضع الكاشير (الخزنة والإدارة مقفولة)", Toast.LENGTH_SHORT).show()
                                    } else {
                                        pinInput = ""
                                        pinError = ""
                                        showPinModal = true
                                    }
                                },
                                shape = RoundedCornerShape(7.dp),
                                color = if (isAdmin) JBeautyColors.PeonySoft else Color.White,
                                border = BorderStroke(1.dp, JBeautyColors.Border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = if (isAdmin) "وضع: أدمن (قفل كاشير)" else "وضع: كاشير (فتح أدمن)",
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = JBeautyColors.Plum,
                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 5.dp),
                                )
                            }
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
            topBar = {
                Surface(
                    color = Color(0xFFFFFBFC),
                    border = BorderStroke(1.dp, JBeautyColors.Border),
                    modifier = Modifier.windowInsetsPadding(WindowInsets.statusBars),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Image(
                                painter = painterResource(id = R.drawable.jbeauty_logo),
                                contentDescription = "Jbeauty BY.JUMANA",
                                contentScale = ContentScale.Fit,
                                modifier = Modifier.height(28.dp),
                            )
                            Box(
                                modifier = Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(if (isOnline) JBeautyColors.Emerald else JBeautyColors.Amber),
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                onClick = { showSnakeGame = true },
                                modifier = Modifier.size(32.dp),
                            ) {
                                Icon(Icons.Default.SportsEsports, contentDescription = "لعبة الثعبان", tint = JBeautyColors.BurgundyStart, modifier = Modifier.size(18.dp))
                            }
                            IconButton(
                                onClick = {
                                    pinInput = ""
                                    pinError = ""
                                    screenLocked = true
                                },
                                modifier = Modifier.size(32.dp),
                            ) {
                                Icon(Icons.Default.Lock, contentDescription = "قفل", tint = JBeautyColors.Plum, modifier = Modifier.size(17.dp))
                            }
                        }
                    }
                }
            },
            bottomBar = {
                NavigationBar(containerColor = Color.White, tonalElevation = 0.dp) {
                    visibleTabs.forEach { tab ->
                        val selected = activeTab == tab
                        NavigationBarItem(
                            selected = selected,
                            onClick = { activeTab = tab },
                            icon = { Icon(tab.icon, contentDescription = tab.label, modifier = Modifier.size(20.dp)) },
                            label = { Text(tab.label, fontSize = 10.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal, maxLines = 1) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = JBeautyColors.BurgundyStart,
                                selectedTextColor = JBeautyColors.BurgundyStart,
                                indicatorColor = JBeautyColors.PeonyMuted,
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
            isAdmin = isAdmin,
            onDismiss = { activeReceipt = null },
            onChanged = { updated ->
                if (updated != null) activeReceipt = updated
                refreshAll()
            },
        )
    }

    if (showSnakeGame) {
        SnakeGameDialog(onDismiss = { showSnakeGame = false })
    }

    // Unlock Screen Overlay
    if (screenLocked) {
        Box(
            modifier = Modifier.fillMaxSize().background(bgBrush),
            contentAlignment = Alignment.Center,
        ) {
            Surface(
                shape = RoundedCornerShape(22.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.BorderStrong),
                modifier = Modifier.widthIn(max = 360.dp).padding(20.dp),
            ) {
                Column(
                    modifier = Modifier.padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.jbeauty_logo),
                        contentDescription = "Jbeauty BY.JUMANA",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.height(48.dp),
                    )
                    Text("الشاشة مقفولة", fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = JBeautyColors.Plum)
                        Text("أدخل رمز PIN لفتح الكاشير أو الإدارة", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                        OutlinedTextField(
                            value = pinInput,
                            onValueChange = { pinInput = it; pinError = "" },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                            placeholder = { Text("****") },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        if (pinError.isNotBlank()) {
                            Text(pinError, color = JBeautyColors.Rose, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                        Button(
                            colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                            modifier = Modifier.fillMaxWidth().height(44.dp),
                            onClick = {
                                val entered = pinInput.trim()
                                val aPin = bootstrap.settings.adminPin.ifBlank { "1234" }
                                val cPin = bootstrap.settings.cashierPin.ifBlank { "0000" }
                                when (entered) {
                                    aPin -> { userRole = "admin"; screenLocked = false; pinInput = "" }
                                    cPin -> { userRole = "cashier"; screenLocked = false; pinInput = "" }
                                    else -> { pinError = "رمز PIN غير صحيح" }
                                }
                            },
                        ) {
                            Text("فتح الشاشة", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

    // Admin PIN Switch Dialog
    if (showPinModal) {
        AlertDialog(
            onDismissRequest = { showPinModal = false },
            title = { Text("الدخول لوضع الأدمن", fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum, fontSize = 15.5.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("أدخل رمز الأدمن لفتح الخزنة والإعدادات:", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                    OutlinedTextField(
                        value = pinInput,
                        onValueChange = { pinInput = it; pinError = "" },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        placeholder = { Text("****") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (pinError.isNotBlank()) {
                        Text(pinError, color = JBeautyColors.Rose, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    onClick = {
                        val aPin = bootstrap.settings.adminPin.ifBlank { "1234" }
                        if (pinInput.trim() == aPin) {
                            userRole = "admin"
                            showPinModal = false
                            pinInput = ""
                        } else {
                            pinError = "رمز الأدمن غير صحيح"
                        }
                    },
                ) { Text("فتح") }
            },
            dismissButton = { TextButton(onClick = { showPinModal = false }) { Text("إلغاء") } },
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
