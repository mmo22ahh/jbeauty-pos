package clinic.jbeauty.pos.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch

@Composable
fun ReceiptDialog(
    invoice: Invoice,
    settings: ClinicSettings,
    api: ApiClient,
    isAdmin: Boolean = true,
    onDismiss: () -> Unit,
    onChanged: (Invoice?) -> Unit, // null = deleted
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var current by remember(invoice.id) { mutableStateOf(invoice) }
    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    // Inline modes
    var editMode by remember { mutableStateOf(false) }
    var showPayBox by remember { mutableStateOf(false) }
    var showRefundBox by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }

    // Edit invoice state
    var editDiscount by remember(current) { mutableStateOf(if (current.discount > 0) current.discount.toString() else "0") }
    var editNotes by remember(current) { mutableStateOf(current.notes) }
    var editPayments by remember(current) {
        mutableStateOf(
            if (current.payments.isNotEmpty()) {
                current.payments.map { SplitPaymentLine(it.method, it.amount.toString()) }
            } else {
                listOf(SplitPaymentLine("cash", current.paidAmount.toString()))
            }
        )
    }

    // Collect remaining balance state
    var payAmount by remember(current) { mutableStateOf(current.remainingAmount.toString()) }
    var payMethod by remember { mutableStateOf("cash") }

    // Refund state
    var refundReason by remember { mutableStateOf("") }
    var refundMethod by remember { mutableStateOf("original") }

    // Fetch full invoice details if items/payments weren't attached
    LaunchedEffect(invoice.id) {
        if (invoice.id > 0 && (invoice.items.isEmpty() || invoice.payments.isEmpty())) {
            try {
                current = api.getInvoice(invoice.id)
            } catch (_: Exception) {
            }
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .widthIn(min = 320.dp, max = 470.dp)
                .fillMaxWidth(0.90f)
                .heightIn(max = 540.dp),
            shape = RoundedCornerShape(18.dp),
            color = JBeautyColors.Surface,
            tonalElevation = 0.dp,
            border = BorderStroke(1.dp, JBeautyColors.Border),
        ) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // Header
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text(
                            text = "فاتورة ${current.invoiceNo}",
                            style = MaterialTheme.typography.titleLarge,
                            color = JBeautyColors.Plum,
                        )
                        Text(
                            text = formatDateTimeShort(current.createdAt),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Default.Close, contentDescription = "إغلاق", tint = JBeautyColors.TextSecondary)
                    }
                }

                // Client info strip
                Surface(
                    color = JBeautyColors.SurfaceSoft,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(
                                text = current.clientName.ifBlank { "عميل سريع" },
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp,
                                color = JBeautyColors.TextPrimary,
                            )
                            if (current.clientPhone.isNotBlank()) {
                                Text(text = current.clientPhone, fontSize = 13.sp, color = JBeautyColors.TextSecondary)
                            }
                        }
                        StatusBadge(
                            text = when {
                                current.isRefunded -> "مرتجعة"
                                current.remainingAmount > 0.01 -> "مدفوع جزئياً"
                                else -> "مدفوعة بالكامل"
                            },
                            bg = when {
                                current.isRefunded -> JBeautyColors.RoseSoft
                                current.remainingAmount > 0.01 -> JBeautyColors.AmberSoft
                                else -> JBeautyColors.EmeraldSoft
                            },
                            fg = when {
                                current.isRefunded -> JBeautyColors.Rose
                                current.remainingAmount > 0.01 -> JBeautyColors.Amber
                                else -> JBeautyColors.Emerald
                            },
                        )
                    }
                }

                // Items list
                Surface(
                    color = Color.White,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, JBeautyColors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        current.items.forEach { item ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = (if (item.qty > 1) "${item.qty} × " else "") + item.nameAr.ifBlank { item.nameEn },
                                    fontWeight = FontWeight.SemiBold,
                                    color = JBeautyColors.TextPrimary,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    text = formatMoney(item.lineTotal),
                                    fontWeight = FontWeight.Bold,
                                    color = JBeautyColors.Plum,
                                )
                            }
                        }
                        HorizontalDivider(color = JBeautyColors.Border)
                        if (current.discount > 0) {
                            val discLabel = if (current.promoName.isNotBlank()) {
                                val pctPart = if (current.promoPercent > 0) " ${current.promoPercent.toInt()}%" else ""
                                "الخصم (${current.promoName}$pctPart)"
                            } else "الخصم"
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(discLabel, color = JBeautyColors.Plum, fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                                Text("- ${formatMoney(current.discount)}", color = JBeautyColors.Rose, fontWeight = FontWeight.Bold)
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("الإجمالي", fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, color = JBeautyColors.Plum)
                            Text(formatMoney(current.total), fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = JBeautyColors.Plum)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("المدفوع (${paymentMethodLabel(current.paymentMethod)})", color = JBeautyColors.Emerald, fontWeight = FontWeight.Bold)
                            Text(formatMoney(current.paidAmount), color = JBeautyColors.Emerald, fontWeight = FontWeight.Bold)
                        }
                        if (current.payments.size > 1) {
                            current.payments.forEach { p ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("• ${paymentMethodLabel(p.method)}", color = JBeautyColors.TextSecondary, fontSize = 12.sp)
                                    Text(formatMoney(p.amount), color = JBeautyColors.TextSecondary, fontSize = 12.sp)
                                }
                            }
                        }
                        if (current.remainingAmount > 0.01) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("المتبقي", color = JBeautyColors.Rose, fontWeight = FontWeight.Bold)
                                Text(formatMoney(current.remainingAmount), color = JBeautyColors.Rose, fontWeight = FontWeight.Bold)
                            }
                        }
                        if (current.discount > 0 && current.promoName.isNotBlank()) {
                            Surface(
                                color = JBeautyColors.PeonySoft,
                                shape = RoundedCornerShape(9.dp),
                                border = BorderStroke(1.dp, JBeautyColors.Peony),
                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                            ) {
                                Text(
                                    text = settings.promoFooterAr.ifBlank { "تم تطبيق ${current.promoName} — أهلاً بكِ في ${settings.clinicName}" },
                                    color = JBeautyColors.Plum,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                )
                            }
                        }
                    }
                }

                errorMsg?.let {
                    Text(it, color = JBeautyColors.Rose, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                }

                // Inline Edit Invoice / Payment Method Switcher
                if (editMode) {
                    Surface(
                        color = JBeautyColors.PeonySoft,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, JBeautyColors.Peony),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("تعديل الفاتورة وطرق الدفع", fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                            OutlinedTextField(
                                value = editDiscount,
                                onValueChange = { editDiscount = it },
                                label = { Text("الخصم (ج.م)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Text("طرق الدفع (يمكن التغيير أو التقسيم):", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                            editPayments.forEachIndexed { idx, line ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    PaymentMethodCycleChip(
                                        selected = line.method,
                                        onChange = { newMethod ->
                                            editPayments = editPayments.toMutableList().also {
                                                it[idx] = line.copy(method = newMethod)
                                            }
                                        },
                                    )
                                    OutlinedTextField(
                                        value = line.amountText,
                                        onValueChange = { v ->
                                            editPayments = editPayments.toMutableList().also {
                                                it[idx] = line.copy(amountText = v)
                                            }
                                        },
                                        singleLine = true,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        label = { Text("المبلغ") },
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (editPayments.size > 1) {
                                        IconButton(onClick = {
                                            editPayments = editPayments.filterIndexed { i, _ -> i != idx }
                                        }) {
                                            Icon(Icons.Default.Delete, contentDescription = null, tint = JBeautyColors.Rose)
                                        }
                                    }
                                }
                            }
                            TextButton(onClick = {
                                editPayments = editPayments + SplitPaymentLine("visa", "0")
                            }) {
                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("إضافة طريقة دفع أخرى (دفع مقسم)")
                            }
                            OutlinedTextField(
                                value = editNotes,
                                onValueChange = { editNotes = it },
                                label = { Text("ملاحظات") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    enabled = !busy,
                                    onClick = {
                                        scope.launch {
                                            busy = true
                                            errorMsg = null
                                            try {
                                                val parsedPayments = editPayments.mapNotNull { p ->
                                                    val amt = p.amountText.toDoubleOrNull() ?: 0.0
                                                    if (amt > 0) p.method to amt else null
                                                }
                                                val updated = api.updateInvoice(
                                                    id = current.id,
                                                    items = current.items,
                                                    discount = editDiscount.toDoubleOrNull() ?: 0.0,
                                                    notes = editNotes,
                                                    payments = parsedPayments,
                                                )
                                                current = updated
                                                editMode = false
                                                onChanged(updated)
                                            } catch (e: Exception) {
                                                errorMsg = e.message ?: "تعذر الحفظ"
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    },
                                    modifier = Modifier.weight(1f),
                                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                                ) {
                                    Text("حفظ التعديل")
                                }
                                OutlinedButton(onClick = { editMode = false }) { Text("إلغاء") }
                            }
                        }
                    }
                }

                // Collect remaining balance box
                if (showPayBox) {
                    Surface(
                        color = JBeautyColors.EmeraldSoft,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("تحصيل دفعة جديدة", fontWeight = FontWeight.Bold, color = JBeautyColors.Emerald)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                PaymentMethodCycleChip(selected = payMethod, onChange = { payMethod = it })
                                OutlinedTextField(
                                    value = payAmount,
                                    onValueChange = { payAmount = it },
                                    label = { Text("المبلغ المحصل") },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    enabled = !busy,
                                    onClick = {
                                        val amt = payAmount.toDoubleOrNull() ?: 0.0
                                        if (amt <= 0) return@Button
                                        scope.launch {
                                            busy = true
                                            errorMsg = null
                                            try {
                                                val updated = api.addInvoicePayment(current.id, amt, payMethod)
                                                current = updated
                                                showPayBox = false
                                                onChanged(updated)
                                            } catch (e: Exception) {
                                                errorMsg = e.message
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Emerald),
                                ) {
                                    Text("تأكيد التحصيل")
                                }
                                OutlinedButton(onClick = { showPayBox = false }) { Text("إلغاء") }
                            }
                        }
                    }
                }

                // Refund box
                if (showRefundBox) {
                    Surface(
                        color = JBeautyColors.RoseSoft,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("عمل مرتجع للفاتورة", fontWeight = FontWeight.Bold, color = JBeautyColors.Rose)
                            OutlinedTextField(
                                value = refundReason,
                                onValueChange = { refundReason = it },
                                label = { Text("سبب المرتجع (اختياري)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(
                                    selected = refundMethod == "original",
                                    onClick = { refundMethod = "original" },
                                    label = { Text("بنفس طريقة الدفع الأصلية") },
                                )
                                FilterChip(
                                    selected = refundMethod == "cash",
                                    onClick = { refundMethod = "cash" },
                                    label = { Text("رد كاش من الدرج") },
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    enabled = !busy,
                                    onClick = {
                                        scope.launch {
                                            busy = true
                                            errorMsg = null
                                            try {
                                                val updated = api.refundInvoice(current.id, refundReason, refundMethod)
                                                current = updated
                                                showRefundBox = false
                                                onChanged(updated)
                                            } catch (e: Exception) {
                                                errorMsg = e.message
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Rose),
                                ) {
                                    Text("تأكيد المرتجع")
                                }
                                OutlinedButton(onClick = { showRefundBox = false }) { Text("إلغاء") }
                            }
                        }
                    }
                }

                // Primary native WhatsApp image share button
                Button(
                    onClick = { NativeShareUtils.shareReceiptImageToWhatsApp(context, current, settings) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp),
                    shape = RoundedCornerShape(13.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                ) {
                    Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("إرسال صورة الفاتورة واتساب", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                }

                // Secondary actions row
                if (!current.isOfflinePending && current.id > 0) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (!current.isRefunded) {
                            OutlinedButton(
                                onClick = { editMode = !editMode; showPayBox = false; showRefundBox = false },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(11.dp),
                            ) {
                                Icon(Icons.Default.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("تعديل الدفع")
                            }
                        }
                        if (!current.isRefunded && current.remainingAmount > 0.01) {
                            OutlinedButton(
                                onClick = { showPayBox = !showPayBox; editMode = false; showRefundBox = false },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(11.dp),
                            ) {
                                Text("تحصيل متبقي", color = JBeautyColors.Emerald)
                            }
                        }
                        if (isAdmin && !current.isRefunded) {
                            OutlinedButton(
                                onClick = { showRefundBox = !showRefundBox; editMode = false; showPayBox = false },
                                shape = RoundedCornerShape(11.dp),
                            ) {
                                Text("مرتجع", color = JBeautyColors.Rose)
                            }
                        }
                        if (isAdmin) {
                            IconButton(onClick = { showDeleteConfirm = true }) {
                                Icon(Icons.Default.DeleteOutline, contentDescription = "حذف", tint = JBeautyColors.Rose)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDeleteConfirm) {
        AlertDialog(
            onDismissRequest = { showDeleteConfirm = false },
            title = { Text("حذف الفاتورة؟") },
            text = { Text("سيتم حذف الفاتورة ${current.invoiceNo} نهائياً وتحديث الحسابات.") },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Rose),
                    onClick = {
                        scope.launch {
                            try {
                                api.deleteInvoice(current.id)
                                showDeleteConfirm = false
                                onChanged(null)
                                onDismiss()
                            } catch (e: Exception) {
                                errorMsg = e.message
                                showDeleteConfirm = false
                            }
                        }
                    },
                ) { Text("حذف") }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteConfirm = false }) { Text("إلغاء") }
            },
        )
    }
}

@Composable
fun StatusBadge(text: String, bg: Color, fg: Color) {
    Surface(color = bg, shape = RoundedCornerShape(8.dp)) {
        Text(
            text = text,
            color = fg,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
        )
    }
}

@Composable
fun PaymentMethodCycleChip(selected: String, onChange: (String) -> Unit) {
    val methods = listOf("cash", "visa", "instapay", "wallet")
    Surface(
        onClick = {
            val next = methods[(methods.indexOf(selected) + 1) % methods.size]
            onChange(next)
        },
        shape = RoundedCornerShape(9.dp),
        color = JBeautyColors.PeonySoft,
        border = BorderStroke(1.dp, JBeautyColors.Peony),
        modifier = Modifier.height(38.dp),
    ) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 10.dp)) {
            Text(paymentMethodLabel(selected), fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.Plum, maxLines = 1)
        }
    }
}
