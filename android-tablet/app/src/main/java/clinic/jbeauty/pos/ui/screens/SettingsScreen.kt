package clinic.jbeauty.pos.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    api: ApiClient,
    bootstrap: BootstrapData,
    onRefreshBootstrap: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var subTab by remember { mutableStateOf("schedule") } // schedule | catalog | clinic
    var form by remember(bootstrap.settings) { mutableStateOf(bootstrap.settings) }
    var saving by remember { mutableStateOf(false) }
    var savedMsg by remember { mutableStateOf<String?>(null) }

    // Catalog dialog state
    var showAddService by remember { mutableStateOf(false) }
    var editingService by remember { mutableStateOf<CatalogItem?>(null) }

    val closedDaysSet = remember(form.closedDays) {
        form.closedDays.split(",").mapNotNull { it.trim().toIntOrNull() }.toSet()
    }

    fun toggleClosedDay(dayIdx: Int) {
        val next = closedDaysSet.toMutableSet()
        if (next.contains(dayIdx)) next.remove(dayIdx) else next.add(dayIdx)
        form = form.copy(closedDays = next.sorted().joinToString(","))
    }

    fun saveSettings() {
        scope.launch {
            saving = true
            savedMsg = null
            try {
                api.updateSettings(form)
                savedMsg = "تم الحفظ بنجاح"
                onRefreshBootstrap()
            } catch (e: Exception) {
                Toast.makeText(context, e.message ?: "تعذر الحفظ", Toast.LENGTH_SHORT).show()
            } finally {
                saving = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text("الإدارة والإعدادات", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                "schedule" to "مواعيد العمل وصفحة الحجز",
                "catalog" to "الخدمات والأسعار",
                "clinic" to "بيانات العيادة",
            ).forEach { (k, lbl) ->
                FilterChip(
                    selected = subTab == k,
                    onClick = { subTab = k; savedMsg = null },
                    label = { Text(lbl, fontWeight = FontWeight.Bold) },
                )
            }
        }

        if (subTab == "schedule") {
            // Card 1: Work Hours & Off Days
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Default.Schedule, contentDescription = null, tint = JBeautyColors.Plum)
                        Text("مواعيد العمل وأيام الإجازة", style = MaterialTheme.typography.titleMedium, color = JBeautyColors.Plum)
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        HourDropdown(
                            label = "بفتح من الساعة",
                            selectedHour = form.openHour,
                            onSelect = { form = form.copy(openHour = it) },
                            modifier = Modifier.weight(1f),
                        )
                        HourDropdown(
                            label = "بقفل الساعة",
                            selectedHour = form.closeHour,
                            onSelect = { form = form.copy(closeHour = it) },
                            modifier = Modifier.weight(1f),
                        )
                    }

                    Text("أيام الأسبوع (اضغط على أي يوم عشان تخليه إجازة أو يوم عمل):", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(
                            6 to "السبت",
                            0 to "الأحد",
                            1 to "الإثنين",
                            2 to "الثلاثاء",
                            3 to "الأربعاء",
                            4 to "الخميس",
                            5 to "الجمعة",
                        ).forEach { (dayIdx, label) ->
                            val isOff = closedDaysSet.contains(dayIdx)
                            Surface(
                                onClick = { toggleClosedDay(dayIdx) },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(13.dp),
                                color = if (isOff) JBeautyColors.RoseSoft else JBeautyColors.EmeraldSoft,
                                border = BorderStroke(1.5.dp, if (isOff) JBeautyColors.RoseBorder else JBeautyColors.EmeraldBorder),
                            ) {
                                Column(
                                    modifier = Modifier.padding(vertical = 12.dp, horizontal = 4.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    Text(label, fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = if (isOff) JBeautyColors.Rose else JBeautyColors.Emerald)
                                    Text(if (isOff) "إجازة" else "عمل", fontWeight = FontWeight.Bold, fontSize = 11.5.sp, color = if (isOff) JBeautyColors.Rose else JBeautyColors.Emerald)
                                }
                            }
                        }
                    }
                }
            }

            // Card 2: Online Booking Page Settings
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("إعدادات صفحة الحجز الأونلاين", style = MaterialTheme.typography.titleMedium, color = JBeautyColors.Plum)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = {
                                    val url = "${api.getBaseUrl()}/book"
                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                    cm.setPrimaryClip(ClipData.newPlainText("booking_link", url))
                                    Toast.makeText(context, "تم نسخ الرابط", Toast.LENGTH_SHORT).show()
                                },
                                shape = RoundedCornerShape(10.dp),
                            ) { Text("نسخ الرابط", fontWeight = FontWeight.Bold) }
                            OutlinedButton(
                                onClick = {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("${api.getBaseUrl()}/book")))
                                },
                                shape = RoundedCornerShape(10.dp),
                            ) { Text("معاينة", fontWeight = FontWeight.Bold) }
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Surface(
                            color = JBeautyColors.SurfaceSoft,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("استقبال الحجوزات أونلاين", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Switch(checked = form.bookingEnabled, onCheckedChange = { form = form.copy(bookingEnabled = it) })
                            }
                        }
                        Surface(
                            color = JBeautyColors.SurfaceSoft,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("إظهار الأسعار للعميلات", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Switch(checked = form.bookingShowPrices, onCheckedChange = { form = form.copy(bookingShowPrices = it) })
                            }
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedTextField(
                            value = form.phone,
                            onValueChange = { form = form.copy(phone = it) },
                            label = { Text("رقم واتساب العيادة") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = form.addressAr,
                            onValueChange = { form = form.copy(addressAr = it) },
                            label = { Text("العنوان الظاهر في الحجز") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        OutlinedTextField(
                            value = form.bookingNoticeAr,
                            onValueChange = { form = form.copy(bookingNoticeAr = it) },
                            label = { Text("تنبيه أعلى الصفحة (اختياري)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = form.bookingConfirmMsgAr,
                            onValueChange = { form = form.copy(bookingConfirmMsgAr = it) },
                            label = { Text("رسالة بعد تأكيد الحجز (اختياري)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }

                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Button(
                            onClick = { saveSettings() },
                            enabled = !saving,
                            colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.height(50.dp),
                        ) {
                            Icon(Icons.Default.Save, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(if (saving) "جاري الحفظ..." else "حفظ المواعيد والتعديلات", fontWeight = FontWeight.Bold)
                        }
                        savedMsg?.let {
                            Text(it, color = JBeautyColors.Emerald, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        if (subTab == "catalog") {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("الخدمات والباقات (${bootstrap.catalog.size})", style = MaterialTheme.typography.titleMedium, color = JBeautyColors.Plum)
                Button(
                    onClick = { showAddService = true },
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("إضافة خدمة أو باقة", fontWeight = FontWeight.Bold)
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                bootstrap.catalog.forEach { item ->
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.nameAr, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                Text(
                                    "${item.categoryAr} • ${if (item.sessionsCount > 1) "${item.sessionsCount} جلسات" else "${item.durationMin} دقيقة"}",
                                    fontSize = 13.sp,
                                    color = JBeautyColors.TextSecondary,
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(formatMoney(item.price), fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum, fontSize = 15.sp)
                                IconButton(onClick = { editingService = item }) {
                                    Icon(Icons.Default.Edit, contentDescription = "تعديل", tint = JBeautyColors.Plum)
                                }
                                IconButton(onClick = {
                                    scope.launch {
                                        try {
                                            api.deleteCatalogItem(item.id)
                                            onRefreshBootstrap()
                                        } catch (_: Exception) {
                                        }
                                    }
                                }) {
                                    Icon(Icons.Default.DeleteOutline, contentDescription = "حذف", tint = JBeautyColors.Rose)
                                }
                            }
                        }
                    }
                }
            }
        }

        if (subTab == "clinic") {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("بيانات العيادة والفاتورة", style = MaterialTheme.typography.titleMedium, color = JBeautyColors.Plum)
                    OutlinedTextField(value = form.clinicName, onValueChange = { form = form.copy(clinicName = it) }, label = { Text("اسم العيادة") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = form.taglineAr, onValueChange = { form = form.copy(taglineAr = it) }, label = { Text("الوصف") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = form.receiptFooterAr, onValueChange = { form = form.copy(receiptFooterAr = it) }, label = { Text("رسالة أسفل الفاتورة") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Button(
                            onClick = { saveSettings() },
                            enabled = !saving,
                            colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                            shape = RoundedCornerShape(12.dp),
                        ) { Text("حفظ البيانات", fontWeight = FontWeight.Bold) }
                        savedMsg?.let { Text(it, color = JBeautyColors.Emerald, fontWeight = FontWeight.Bold) }
                    }
                }
            }
        }
    }

    if (showAddService || editingService != null) {
        val editing = editingService
        var name by remember(editing) { mutableStateOf(editing?.nameAr ?: "") }
        var category by remember(editing) { mutableStateOf(editing?.categoryAr ?: "العناية بالبشرة") }
        var price by remember(editing) { mutableStateOf(editing?.price?.toString() ?: "") }
        var duration by remember(editing) { mutableStateOf((editing?.durationMin ?: 30).toString()) }
        var sessions by remember(editing) { mutableStateOf((editing?.sessionsCount ?: 1).toString()) }
        var type by remember(editing) { mutableStateOf(editing?.type ?: "service") }

        AlertDialog(
            onDismissRequest = { showAddService = false; editingService = null },
            title = { Text(if (editing == null) "إضافة خدمة أو باقة" else "تعديل الخدمة", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(selected = type == "service", onClick = { type = "service"; sessions = "1" }, label = { Text("جلسة") })
                        FilterChip(selected = type == "package", onClick = { type = "package"; if (sessions == "1") sessions = "4" }, label = { Text("باقة") })
                        FilterChip(selected = type == "product", onClick = { type = "product"; sessions = "1" }, label = { Text("منتج") })
                    }
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("اسم الخدمة") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = category, onValueChange = { category = it }, label = { Text("القسم") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = price, onValueChange = { price = it }, label = { Text("السعر (ج.م)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f))
                        OutlinedTextField(value = duration, onValueChange = { duration = it }, label = { Text("المدة (دقيقة)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f))
                    }
                    if (type == "package") {
                        OutlinedTextField(value = sessions, onValueChange = { sessions = it }, label = { Text("عدد الجلسات") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    onClick = {
                        val p = price.toDoubleOrNull() ?: 0.0
                        if (name.isBlank()) return@Button
                        scope.launch {
                            try {
                                if (editing == null) {
                                    api.createCatalogItem(type, category.trim(), name.trim(), p, duration.toIntOrNull() ?: 30, sessions.toIntOrNull() ?: 1)
                                } else {
                                    api.updateCatalogItem(editing.id, type, category.trim(), name.trim(), p, duration.toIntOrNull() ?: 30, sessions.toIntOrNull() ?: 1)
                                }
                                showAddService = false
                                editingService = null
                                onRefreshBootstrap()
                            } catch (_: Exception) {
                            }
                        }
                    },
                ) { Text("حفظ") }
            },
            dismissButton = { TextButton(onClick = { showAddService = false; editingService = null }) { Text("إلغاء") } },
        )
    }
}

@Composable
private fun HourDropdown(label: String, selectedHour: Int, onSelect: (Int) -> Unit, modifier: Modifier) {
    var expanded by remember { mutableStateOf(false) }
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
        Box {
            OutlinedButton(
                onClick = { expanded = true },
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().height(50.dp),
            ) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text(formatHour12Ar(selectedHour), fontWeight = FontWeight.Bold, color = JBeautyColors.TextPrimary)
                    Icon(Icons.Default.ArrowDropDown, contentDescription = null, tint = JBeautyColors.Plum)
                }
            }
            DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                (7..23).forEach { h ->
                    DropdownMenuItem(
                        text = { Text(formatHour12Ar(h), fontWeight = if (h == selectedHour) FontWeight.ExtraBold else FontWeight.Normal) },
                        onClick = { onSelect(h); expanded = false },
                    )
                }
            }
        }
    }
}
