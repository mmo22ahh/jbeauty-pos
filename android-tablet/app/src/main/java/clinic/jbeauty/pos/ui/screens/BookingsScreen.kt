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
import androidx.compose.foundation.text.KeyboardOptions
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

    var statusFilter by remember { mutableStateOf("all") }
    var appointments by remember { mutableStateOf<List<Appointment>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var showAddDialog by remember { mutableStateOf(false) }

    fun load() {
        scope.launch {
            loading = true
            try {
                appointments = api.getAppointments(statusFilter)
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
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text("الحجوزات", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)
                Text("الحجوزات الأونلاين ومواعيد العيادة", style = MaterialTheme.typography.bodyMedium)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = {
                        val url = "${api.getBaseUrl()}/book"
                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("booking_link", url))
                        Toast.makeText(context, "تم نسخ رابط الحجز الأونلاين", Toast.LENGTH_SHORT).show()
                    },
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("نسخ رابط الحجز", fontWeight = FontWeight.Bold)
                }
                Button(
                    onClick = { showAddDialog = true },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                ) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("حجز جديد", fontWeight = FontWeight.Bold)
                }
                IconButton(onClick = { load() }) {
                    Icon(Icons.Default.Refresh, contentDescription = "تحديث", tint = JBeautyColors.Plum)
                }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("all" to "الكل", "pending" to "قيد الانتظار", "confirmed" to "مؤكد", "completed" to "تم الحضور", "cancelled" to "ملغي").forEach { (k, lbl) ->
                FilterChip(
                    selected = statusFilter == k,
                    onClick = { statusFilter = k },
                    label = { Text(lbl, fontWeight = FontWeight.Bold) },
                )
            }
        }

        if (loading && appointments.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = JBeautyColors.Plum)
            }
        } else if (appointments.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("لا توجد حجوزات في هذا القسم حالياً", color = JBeautyColors.TextMuted)
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(appointments, key = { it.id }) { appt ->
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "${appt.clientName} • ${appt.clientPhone}",
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 15.5.sp,
                                        color = JBeautyColors.TextPrimary,
                                    )
                                    Text(
                                        text = "${appt.serviceNameAr} (${formatMoney(appt.price)})",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 14.sp,
                                        color = JBeautyColors.Plum,
                                    )
                                    Text(
                                        text = "${appt.appointmentDate} — الساعة ${formatTime12Ar(appt.appointmentTime)} • كود: ${appt.bookingCode}",
                                        fontSize = 13.sp,
                                        color = JBeautyColors.TextSecondary,
                                    )
                                }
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

                            if (appt.notes.isNotBlank()) {
                                Text("ملاحظة: ${appt.notes}", fontSize = 13.sp, color = JBeautyColors.TextSecondary)
                            }

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (appt.status == "pending") {
                                    Button(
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
                                        colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Emerald),
                                        shape = RoundedCornerShape(10.dp),
                                    ) { Text("تأكيد الموعد", fontWeight = FontWeight.Bold) }
                                }
                                if (appt.status != "cancelled" && appt.status != "completed") {
                                    Button(
                                        onClick = { onCheckoutAppointment(appt) },
                                        colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                                        shape = RoundedCornerShape(10.dp),
                                    ) {
                                        Icon(Icons.Default.PointOfSale, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("تحويل للكاشير", fontWeight = FontWeight.Bold)
                                    }
                                }
                                OutlinedButton(
                                    onClick = {
                                        NativeShareUtils.openWhatsAppChat(
                                            context,
                                            appt.clientPhone,
                                            "أهلاً ${appt.clientName}، نؤكد موعدك في عيادة ${bootstrap.settings.clinicName} لجلسة ${appt.serviceNameAr} يوم ${appt.appointmentDate} الساعة ${formatTime12Ar(appt.appointmentTime)}."
                                        )
                                    },
                                    shape = RoundedCornerShape(10.dp),
                                ) { Text("واتساب", fontWeight = FontWeight.Bold) }
                                if (appt.status != "cancelled") {
                                    TextButton(onClick = {
                                        scope.launch {
                                            try {
                                                api.updateAppointmentStatus(appt.id, "cancelled")
                                                load()
                                                onRefreshBootstrap()
                                            } catch (_: Exception) {
                                            }
                                        }
                                    }) { Text("إلغاء", color = JBeautyColors.Rose) }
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
            title = { Text("تسجيل حجز جديد", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("اسم العميلة") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("رقم الموبايل") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.fillMaxWidth())
                    Box {
                        OutlinedButton(onClick = { serviceMenuExpanded = true }, modifier = Modifier.fillMaxWidth()) {
                            Text(selectedService?.nameAr ?: "اختيار الجلسة")
                        }
                        DropdownMenu(expanded = serviceMenuExpanded, onDismissRequest = { serviceMenuExpanded = false }) {
                            bootstrap.catalog.forEach { item ->
                                DropdownMenuItem(
                                    text = { Text("${item.nameAr} (${formatMoney(item.price)})") },
                                    onClick = { selectedService = item; serviceMenuExpanded = false },
                                )
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = date, onValueChange = { date = it }, label = { Text("التاريخ") }, singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = time, onValueChange = { time = it }, label = { Text("الساعة (مثال 14:00)") }, singleLine = true, modifier = Modifier.weight(1f))
                    }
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
