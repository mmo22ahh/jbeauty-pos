package clinic.jbeauty.pos.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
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
import clinic.jbeauty.pos.ui.components.CompactActionButton
import clinic.jbeauty.pos.ui.components.CompactPill
import clinic.jbeauty.pos.ui.components.CompactTextField
import clinic.jbeauty.pos.ui.components.StatusBadge
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun BookingsScreen(
    api: ApiClient,
    bootstrap: BootstrapData,
    refreshKey: Int,
    onCheckoutAppointment: (Appointment) -> Unit,
    onRefreshBootstrap: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val todayStr = remember { SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()) }
    var statusFilter by remember { mutableStateOf("today") }
    var appointments by remember { mutableStateOf<List<Appointment>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var showAddDialog by remember { mutableStateOf(false) }

    fun load() {
        scope.launch {
            loading = true
            try {
                val queryStatus = if (statusFilter == "today") "all" else statusFilter
                val raw = api.getAppointments(queryStatus)
                appointments = if (statusFilter == "today") {
                    raw.filter { it.appointmentDate == todayStr && it.status != "cancelled" }
                } else {
                    raw
                }
            } catch (_: Exception) {
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(refreshKey, statusFilter) { load() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("الحجوزات (${appointments.size})", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                CompactActionButton(
                    label = "نسخ رابط الحجز",
                    icon = Icons.Default.ContentCopy,
                    outlined = true,
                    onClick = {
                        val url = "${api.getBaseUrl()}/book"
                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("booking_link", url))
                        Toast.makeText(context, "تم نسخ رابط الحجز الأونلاين", Toast.LENGTH_SHORT).show()
                    },
                )
                CompactActionButton(
                    label = "حجز جديد",
                    icon = Icons.Default.Add,
                    onClick = { showAddDialog = true },
                )
                IconButton(onClick = { load() }, modifier = Modifier.size(34.dp)) {
                    Icon(Icons.Default.Refresh, contentDescription = "تحديث", tint = JBeautyColors.Plum, modifier = Modifier.size(19.dp))
                }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("today" to "اليوم", "all" to "الكل", "pending" to "قيد الانتظار", "confirmed" to "مؤكد", "completed" to "تم الحضور", "cancelled" to "ملغي").forEach { (k, lbl) ->
                CompactPill(label = lbl, selected = statusFilter == k, onClick = { statusFilter = k })
            }
        }

        if (loading && appointments.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = JBeautyColors.Plum, modifier = Modifier.size(28.dp))
            }
        } else if (appointments.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("لا توجد حجوزات في هذا القسم حالياً", color = JBeautyColors.TextMuted, fontSize = 13.sp)
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(appointments, key = { it.id }) { appt ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        text = "${appt.clientName} • ${appt.clientPhone}",
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 13.5.sp,
                                        color = JBeautyColors.TextPrimary,
                                    )
                                    StatusBadge(
                                        text = appointmentStatusLabel(appt.status),
                                        bg = when (appt.status) {
                                            "confirmed", "completed" -> JBeautyColors.EmeraldSoft
                                            "cancelled" -> JBeautyColors.RoseSoft
                                            else -> JBeautyColors.AmberSoft
                                        },
                                        fg = when (appt.status) {
                                            "confirmed", "completed" -> JBeautyColors.Emerald
                                            "cancelled" -> JBeautyColors.Rose
                                            else -> JBeautyColors.Amber
                                        },
                                    )
                                }
                                Text(
                                    text = "${appt.serviceNameAr} (${formatMoney(appt.price)})",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.5.sp,
                                    color = JBeautyColors.Plum,
                                )
                                Text(
                                    text = "${appt.appointmentDate} — ${formatTime12Ar(appt.appointmentTime)} • كود: ${appt.bookingCode}",
                                    fontSize = 11.5.sp,
                                    color = JBeautyColors.TextSecondary,
                                )
                            }

                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                if (appt.status == "pending") {
                                    CompactActionButton(
                                        label = "تأكيد",
                                        containerColor = JBeautyColors.Emerald,
                                        onClick = {
                                            scope.launch {
                                                try {
                                                    api.updateAppointmentStatus(appt.id, "confirmed")
                                                    load()
                                                    onRefreshBootstrap()
                                                } catch (_: Exception) {
                                                }
                                            }
                                        },
                                    )
                                }
                                if (appt.status != "cancelled" && appt.status != "completed") {
                                    CompactActionButton(
                                        label = "كاشير",
                                        icon = Icons.Default.PointOfSale,
                                        onClick = { onCheckoutAppointment(appt) },
                                    )
                                }
                                CompactActionButton(
                                    label = "واتساب",
                                    outlined = true,
                                    onClick = {
                                        val addrPart = bootstrap.settings.addressAr.trim().let { if (it.isNotBlank()) "\nالعنوان: $it" else "" }
                                        NativeShareUtils.openWhatsAppChat(
                                            context,
                                            appt.clientPhone,
                                            "أهلاً ${appt.clientName}، نؤكد موعدك في عيادة ${bootstrap.settings.clinicName} (د. جومانه)\nالجلسة: ${appt.serviceNameAr}\nاليوم: ${appt.appointmentDate} الساعة ${formatTime12Ar(appt.appointmentTime)}$addrPart\nفي انتظارك!"
                                        )
                                    },
                                )
                                if (appt.status != "cancelled") {
                                    IconButton(
                                        onClick = {
                                            scope.launch {
                                                try {
                                                    api.updateAppointmentStatus(appt.id, "cancelled")
                                                    load()
                                                    onRefreshBootstrap()
                                                } catch (_: Exception) {
                                                }
                                            }
                                        },
                                        modifier = Modifier.size(34.dp),
                                    ) {
                                        Icon(Icons.Default.Cancel, contentDescription = "إلغاء", tint = JBeautyColors.Rose, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAddDialog) {
        var name by remember { mutableStateOf("") }
        var phone by remember { mutableStateOf("") }
        var selectedService by remember { mutableStateOf(bootstrap.catalog.firstOrNull()) }
        var date by remember { mutableStateOf(SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())) }
        var time by remember { mutableStateOf("14:00") }
        var notes by remember { mutableStateOf("") }
        var serviceMenuExpanded by remember { mutableStateOf(false) }

        AlertDialog(
            onDismissRequest = { showAddDialog = false },
            title = { Text("تسجيل حجز جديد", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    CompactTextField(value = name, onValueChange = { name = it }, placeholder = "اسم العميلة", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = phone, onValueChange = { phone = it }, placeholder = "رقم الموبايل", keyboardType = KeyboardType.Phone, modifier = Modifier.fillMaxWidth())
                    Box {
                        CompactActionButton(
                            label = selectedService?.nameAr ?: "اختيار الجلسة",
                            outlined = true,
                            onClick = { serviceMenuExpanded = true },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        DropdownMenu(expanded = serviceMenuExpanded, onDismissRequest = { serviceMenuExpanded = false }) {
                            bootstrap.catalog.forEach { item ->
                                DropdownMenuItem(
                                    text = { Text("${item.nameAr} (${formatMoney(item.price)})", fontSize = 13.sp) },
                                    onClick = { selectedService = item; serviceMenuExpanded = false },
                                )
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        CompactTextField(value = date, onValueChange = { date = it }, placeholder = "YYYY-MM-DD", modifier = Modifier.weight(1f))
                        CompactTextField(value = time, onValueChange = { time = it }, placeholder = "14:00", modifier = Modifier.weight(1f))
                    }
                    CompactTextField(value = notes, onValueChange = { notes = it }, placeholder = "ملاحظات (اختياري)", modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    onClick = {
                        if (name.isBlank()) return@Button
                        scope.launch {
                            try {
                                api.createAppointment(
                                    clientName = name.trim(),
                                    clientPhone = phone.trim(),
                                    catalogId = selectedService?.id,
                                    serviceNameAr = selectedService?.nameAr ?: "جلسة",
                                    price = selectedService?.price ?: 0.0,
                                    staffId = bootstrap.staff.firstOrNull()?.id,
                                    date = date.trim(),
                                    time = time.trim(),
                                    notes = notes.trim(),
                                )
                                showAddDialog = false
                                load()
                                onRefreshBootstrap()
                            } catch (_: Exception) {
                            }
                        }
                    },
                ) { Text("حفظ الحجز") }
            },
            dismissButton = { TextButton(onClick = { showAddDialog = false }) { Text("إلغاء") } },
        )
    }
}
