package clinic.jbeauty.pos.ui.screens

import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.ui.components.CompactActionButton
import clinic.jbeauty.pos.ui.components.CompactPill
import clinic.jbeauty.pos.ui.components.CompactTextField
import clinic.jbeauty.pos.ui.components.StatusBadge
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch

@Composable
fun ClientsScreen(
    isTablet: Boolean,
    isAdmin: Boolean = true,
    api: ApiClient,
    bootstrap: BootstrapData,
    refreshKey: Int,
    onOpenInvoice: (Invoice) -> Unit,
    onRefreshBootstrap: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var subTab by remember { mutableStateOf("clients") }
    var query by remember { mutableStateOf("") }
    var clients by remember { mutableStateOf(bootstrap.clients) }
    var selectedClientId by remember { mutableStateOf<Int?>(null) }
    var details by remember { mutableStateOf<ClientDetails?>(null) }
    var loadingDetails by remember { mutableStateOf(false) }

    var allPackages by remember { mutableStateOf<List<ClientPackage>>(emptyList()) }
    var followups by remember { mutableStateOf<List<FollowupRecord>>(emptyList()) }
    var rebookingDue by remember { mutableStateOf<List<RebookingDueClient>>(emptyList()) }

    var showAddClient by remember { mutableStateOf(false) }
    var editingClient by remember { mutableStateOf<Client?>(null) }
    var showAddClinical by remember { mutableStateOf(false) }
    var deletingClient by remember { mutableStateOf<Client?>(null) }

    fun loadPackagesAndFollowups() {
        scope.launch {
            try { allPackages = api.getPackages() } catch (_: Exception) {}
            try { followups = api.getFollowups() } catch (_: Exception) {}
            try { rebookingDue = api.getRebookingDue() } catch (_: Exception) {}
        }
    }

    fun loadClients() {
        scope.launch {
            try {
                clients = api.getClients(query.trim())
            } catch (_: Exception) {
            }
        }
    }

    fun loadDetails(id: Int) {
        selectedClientId = id
        scope.launch {
            loadingDetails = true
            try {
                details = api.getClientDetails(id)
            } catch (_: Exception) {
            } finally {
                loadingDetails = false
            }
        }
    }

    LaunchedEffect(refreshKey, subTab) {
        loadClients()
        if (subTab != "clients") loadPackagesAndFollowups()
    }

    val listPane: @Composable (Modifier) -> Unit = { mod ->
        Column(modifier = mod, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("العملاء (${clients.size})", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)
                CompactActionButton(
                    label = "عميلة جديدة",
                    icon = Icons.Default.PersonAdd,
                    onClick = { showAddClient = true },
                )
            }

            CompactTextField(
                value = query,
                onValueChange = { query = it; loadClients() },
                placeholder = "ابحث بالاسم أو رقم الموبايل...",
                leadingIcon = Icons.Default.Search,
                modifier = Modifier.fillMaxWidth(),
            )

            LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.weight(1f)) {
                items(clients, key = { it.id }) { client ->
                    val selected = client.id == selectedClientId
                    Surface(
                        onClick = { loadDetails(client.id) },
                        shape = RoundedCornerShape(11.dp),
                        color = if (selected) JBeautyColors.PeonySoft else Color.White,
                        border = BorderStroke(if (selected) 1.5.dp else 1.dp, if (selected) JBeautyColors.Plum else JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 9.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(client.name, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, color = JBeautyColors.TextPrimary)
                                if (client.phone.isNotBlank()) {
                                    Text(client.phone, fontSize = 11.5.sp, color = JBeautyColors.TextSecondary)
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                if (client.balanceDue > 0.01) {
                                    StatusBadge("متبقي ${formatMoney(client.balanceDue)}", JBeautyColors.RoseSoft, JBeautyColors.Rose)
                                }
                                if (client.activePackages > 0) {
                                    StatusBadge("${client.activePackages} باقة", JBeautyColors.EmeraldSoft, JBeautyColors.Emerald)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    val detailPane: @Composable (Modifier) -> Unit = { mod ->
        Surface(
            modifier = mod,
            shape = RoundedCornerShape(14.dp),
            color = Color.White,
            border = BorderStroke(1.dp, JBeautyColors.Border),
        ) {
            if (loadingDetails) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = JBeautyColors.Plum, modifier = Modifier.size(26.dp))
                }
            } else if (details == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("اختار أي عميلة لعرض ملفها وفواتيرها وباقاتها", color = JBeautyColors.TextMuted, fontSize = 13.sp)
                }
            } else {
                val d = details!!
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (!isTablet) {
                        TextButton(onClick = { selectedClientId = null; details = null }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null)
                            Spacer(Modifier.width(4.dp))
                            Text("رجوع لقائمة العملاء")
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(d.client.name, style = MaterialTheme.typography.titleLarge, color = JBeautyColors.Plum)
                            Text(d.client.phone.ifBlank { "بدون رقم هاتف" }, color = JBeautyColors.TextSecondary, fontSize = 12.sp)
                        }
                        Row {
                            IconButton(onClick = { editingClient = d.client }, modifier = Modifier.size(34.dp)) {
                                Icon(Icons.Default.Edit, contentDescription = "تعديل", tint = JBeautyColors.Plum, modifier = Modifier.size(18.dp))
                            }
                            if (isAdmin) {
                                IconButton(onClick = { deletingClient = d.client }, modifier = Modifier.size(34.dp)) {
                                    Icon(Icons.Default.DeleteOutline, contentDescription = "حذف", tint = JBeautyColors.Rose, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }

                    if (d.client.skinType.isNotBlank() || d.client.allergies.isNotBlank() || d.client.notes.isNotBlank()) {
                        Surface(color = JBeautyColors.SurfaceSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                if (d.client.skinType.isNotBlank()) Text("نوع البشرة: ${d.client.skinType}", fontSize = 12.sp)
                                if (d.client.allergies.isNotBlank()) Text("حساسية: ${d.client.allergies}", fontSize = 12.sp, color = JBeautyColors.Rose)
                                if (d.client.notes.isNotBlank()) Text("ملاحظات: ${d.client.notes}", fontSize = 12.sp)
                            }
                        }
                    }

                    if (d.packages.isNotEmpty()) {
                        Text("الباقات والجلسات", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = JBeautyColors.Plum)
                        d.packages.forEach { pkg ->
                            Surface(color = JBeautyColors.PeonySoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(pkg.packageNameAr, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text("${pkg.usedSessions} / ${pkg.totalSessions} جلسات", fontSize = 11.5.sp, color = JBeautyColors.TextSecondary)
                                    }
                                    if (pkg.usedSessions < pkg.totalSessions) {
                                        CompactActionButton(
                                            label = "خصم جلسة",
                                            onClick = {
                                                scope.launch {
                                                    try {
                                                        api.redeemPackageSession(pkg.id, bootstrap.staff.firstOrNull()?.id)
                                                        loadDetails(d.client.id)
                                                        loadClients()
                                                    } catch (_: Exception) {
                                                    }
                                                }
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("الملف الطبي (${d.clinicalRecords.size})", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = JBeautyColors.Plum)
                        TextButton(onClick = { showAddClinical = true }, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)) {
                            Text("+ ملاحظة طبية", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    d.clinicalRecords.forEach { rec ->
                        Surface(color = JBeautyColors.SurfaceSoft, shape = RoundedCornerShape(9.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(9.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text("${rec.procedureName} ${if (rec.treatedArea.isNotBlank()) "• ${rec.treatedArea}" else ""}", fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                                if (rec.notes.isNotBlank()) Text(rec.notes, fontSize = 12.sp, color = JBeautyColors.TextSecondary)
                                if (rec.followupDate.isNotBlank()) Text("متابعة: ${rec.followupDate}", fontSize = 11.sp, color = JBeautyColors.Plum)
                            }
                        }
                    }

                    Text("الفواتير (${d.invoices.size})", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = JBeautyColors.Plum)
                    d.invoices.forEach { inv ->
                        Surface(
                            onClick = { onOpenInvoice(inv) },
                            color = Color.White,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, JBeautyColors.Border),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column {
                                    Text(inv.invoiceNo, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text(formatDateTimeShort(inv.createdAt), fontSize = 11.sp, color = JBeautyColors.TextSecondary)
                                }
                                Text(formatMoney(inv.total), fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                            }
                        }
                    }
                }
            }
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            listOf(
                "clients" to "العملاء والملف الطبي",
                "packages" to "باقات الجلسات",
                "followups" to "المتابعات وتذكير العودة",
            ).forEach { (k, lbl) ->
                CompactPill(label = lbl, selected = subTab == k, onClick = { subTab = k })
            }
        }

        when (subTab) {
            "clients" -> {
                if (isTablet) {
                    Row(modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        listPane(Modifier.weight(1f).fillMaxHeight())
                        detailPane(Modifier.weight(1.2f).fillMaxHeight())
                    }
                } else {
                    Box(modifier = Modifier.weight(1f).fillMaxWidth().padding(10.dp)) {
                        if (selectedClientId != null) detailPane(Modifier.fillMaxSize()) else listPane(Modifier.fillMaxSize())
                    }
                }
            }
            "packages" -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (allPackages.isEmpty()) {
                        item {
                            Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                                Text("لا توجد باقات جلسات مسجلة بعد — تُنشأ تلقائياً عند بيع أي باقة من الكاشير.", color = JBeautyColors.TextMuted, fontSize = 13.sp)
                            }
                        }
                    } else {
                        items(allPackages, key = { it.id }) { pkg ->
                            val rem = (pkg.totalSessions - pkg.usedSessions).coerceAtLeast(0)
                            val pct = if (pkg.totalSessions > 0) pkg.usedSessions.toFloat() / pkg.totalSessions.toFloat() else 0f
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, JBeautyColors.Border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(pkg.packageNameAr, fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                                            Text("${pkg.clientName} • ${pkg.clientPhone}", fontSize = 11.5.sp, color = JBeautyColors.TextSecondary)
                                        }
                                        StatusBadge(
                                            text = if (rem > 0) "متبقي $rem جلسات" else "مكتملة",
                                            bg = if (rem > 0) JBeautyColors.EmeraldSoft else JBeautyColors.PeonySoft,
                                            fg = if (rem > 0) JBeautyColors.Emerald else JBeautyColors.Plum,
                                        )
                                    }
                                    LinearProgressIndicator(
                                        progress = { pct.coerceIn(0f, 1f) },
                                        color = JBeautyColors.Plum,
                                        trackColor = JBeautyColors.PeonySoft,
                                        modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(99.dp)),
                                    )
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Text("${pkg.usedSessions} / ${pkg.totalSessions} جلسات مستخدمة", fontSize = 11.5.sp, color = JBeautyColors.TextSecondary)
                                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            if (pkg.usedSessions > 0) {
                                                CompactActionButton(
                                                    label = "تراجع",
                                                    outlined = true,
                                                    onClick = {
                                                        scope.launch {
                                                            try {
                                                                api.undoPackageSession(pkg.id)
                                                                loadPackagesAndFollowups()
                                                                onRefreshBootstrap()
                                                            } catch (e: Exception) {
                                                                Toast.makeText(context, e.message ?: "تعذر التراجع", Toast.LENGTH_SHORT).show()
                                                            }
                                                        }
                                                    },
                                                )
                                            }
                                            if (rem > 0) {
                                                CompactActionButton(
                                                    label = "خصم جلسة",
                                                    onClick = {
                                                        scope.launch {
                                                            try {
                                                                api.redeemPackageSession(pkg.id, bootstrap.staff.firstOrNull()?.id)
                                                                loadPackagesAndFollowups()
                                                                onRefreshBootstrap()
                                                                Toast.makeText(context, "تم خصم جلسة من ${pkg.packageNameAr}", Toast.LENGTH_SHORT).show()
                                                            } catch (e: Exception) {
                                                                Toast.makeText(context, e.message ?: "تعذر خصم الجلسة", Toast.LENGTH_SHORT).show()
                                                            }
                                                        }
                                                    },
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    item {
                        Text("مواعيد المتابعة الطبية (${followups.size})", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                    }
                    if (followups.isEmpty()) {
                        item {
                            Text("لا توجد مواعيد متابعة طبية مسجلة بعد.", color = JBeautyColors.TextMuted, fontSize = 12.sp, modifier = Modifier.padding(vertical = 6.dp))
                        }
                    } else {
                        items(followups, key = { it.id }) { rec ->
                            Surface(
                                shape = RoundedCornerShape(11.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, JBeautyColors.Border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(modifier = Modifier.padding(10.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${rec.clientName} • ${rec.clientPhone}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text("${rec.procedureName} • المتابعة: ${rec.followupDate}", fontSize = 11.5.sp, color = JBeautyColors.TextSecondary)
                                    }
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        CompactActionButton(
                                            label = "واتساب",
                                            outlined = true,
                                            onClick = {
                                                NativeShareUtils.openWhatsAppChat(
                                                    context,
                                                    rec.clientPhone,
                                                    "أهلاً ${rec.clientName}، بنطمن عليكي من عيادة ${bootstrap.settings.clinicName} بعد جلسة ${rec.procedureName} وبنفكرك بميعاد المتابعة يوم ${rec.followupDate}. تحبي نأكدلك المعاد؟"
                                                )
                                            },
                                        )
                                        CompactActionButton(
                                            label = if (rec.followupDone) "تمت ✓" else "تحديد كتم",
                                            containerColor = if (rec.followupDone) JBeautyColors.Emerald else JBeautyColors.Plum,
                                            onClick = {
                                                scope.launch {
                                                    try {
                                                        api.toggleFollowupDone(rec.id, !rec.followupDone)
                                                        loadPackagesAndFollowups()
                                                    } catch (_: Exception) {}
                                                }
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item {
                        Spacer(Modifier.height(6.dp))
                        Text("تذكير بالعودة — عميلات مرّ 25+ يوم على آخر زيارة (${rebookingDue.size})", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                    }
                    if (rebookingDue.isEmpty()) {
                        item {
                            Text("كل العميلات زياراتهم قريبة أو لديهم حجوزات قادمة حالياً.", color = JBeautyColors.TextMuted, fontSize = 12.sp, modifier = Modifier.padding(vertical = 6.dp))
                        }
                    } else {
                        items(rebookingDue, key = { it.clientId }) { r ->
                            Surface(
                                shape = RoundedCornerShape(11.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, JBeautyColors.Border),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(modifier = Modifier.padding(10.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${r.clientName} • ${r.clientPhone}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text("${r.lastServiceAr.ifBlank { "جلسة عناية" }} • آخر زيارة: ${r.lastVisit} (منذ ${r.daysSince} يوم)", fontSize = 11.5.sp, color = JBeautyColors.TextSecondary)
                                    }
                                    CompactActionButton(
                                        label = "تذكير واتساب",
                                        onClick = {
                                            val svc = r.lastServiceAr.ifBlank { "جلسة العناية بالبشرة" }
                                            NativeShareUtils.openWhatsAppChat(
                                                context,
                                                r.clientPhone,
                                                "أهلاً ${r.clientName} 🩷 وحشتينا في عيادة ${bootstrap.settings.clinicName} (د. جومانه)! عدى حوالي ${r.daysSince} يوم على آخر جلسة ($svc)، تحبي نحجزلك معاد متابعة الأسبوع ده؟"
                                            )
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAddClient || editingClient != null) {
        val editing = editingClient
        var name by remember(editing) { mutableStateOf(editing?.name ?: "") }
        var phone by remember(editing) { mutableStateOf(editing?.phone ?: "") }
        var skinType by remember(editing) { mutableStateOf(editing?.skinType ?: "") }
        var allergies by remember(editing) { mutableStateOf(editing?.allergies ?: "") }
        var notes by remember(editing) { mutableStateOf(editing?.notes ?: "") }

        AlertDialog(
            onDismissRequest = { showAddClient = false; editingClient = null },
            title = { Text(if (editing == null) "إضافة عميلة جديدة" else "تعديل بيانات العميلة", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    CompactTextField(value = name, onValueChange = { name = it }, placeholder = "الاسم", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = phone, onValueChange = { phone = it }, placeholder = "رقم الموبايل", keyboardType = KeyboardType.Phone, modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = skinType, onValueChange = { skinType = it }, placeholder = "نوع البشرة (اختياري)", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = allergies, onValueChange = { allergies = it }, placeholder = "حساسية (اختياري)", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = notes, onValueChange = { notes = it }, placeholder = "ملاحظات", modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    onClick = {
                        if (name.isBlank()) return@Button
                        scope.launch {
                            try {
                                if (editing == null) {
                                    api.createClient(name.trim(), phone.trim(), skinType.trim(), allergies.trim(), notes.trim())
                                } else {
                                    api.updateClient(editing.id, name.trim(), phone.trim(), skinType.trim(), allergies.trim(), notes.trim())
                                    loadDetails(editing.id)
                                }
                                showAddClient = false
                                editingClient = null
                                loadClients()
                                onRefreshBootstrap()
                            } catch (_: Exception) {
                            }
                        }
                    },
                ) { Text("حفظ") }
            },
            dismissButton = { TextButton(onClick = { showAddClient = false; editingClient = null }) { Text("إلغاء") } },
        )
    }

    if (showAddClinical && details != null) {
        var proc by remember { mutableStateOf("") }
        var area by remember { mutableStateOf("") }
        var notes by remember { mutableStateOf("") }
        var followup by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAddClinical = false },
            title = { Text("إضافة ملاحظة طبية", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    CompactTextField(value = proc, onValueChange = { proc = it }, placeholder = "الإجراء / الجلسة", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = area, onValueChange = { area = it }, placeholder = "المنطقة المعالجة", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = notes, onValueChange = { notes = it }, placeholder = "ملاحظات د. جومانه", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = followup, onValueChange = { followup = it }, placeholder = "تاريخ المتابعة (2026-12-25)", modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    onClick = {
                        if (proc.isBlank()) return@Button
                        scope.launch {
                            try {
                                api.createClinicalRecord(details!!.client.id, proc.trim(), area.trim(), notes.trim(), followup.trim())
                                showAddClinical = false
                                loadDetails(details!!.client.id)
                            } catch (_: Exception) {
                            }
                        }
                    },
                ) { Text("حفظ") }
            },
            dismissButton = { TextButton(onClick = { showAddClinical = false }) { Text("إلغاء") } },
        )
    }

    deletingClient?.let { c ->
        AlertDialog(
            onDismissRequest = { deletingClient = null },
            title = { Text("حذف العميلة؟", fontSize = 15.sp) },
            text = { Text("سيتم حذف بيانات العميلة ${c.name}.", fontSize = 13.sp) },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Rose),
                    onClick = {
                        scope.launch {
                            try {
                                api.deleteClient(c.id)
                                deletingClient = null
                                details = null
                                selectedClientId = null
                                loadClients()
                                onRefreshBootstrap()
                            } catch (_: Exception) {
                            }
                        }
                    },
                ) { Text("حذف") }
            },
            dismissButton = { TextButton(onClick = { deletingClient = null }) { Text("إلغاء") } },
        )
    }
}
