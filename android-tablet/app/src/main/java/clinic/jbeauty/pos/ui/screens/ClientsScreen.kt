package clinic.jbeauty.pos.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.ui.components.StatusBadge
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch

@Composable
fun ClientsScreen(
    isTablet: Boolean,
    api: ApiClient,
    bootstrap: BootstrapData,
    refreshKey: Int,
    onOpenInvoice: (Invoice) -> Unit,
    onRefreshBootstrap: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var clients by remember { mutableStateOf(bootstrap.clients) }
    var selectedClientId by remember { mutableStateOf<Int?>(null) }
    var details by remember { mutableStateOf<ClientDetails?>(null) }
    var loadingDetails by remember { mutableStateOf(false) }

    var showAddClient by remember { mutableStateOf(false) }
    var editingClient by remember { mutableStateOf<Client?>(null) }
    var showAddClinical by remember { mutableStateOf(false) }
    var deletingClient by remember { mutableStateOf<Client?>(null) }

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

    LaunchedEffect(refreshKey) { loadClients() }

    val listPane: @Composable (Modifier) -> Unit = { mod ->
        Column(modifier = mod, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("العملاء (${clients.size})", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)
                Button(
                    onClick = { showAddClient = true },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                ) {
                    Icon(Icons.Default.PersonAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("عميلة جديدة", fontWeight = FontWeight.Bold)
                }
            }

            OutlinedTextField(
                value = query,
                onValueChange = { query = it; loadClients() },
                placeholder = { Text("ابحث بالاسم أو رقم الموبايل...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White),
                modifier = Modifier.fillMaxWidth(),
            )

            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                items(clients, key = { it.id }) { client ->
                    val selected = client.id == selectedClientId
                    Surface(
                        onClick = { loadDetails(client.id) },
                        shape = RoundedCornerShape(14.dp),
                        color = if (selected) JBeautyColors.PeonySoft else Color.White,
                        border = BorderStroke(if (selected) 1.5.dp else 1.dp, if (selected) JBeautyColors.Plum else JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(client.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = JBeautyColors.TextPrimary)
                                if (client.phone.isNotBlank()) {
                                    Text(client.phone, fontSize = 13.sp, color = JBeautyColors.TextSecondary)
                                }
                            }
                            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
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
            shape = RoundedCornerShape(20.dp),
            color = Color.White,
            border = BorderStroke(1.dp, JBeautyColors.Border),
        ) {
            if (loadingDetails) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = JBeautyColors.Plum)
                }
            } else if (details == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("اختار أي عميلة لعرض ملفها وفواتيرها وباقاتها", color = JBeautyColors.TextMuted)
                }
            } else {
                val d = details!!
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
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
                            Text(d.client.phone.ifBlank { "بدون رقم هاتف" }, color = JBeautyColors.TextSecondary)
                        }
                        Row {
                            IconButton(onClick = { editingClient = d.client }) {
                                Icon(Icons.Default.Edit, contentDescription = "تعديل", tint = JBeautyColors.Plum)
                            }
                            IconButton(onClick = { deletingClient = d.client }) {
                                Icon(Icons.Default.DeleteOutline, contentDescription = "حذف", tint = JBeautyColors.Rose)
                            }
                        }
                    }

                    if (d.client.skinType.isNotBlank() || d.client.allergies.isNotBlank() || d.client.notes.isNotBlank()) {
                        Surface(color = JBeautyColors.SurfaceSoft, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                if (d.client.skinType.isNotBlank()) Text("نوع البشرة: ${d.client.skinType}", fontSize = 13.sp)
                                if (d.client.allergies.isNotBlank()) Text("حساسية: ${d.client.allergies}", fontSize = 13.sp, color = JBeautyColors.Rose)
                                if (d.client.notes.isNotBlank()) Text("ملاحظات: ${d.client.notes}", fontSize = 13.sp)
                            }
                        }
                    }

                    // Active packages
                    if (d.packages.isNotEmpty()) {
                        Text("الباقات والجلسات", fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                        d.packages.forEach { pkg ->
                            Surface(
                                color = JBeautyColors.PeonySoft,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(pkg.packageNameAr, fontWeight = FontWeight.Bold)
                                        Text("تم استخدام ${pkg.usedSessions} من ${pkg.totalSessions} جلسات", fontSize = 13.sp, color = JBeautyColors.TextSecondary)
                                    }
                                    if (pkg.usedSessions < pkg.totalSessions) {
                                        Button(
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
                                            colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                                            shape = RoundedCornerShape(10.dp),
                                        ) { Text("خصم جلسة") }
                                    }
                                }
                            }
                        }
                    }

                    // Clinical notes
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("الملف الطبي والجلسات (${d.clinicalRecords.size})", fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                        TextButton(onClick = { showAddClinical = true }) { Text("+ إضافة ملاحظة طبية") }
                    }
                    d.clinicalRecords.forEach { rec ->
                        Surface(color = JBeautyColors.SurfaceSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text("${rec.procedureName} ${if (rec.treatedArea.isNotBlank()) "• ${rec.treatedArea}" else ""}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                if (rec.notes.isNotBlank()) Text(rec.notes, fontSize = 13.sp, color = JBeautyColors.TextSecondary)
                                if (rec.followupDate.isNotBlank()) Text("موعد المتابعة: ${rec.followupDate}", fontSize = 12.sp, color = JBeautyColors.Plum)
                            }
                        }
                    }

                    // Invoices
                    Text("الفواتير (${d.invoices.size})", fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                    d.invoices.forEach { inv ->
                        Surface(
                            onClick = { onOpenInvoice(inv) },
                            color = Color.White,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, JBeautyColors.Border),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column {
                                    Text(inv.invoiceNo, fontWeight = FontWeight.Bold)
                                    Text(formatDateTimeShort(inv.createdAt), fontSize = 12.sp, color = JBeautyColors.TextSecondary)
                                }
                                Text(formatMoney(inv.total), fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                            }
                        }
                    }
                }
            }
        }
    }

    if (isTablet) {
        Row(modifier = Modifier.fillMaxSize().padding(18.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            listPane(Modifier.weight(1f).fillMaxHeight())
            detailPane(Modifier.weight(1.25f).fillMaxHeight())
        }
    } else {
        Box(modifier = Modifier.fillMaxSize().padding(14.dp)) {
            if (selectedClientId != null) detailPane(Modifier.fillMaxSize()) else listPane(Modifier.fillMaxSize())
        }
    }

    // Add / Edit Client Dialog
    if (showAddClient || editingClient != null) {
        val editing = editingClient
        var name by remember(editing) { mutableStateOf(editing?.name ?: "") }
        var phone by remember(editing) { mutableStateOf(editing?.phone ?: "") }
        var skinType by remember(editing) { mutableStateOf(editing?.skinType ?: "") }
        var allergies by remember(editing) { mutableStateOf(editing?.allergies ?: "") }
        var notes by remember(editing) { mutableStateOf(editing?.notes ?: "") }

        AlertDialog(
            onDismissRequest = { showAddClient = false; editingClient = null },
            title = { Text(if (editing == null) "إضافة عميلة جديدة" else "تعديل بيانات العميلة", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("الاسم") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("رقم الموبايل") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = skinType, onValueChange = { skinType = it }, label = { Text("نوع البشرة (اختياري)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = allergies, onValueChange = { allergies = it }, label = { Text("حساسية أو تنبيهات (اختياري)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = notes, onValueChange = { notes = it }, label = { Text("ملاحظات") }, singleLine = true, modifier = Modifier.fillMaxWidth())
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
            title = { Text("إضافة ملاحظة طبية للجلسة", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = proc, onValueChange = { proc = it }, label = { Text("الإجراء / الجلسة") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = area, onValueChange = { area = it }, label = { Text("المنطقة المعالجة") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = notes, onValueChange = { notes = it }, label = { Text("ملاحظات د. جومانه") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = followup, onValueChange = { followup = it }, label = { Text("تاريخ المتابعة (مثال 2026-12-25)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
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
            title = { Text("حذف العميلة؟") },
            text = { Text("سيتم حذف بيانات العميلة ${c.name}.") },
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
