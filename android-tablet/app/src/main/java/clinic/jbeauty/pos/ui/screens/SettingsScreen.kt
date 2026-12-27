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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.notifications.BookingAlarmReceiver
import clinic.jbeauty.pos.notifications.BookingMonitorService
import clinic.jbeauty.pos.notifications.BookingNotifier
import clinic.jbeauty.pos.ui.components.CompactActionButton
import clinic.jbeauty.pos.ui.components.CompactPill
import clinic.jbeauty.pos.ui.components.CompactTextField
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    api: ApiClient,
    bootstrap: BootstrapData,
    onCheckAppUpdate: () -> Unit,
    onRefreshBootstrap: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var subTab by remember { mutableStateOf("schedule") }
    var form by remember(bootstrap.settings) { mutableStateOf(bootstrap.settings) }
    var saving by remember { mutableStateOf(false) }
    var savedMsg by remember { mutableStateOf<String?>(null) }

    var showAddService by remember { mutableStateOf(false) }
    var editingService by remember { mutableStateOf<CatalogItem?>(null) }
    var inventoryOptions by remember { mutableStateOf<List<InventoryOption>>(emptyList()) }

    LaunchedEffect(Unit) {
        try {
            inventoryOptions = api.getInventoryOptions()
        } catch (_: Exception) {
        }
    }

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
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("الإدارة", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)
            listOf(
                "schedule" to "مواعيد العمل والحجز",
                "promo" to "العروض والخصومات",
                "catalog" to "الخدمات والأسعار",
                "clinic" to "بيانات العيادة",
            ).forEach { (k, lbl) ->
                CompactPill(label = lbl, selected = subTab == k, onClick = { subTab = k; savedMsg = null })
            }
        }

        if (subTab == "promo") {
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("عرض تلقائي نشط (مثل أسبوع الافتتاح)", fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, color = JBeautyColors.Plum)
                            Text("ينزل الخصم واسم العرض تلقائياً في الكاشير وآخر الفاتورة وصورة الواتساب", fontSize = 11.5.sp, color = JBeautyColors.TextSecondary)
                        }
                        Surface(
                            color = if (form.promoEnabled) JBeautyColors.EmeraldSoft else JBeautyColors.SurfaceSoft,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, if (form.promoEnabled) JBeautyColors.EmeraldBorder else JBeautyColors.Border),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    if (form.promoEnabled) "العرض شغّال" else "متوقف",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    color = if (form.promoEnabled) JBeautyColors.Emerald else JBeautyColors.TextSecondary,
                                )
                                Switch(
                                    checked = form.promoEnabled,
                                    onCheckedChange = { form = form.copy(promoEnabled = it) },
                                    modifier = Modifier.scale(0.82f),
                                )
                            }
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1.3f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("اسم العرض في الفاتورة", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.promoNameAr, onValueChange = { form = form.copy(promoNameAr = it) }, placeholder = "عرض أسبوع الافتتاح", modifier = Modifier.fillMaxWidth())
                        }
                        Column(Modifier.weight(0.7f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("النسبة الافتراضية % (0 = يدوي)", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(
                                value = if (form.promoPercent > 0) form.promoPercent.toInt().toString() else "0",
                                onValueChange = { form = form.copy(promoPercent = (it.toDoubleOrNull() ?: 0.0).coerceIn(0.0, 100.0)) },
                                placeholder = "20",
                                keyboardType = KeyboardType.Number,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(0.8f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("تاريخ انتهاء العرض (اختياري YYYY-MM-DD)", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.promoEndDate, onValueChange = { form = form.copy(promoEndDate = it) }, placeholder = "2026-12-20", modifier = Modifier.fillMaxWidth())
                        }
                        Column(Modifier.weight(1.4f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("جملة آخر الفاتورة للعرض", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.promoFooterAr, onValueChange = { form = form.copy(promoFooterAr = it) }, placeholder = "تم تطبيق خصم بمناسبة أسبوع الافتتاح...", modifier = Modifier.fillMaxWidth())
                        }
                    }

                    Surface(color = JBeautyColors.SurfaceSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("إظهار تنبيه العرض في صفحة الحجز الأونلاين أيضاً", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            Switch(
                                checked = form.promoShowInBooking,
                                onCheckedChange = { form = form.copy(promoShowInBooking = it) },
                                modifier = Modifier.scale(0.82f),
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CompactActionButton(
                            label = if (saving) "جاري الحفظ..." else "حفظ إعدادات العرض",
                            icon = Icons.Default.Save,
                            enabled = !saving,
                            onClick = { saveSettings() },
                        )
                        savedMsg?.let { Text(it, color = JBeautyColors.Emerald, fontWeight = FontWeight.Bold, fontSize = 12.5.sp) }
                    }
                }
            }
        }

        if (subTab == "schedule") {
            // Card 1: Work Hours & Off Days
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(Icons.Default.Schedule, contentDescription = null, tint = JBeautyColors.Plum, modifier = Modifier.size(17.dp))
                        Text("مواعيد العمل وأيام الإجازة", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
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

                    Text("أيام الأسبوع (اضغط على أي يوم عشان تخليه إجازة أو عمل):", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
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
                                shape = RoundedCornerShape(10.dp),
                                color = if (isOff) JBeautyColors.RoseSoft else JBeautyColors.EmeraldSoft,
                                border = BorderStroke(1.dp, if (isOff) JBeautyColors.RoseBorder else JBeautyColors.EmeraldBorder),
                            ) {
                                Column(
                                    modifier = Modifier.padding(vertical = 8.dp, horizontal = 2.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    Text(label, fontWeight = FontWeight.ExtraBold, fontSize = 11.5.sp, color = if (isOff) JBeautyColors.Rose else JBeautyColors.Emerald, maxLines = 1)
                                    Text(if (isOff) "إجازة" else "عمل", fontWeight = FontWeight.Bold, fontSize = 10.5.sp, color = if (isOff) JBeautyColors.Rose else JBeautyColors.Emerald)
                                }
                            }
                        }
                    }
                }
            }

            // Card 2: Online Booking Page Settings
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("إعدادات صفحة الحجز الأونلاين", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            CompactActionButton(
                                label = "نسخ الرابط",
                                icon = Icons.Default.ContentCopy,
                                outlined = true,
                                onClick = {
                                    val url = "${api.getBaseUrl()}/book"
                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                    cm.setPrimaryClip(ClipData.newPlainText("booking_link", url))
                                    Toast.makeText(context, "تم نسخ الرابط", Toast.LENGTH_SHORT).show()
                                },
                            )
                            CompactActionButton(
                                label = "معاينة",
                                icon = Icons.AutoMirrored.Filled.OpenInNew,
                                outlined = true,
                                onClick = {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("${api.getBaseUrl()}/book")))
                                },
                            )
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Surface(color = JBeautyColors.SurfaceSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.weight(1f)) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("استقبال الحجوزات أونلاين", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                Switch(
                                    checked = form.bookingEnabled,
                                    onCheckedChange = { form = form.copy(bookingEnabled = it) },
                                    modifier = Modifier.scale(0.82f),
                                )
                            }
                        }
                        Surface(color = JBeautyColors.SurfaceSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.weight(1f)) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("إظهار الأسعار للعميلات", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                Switch(
                                    checked = form.bookingShowPrices,
                                    onCheckedChange = { form = form.copy(bookingShowPrices = it) },
                                    modifier = Modifier.scale(0.82f),
                                )
                            }
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("رقم واتساب العيادة", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.phone, onValueChange = { form = form.copy(phone = it) }, placeholder = "010...", keyboardType = KeyboardType.Phone, modifier = Modifier.fillMaxWidth())
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("العنوان الظاهر في الحجز", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.addressAr, onValueChange = { form = form.copy(addressAr = it) }, placeholder = "العنوان...", modifier = Modifier.fillMaxWidth())
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("تنبيه أعلى الصفحة (اختياري)", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.bookingNoticeAr, onValueChange = { form = form.copy(bookingNoticeAr = it) }, placeholder = "مثلاً: الحضور قبل الموعد بـ 10 دقائق", modifier = Modifier.fillMaxWidth())
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("رسالة بعد تأكيد الحجز (اختياري)", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.bookingConfirmMsgAr, onValueChange = { form = form.copy(bookingConfirmMsgAr = it) }, placeholder = "مثلاً: سنتواصل معك قبل الموعد بيوم", modifier = Modifier.fillMaxWidth())
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CompactActionButton(
                            label = if (saving) "جاري الحفظ..." else "حفظ المواعيد والتعديلات",
                            icon = Icons.Default.Save,
                            enabled = !saving,
                            onClick = { saveSettings() },
                        )
                        savedMsg?.let {
                            Text(it, color = JBeautyColors.Emerald, fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                        }
                    }
                }
            }
        }

        if (subTab == "catalog") {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("الخدمات والباقات (${bootstrap.catalog.size})", fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, color = JBeautyColors.Plum)
                CompactActionButton(label = "إضافة خدمة", icon = Icons.Default.Add, onClick = { showAddService = true })
            }

            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                bootstrap.catalog.forEach { item ->
                    Surface(
                        shape = RoundedCornerShape(11.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.nameAr, fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                                Text(
                                    "${item.categoryAr} • ${if (item.sessionsCount > 1) "${item.sessionsCount} جلسات" else "${item.durationMin} دقيقة"} • خامات: ${if (item.materialCost > 0) formatMoney(item.materialCost) else "غير محددة"}",
                                    fontSize = 11.5.sp,
                                    color = JBeautyColors.TextSecondary,
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(formatMoney(item.price), fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum, fontSize = 13.5.sp)
                                    Text(
                                        "مكسب ${formatMoney(item.estimatedProfit)} (${item.marginPct}%)",
                                        fontSize = 10.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (item.estimatedProfit <= 0) JBeautyColors.Rose else JBeautyColors.Emerald,
                                    )
                                }
                                IconButton(onClick = { editingService = item }, modifier = Modifier.size(32.dp)) {
                                    Icon(Icons.Default.Edit, contentDescription = "تعديل", tint = JBeautyColors.Plum, modifier = Modifier.size(17.dp))
                                }
                                IconButton(
                                    onClick = {
                                        scope.launch { try { api.deleteCatalogItem(item.id); onRefreshBootstrap() } catch (_: Exception) {} }
                                    },
                                    modifier = Modifier.size(32.dp),
                                ) {
                                    Icon(Icons.Default.DeleteOutline, contentDescription = "حذف", tint = JBeautyColors.Rose, modifier = Modifier.size(17.dp))
                                }
                            }
                        }
                    }
                }
            }
        }

        if (subTab == "clinic") {
            var alertsEnabled by remember { mutableStateOf(BookingNotifier.isAlertsEnabled(context)) }
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("إشعارات الحجوزات الفورية (مثل تطبيقات المتاجر)", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                    Text(
                        "استقبال إشعار بصوت فور أي حجز أونلاين جديد حتى عند إغلاق التطبيق أو قفل الشاشة.",
                        fontSize = 11.5.sp,
                        color = JBeautyColors.TextSecondary,
                    )
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CompactActionButton(
                            label = if (alertsEnabled) "الإشعارات الفورية: مفعلة" else "تفعيل الإشعارات الفورية",
                            icon = if (alertsEnabled) Icons.Default.NotificationsActive else Icons.Default.NotificationsOff,
                            outlined = !alertsEnabled,
                            onClick = {
                                val next = !alertsEnabled
                                alertsEnabled = next
                                BookingNotifier.setAlertsEnabled(context, next)
                                if (next) {
                                    BookingAlarmReceiver.schedule(context)
                                    BookingMonitorService.start(context)
                                    Toast.makeText(context, "تم تفعيل إشعارات الحجوزات الفورية", Toast.LENGTH_SHORT).show()
                                } else {
                                    BookingAlarmReceiver.cancel(context)
                                    BookingMonitorService.stop(context)
                                    Toast.makeText(context, "تم إيقاف الإشعارات الفورية", Toast.LENGTH_SHORT).show()
                                }
                            },
                        )
                        CompactActionButton(
                            label = "تجربة الإشعار الآن",
                            icon = Icons.Default.NotificationAdd,
                            outlined = true,
                            onClick = {
                                BookingNotifier.sendLocalTestNotification(context)
                                Toast.makeText(context, "تم إرسال إشعار تجريبي", Toast.LENGTH_SHORT).show()
                            },
                        )
                    }
                }
            }

            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.Border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("بيانات العيادة والفاتورة", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("اسم العيادة", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.clinicName, onValueChange = { form = form.copy(clinicName = it) }, placeholder = "jBeauty", modifier = Modifier.fillMaxWidth())
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("الوصف", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            CompactTextField(value = form.taglineAr, onValueChange = { form = form.copy(taglineAr = it) }, placeholder = "عيادة تجميل لا جراحي", modifier = Modifier.fillMaxWidth())
                        }
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text("رسالة أسفل الفاتورة", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                        CompactTextField(value = form.receiptFooterAr, onValueChange = { form = form.copy(receiptFooterAr = it) }, placeholder = "شكراً لزيارتك...", modifier = Modifier.fillMaxWidth())
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CompactActionButton(label = "حفظ البيانات", icon = Icons.Default.Save, enabled = !saving, onClick = { saveSettings() })
                        CompactActionButton(
                            label = "التحقق من التحديثات (v${AppUpdater.getInstalledVersionName(context)})",
                            icon = Icons.Default.SystemUpdate,
                            outlined = true,
                            onClick = onCheckAppUpdate,
                        )
                        savedMsg?.let { Text(it, color = JBeautyColors.Emerald, fontWeight = FontWeight.Bold, fontSize = 12.5.sp) }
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
        var fixedMatCost by remember(editing) { mutableStateOf((editing?.fixedMaterialCost ?: 0.0).toString()) }
        var matRows by remember(editing) {
            mutableStateOf<List<Pair<Int, String>>>(
                editing?.materials?.map { it.inventoryItemId to it.qty.toString() } ?: emptyList()
            )
        }
        var showInvPickerIdx by remember { mutableStateOf<Int?>(null) }

        val recipeCost = matRows.sumOf { (invId, qText) ->
            val opt = inventoryOptions.firstOrNull { it.id == invId }
            (opt?.costPrice ?: 0.0) * (qText.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0)
        }
        val perSessionMat = recipeCost + (fixedMatCost.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0)
        val totalMat = if (type == "package") perSessionMat * (sessions.toIntOrNull() ?: 1).coerceAtLeast(1) else perSessionMat
        val sellP = price.toDoubleOrNull() ?: 0.0
        val profitPreview = sellP - totalMat
        val marginPreview = if (sellP > 0) kotlin.math.round((profitPreview / sellP) * 1000.0) / 10.0 else 0.0

        AlertDialog(
            onDismissRequest = { showAddService = false; editingService = null },
            title = { Text(if (editing == null) "إضافة خدمة أو باقة" else "تعديل الخدمة والخامات", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        CompactPill("جلسة", type == "service", { type = "service"; sessions = "1" })
                        CompactPill("باقة", type == "package", { type = "package"; if (sessions == "1") sessions = "4" })
                        CompactPill("منتج", type == "product", { type = "product"; sessions = "1" })
                    }
                    CompactTextField(value = name, onValueChange = { name = it }, placeholder = "اسم الخدمة", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = category, onValueChange = { category = it }, placeholder = "القسم", modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        CompactTextField(value = price, onValueChange = { price = it }, placeholder = "السعر ج.م", keyboardType = KeyboardType.Number, modifier = Modifier.weight(1f))
                        CompactTextField(value = duration, onValueChange = { duration = it }, placeholder = "المدة (دقيقة)", keyboardType = KeyboardType.Number, modifier = Modifier.weight(1f))
                    }
                    if (type == "package") {
                        CompactTextField(value = sessions, onValueChange = { sessions = it }, placeholder = "عدد الجلسات", keyboardType = KeyboardType.Number, modifier = Modifier.fillMaxWidth())
                    }
                    CompactTextField(
                        value = fixedMatCost,
                        onValueChange = { fixedMatCost = it },
                        placeholder = if (type == "package") "تكلفة خامات للجلسة الواحدة (ج.م)" else "تكلفة الخامات للجلسة (ج.م)",
                        keyboardType = KeyboardType.Number,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (inventoryOptions.isNotEmpty()) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("خامات من المخزون (اختياري):", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            TextButton(onClick = { matRows = matRows + (inventoryOptions.first().id to "1") }) {
                                Text("+ إضافة خامة", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.Plum)
                            }
                        }
                        matRows.forEachIndexed { idx, (invId, qtyTxt) ->
                            val selectedOpt = inventoryOptions.firstOrNull { it.id == invId }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.weight(1.6f)) {
                                    Surface(
                                        onClick = { showInvPickerIdx = idx },
                                        shape = RoundedCornerShape(8.dp),
                                        color = JBeautyColors.SurfaceSoft,
                                        border = BorderStroke(1.dp, JBeautyColors.Border),
                                        modifier = Modifier.fillMaxWidth().height(36.dp),
                                    ) {
                                        Box(Modifier.fillMaxSize().padding(horizontal = 8.dp), contentAlignment = Alignment.CenterStart) {
                                            Text(selectedOpt?.nameAr ?: "اختر صنف", fontSize = 11.5.sp, maxLines = 1)
                                        }
                                    }
                                    DropdownMenu(expanded = showInvPickerIdx == idx, onDismissRequest = { showInvPickerIdx = null }) {
                                        inventoryOptions.forEach { opt ->
                                            DropdownMenuItem(
                                                text = { Text("${opt.nameAr} (${formatMoney(opt.costPrice)})", fontSize = 12.sp) },
                                                onClick = {
                                                    matRows = matRows.toMutableList().also { it[idx] = opt.id to qtyTxt }
                                                    showInvPickerIdx = null
                                                },
                                            )
                                        }
                                    }
                                }
                                CompactTextField(
                                    value = qtyTxt,
                                    onValueChange = { nv -> matRows = matRows.toMutableList().also { it[idx] = invId to nv } },
                                    placeholder = "الكمية",
                                    keyboardType = KeyboardType.Number,
                                    modifier = Modifier.weight(0.65f),
                                )
                                IconButton(
                                    onClick = { matRows = matRows.toMutableList().also { it.removeAt(idx) } },
                                    modifier = Modifier.size(28.dp),
                                ) {
                                    Icon(Icons.Default.DeleteOutline, contentDescription = null, tint = JBeautyColors.Rose, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }

                    Surface(
                        color = if (profitPreview <= 0) JBeautyColors.RoseSoft else JBeautyColors.EmeraldSoft,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(Modifier.padding(10.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("الخامات: ${formatMoney(totalMat)}", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            Text(
                                "المكسب: ${formatMoney(profitPreview)} ($marginPreview%)",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = if (profitPreview <= 0) JBeautyColors.Rose else JBeautyColors.Emerald,
                            )
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    onClick = {
                        val p = price.toDoubleOrNull() ?: 0.0
                        if (name.isBlank()) return@Button
                        val parsedMats = matRows.mapNotNull { (id, q) ->
                            val qtyVal = q.toDoubleOrNull() ?: 0.0
                            if (id > 0 && qtyVal > 0) id to qtyVal else null
                        }
                        val fixedVal = (fixedMatCost.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0)
                        scope.launch {
                            try {
                                if (editing == null) {
                                    api.createCatalogItem(type, category.trim(), name.trim(), p, duration.toIntOrNull() ?: 30, sessions.toIntOrNull() ?: 1, fixedVal, parsedMats)
                                } else {
                                    api.updateCatalogItem(editing.id, type, category.trim(), name.trim(), p, duration.toIntOrNull() ?: 30, sessions.toIntOrNull() ?: 1, fixedVal, parsedMats)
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
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
        Box {
            Surface(
                onClick = { expanded = true },
                shape = RoundedCornerShape(10.dp),
                color = Color.White,
                border = BorderStroke(1.dp, JBeautyColors.BorderStrong),
                modifier = Modifier.fillMaxWidth().height(38.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxSize().padding(horizontal = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(formatHour12Ar(selectedHour), fontSize = 12.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextPrimary)
                    Icon(Icons.Default.ArrowDropDown, contentDescription = null, tint = JBeautyColors.Plum, modifier = Modifier.size(18.dp))
                }
            }
            DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                (7..23).forEach { h ->
                    DropdownMenuItem(
                        text = { Text(formatHour12Ar(h), fontSize = 13.sp, fontWeight = if (h == selectedHour) FontWeight.ExtraBold else FontWeight.Normal) },
                        onClick = { onSelect(h); expanded = false },
                    )
                }
            }
        }
    }
}
