package clinic.jbeauty.pos.ui.screens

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
import clinic.jbeauty.pos.ui.components.PaymentMethodCycleChip
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

@Composable
fun TreasuryAndReportsScreen(
    api: ApiClient,
    settings: ClinicSettings,
    refreshKey: Int,
    onOpenInvoice: (Invoice) -> Unit,
    onRefreshBootstrap: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var subTab by remember { mutableStateOf("treasury") } // treasury | report | ledger

    // Shifts state
    var shiftsResp by remember { mutableStateOf<ShiftsResponse?>(null) }
    var entryType by remember { mutableStateOf("expense") } // expense | out | in
    var entryMethod by remember { mutableStateOf("cash") }
    var entryDesc by remember { mutableStateOf("") }
    var entryAmount by remember { mutableStateOf("") }
    var openCashText by remember { mutableStateOf("0") }
    var closeCashText by remember { mutableStateOf("") }
    var closeNotes by remember { mutableStateOf("") }
    var showCloseDialog by remember { mutableStateOf(false) }

    // Report & Ledger date range
    val today = remember { SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()) }
    var rangePreset by remember { mutableStateOf("today") } // today | week | month
    var fromDate by remember { mutableStateOf(today) }
    var toDate by remember { mutableStateOf(today) }
    var report by remember { mutableStateOf<DailyReport?>(null) }
    var ledger by remember { mutableStateOf<LedgerResponse?>(null) }

    fun applyPreset(p: String) {
        rangePreset = p
        val cal = Calendar.getInstance()
        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val end = fmt.format(cal.time)
        toDate = end
        fromDate = when (p) {
            "week" -> { cal.add(Calendar.DAY_OF_MONTH, -6); fmt.format(cal.time) }
            "month" -> "${end.substring(0, 7)}-01"
            else -> end
        }
    }

    fun loadAll() {
        scope.launch {
            try {
                when (subTab) {
                    "treasury" -> {
                        val s = api.getShifts()
                        shiftsResp = s
                        s.activeSummary?.let { closeCashText = it.expectedCash.toString() }
                    }
                    "report" -> report = api.getDailyReport(fromDate, toDate)
                    "ledger" -> ledger = api.getLedger(fromDate, toDate)
                }
            } catch (_: Exception) {
            }
        }
    }

    LaunchedEffect(refreshKey, subTab, fromDate, toDate) { loadAll() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("الحسابات والخزنة", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)
            IconButton(onClick = { loadAll() }) {
                Icon(Icons.Default.Refresh, contentDescription = "تحديث", tint = JBeautyColors.Plum)
            }
        }

        // Sub-tabs
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("treasury" to "الخزنة والوردية", "report" to "الجرد والتقارير", "ledger" to "كشف الحساب").forEach { (k, lbl) ->
                FilterChip(
                    selected = subTab == k,
                    onClick = { subTab = k },
                    label = { Text(lbl, fontWeight = FontWeight.Bold) },
                )
            }
        }

        if (subTab == "treasury") {
            val active = shiftsResp?.activeSummary
            if (active == null) {
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = Color.White,
                    border = BorderStroke(1.dp, JBeautyColors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("لا توجد وردية مفتوحة حالياً", style = MaterialTheme.typography.titleMedium, color = JBeautyColors.Plum)
                        OutlinedTextField(
                            value = openCashText,
                            onValueChange = { openCashText = it },
                            label = { Text("رصيد بداية الدرج (ج.م)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            onClick = {
                                scope.launch {
                                    try {
                                        api.openShift("الكاشير", openCashText.toDoubleOrNull() ?: 0.0)
                                        loadAll()
                                        onRefreshBootstrap()
                                    } catch (_: Exception) {
                                    }
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                            shape = RoundedCornerShape(12.dp),
                        ) { Text("فتح وردية جديدة", fontWeight = FontWeight.Bold) }
                    }
                }
            } else {
                // KPI Strip
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("المفروض في الدرج (كاش)", formatMoney(active.expectedCash), JBeautyColors.PeonySoft, JBeautyColors.Plum, Modifier.weight(1f))
                    KpiBox("تحصيل فيزا", formatMoney(active.visaIn), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("إنستا باي", formatMoney(active.instapayIn), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("فودافون كاش", formatMoney(active.walletIn), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("بداية الدرج", formatMoney(active.shift.openingCash), Color.White, JBeautyColors.TextSecondary, Modifier.weight(1f))
                    KpiBox("تحصيل كاش", "+ ${formatMoney(active.cashIn)}", JBeautyColors.EmeraldSoft, JBeautyColors.Emerald, Modifier.weight(1f))
                    KpiBox("مصروفات الوردية", "- ${formatMoney(active.expensesTotal)}", JBeautyColors.RoseSoft, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox("إجمالي التحصيل", formatMoney(active.totalCollected), Color.White, JBeautyColors.Plum, Modifier.weight(1f))
                }

                // Record Expense / Withdrawal / Deposit Card
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = Color.White,
                    border = BorderStroke(1.dp, JBeautyColors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("تسجيل مصروف أو حركة خزنة", fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("expense" to "مصروف", "out" to "سحب من الخزنة", "in" to "إيداع بالخزنة").forEach { (k, lbl) ->
                                FilterChip(selected = entryType == k, onClick = { entryType = k }, label = { Text(lbl, fontWeight = FontWeight.Bold) })
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            PaymentMethodCycleChip(selected = entryMethod, onChange = { entryMethod = it })
                            OutlinedTextField(
                                value = entryDesc,
                                onValueChange = { entryDesc = it },
                                label = { Text("البيان / السبب") },
                                singleLine = true,
                                modifier = Modifier.weight(1.4f),
                            )
                            OutlinedTextField(
                                value = entryAmount,
                                onValueChange = { entryAmount = it },
                                label = { Text("المبلغ") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.weight(0.8f),
                            )
                            Button(
                                onClick = {
                                    val amt = entryAmount.toDoubleOrNull() ?: 0.0
                                    if (entryDesc.isBlank() || amt <= 0) return@Button
                                    scope.launch {
                                        try {
                                            if (entryType == "expense") {
                                                api.createExpense(entryDesc.trim(), amt, entryMethod)
                                            } else {
                                                api.createTreasuryMovement(entryType, entryDesc.trim(), amt, entryMethod)
                                            }
                                            entryDesc = ""
                                            entryAmount = ""
                                            loadAll()
                                        } catch (_: Exception) {
                                        }
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.height(54.dp),
                            ) { Text("تسجيل", fontWeight = FontWeight.Bold) }
                        }
                    }
                }

                // Recent expenses & movements
                if (active.expenses.isNotEmpty() || active.movements.isNotEmpty()) {
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("حركات الوردية الحالية", fontWeight = FontWeight.Bold, color = JBeautyColors.Plum)
                            active.expenses.forEach { e ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column {
                                        Text("مصروف: ${e.description}", fontWeight = FontWeight.SemiBold)
                                        Text(paymentMethodLabel(e.paymentMethod), fontSize = 12.sp, color = JBeautyColors.TextSecondary)
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text("- ${formatMoney(e.amount)}", color = JBeautyColors.Rose, fontWeight = FontWeight.Bold)
                                        IconButton(onClick = {
                                            scope.launch { try { api.deleteExpense(e.id); loadAll() } catch (_: Exception) {} }
                                        }) { Icon(Icons.Default.DeleteOutline, contentDescription = null, tint = JBeautyColors.Rose, modifier = Modifier.size(18.dp)) }
                                    }
                                }
                            }
                            active.movements.forEach { m ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column {
                                        Text("${if (m.type == "in") "إيداع" else "سحب"}: ${m.reason}", fontWeight = FontWeight.SemiBold)
                                        Text(paymentMethodLabel(m.paymentMethod), fontSize = 12.sp, color = JBeautyColors.TextSecondary)
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            text = "${if (m.type == "in") "+" else "-"} ${formatMoney(m.amount)}",
                                            color = if (m.type == "in") JBeautyColors.Emerald else JBeautyColors.Rose,
                                            fontWeight = FontWeight.Bold,
                                        )
                                        IconButton(onClick = {
                                            scope.launch { try { api.deleteTreasuryMovement(m.id); loadAll() } catch (_: Exception) {} }
                                        }) { Icon(Icons.Default.DeleteOutline, contentDescription = null, tint = JBeautyColors.Rose, modifier = Modifier.size(18.dp)) }
                                    }
                                }
                            }
                        }
                    }
                }

                // Close Shift Button
                OutlinedButton(
                    onClick = { showCloseDialog = true },
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, JBeautyColors.Rose),
                ) {
                    Icon(Icons.Default.Lock, contentDescription = null, tint = JBeautyColors.Rose, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("تقفيل الوردية الحالية", color = JBeautyColors.Rose, fontWeight = FontWeight.Bold)
                }
            }
        } else {
            // Preset selector for Report & Ledger
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("today" to "اليوم", "week" to "آخر 7 أيام", "month" to "هذا الشهر").forEach { (k, lbl) ->
                        FilterChip(selected = rangePreset == k, onClick = { applyPreset(k) }, label = { Text(lbl, fontWeight = FontWeight.Bold) })
                    }
                }
                if (subTab == "report" && report != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { NativeShareUtils.exportDailyReportPdf(context, report!!, settings) },
                            colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                            shape = RoundedCornerShape(11.dp),
                        ) {
                            Icon(Icons.Default.PictureAsPdf, contentDescription = null, modifier = Modifier.size(17.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("تصدير PDF", fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = { NativeShareUtils.exportDailyReportCsv(context, report!!) },
                            shape = RoundedCornerShape(11.dp),
                        ) {
                            Icon(Icons.Default.TableChart, contentDescription = null, modifier = Modifier.size(17.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("تصدير Excel", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            if (subTab == "report" && report != null) {
                val r = report!!
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("إجمالي التحصيل", formatMoney(r.totalCollected), JBeautyColors.EmeraldSoft, JBeautyColors.Emerald, Modifier.weight(1f))
                    KpiBox("المصروفات", formatMoney(r.totalExpenses), JBeautyColors.RoseSoft, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox("الصافي", formatMoney(r.netIncome), JBeautyColors.PeonySoft, JBeautyColors.Plum, Modifier.weight(1f))
                    KpiBox("عدد الفواتير", "${r.invoiceCount}", Color.White, JBeautyColors.TextPrimary, Modifier.weight(0.7f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("كاش", formatMoney(r.cashCollected), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("فيزا", formatMoney(r.visaCollected), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("إنستا باي", formatMoney(r.instapayCollected), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("فودافون كاش", formatMoney(r.walletCollected), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                }

                Surface(shape = RoundedCornerShape(18.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("فواتير الفترة (${r.invoices.size})", fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                        r.invoices.forEach { inv ->
                            Surface(
                                onClick = { onOpenInvoice(inv) },
                                color = JBeautyColors.SurfaceSoft,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${inv.invoiceNo} • ${inv.clientName.ifBlank { "عميل سريع" }}", fontWeight = FontWeight.Bold)
                                        Text(
                                            inv.items.joinToString(" + ") { it.nameAr }.ifBlank { paymentMethodLabel(inv.paymentMethod) },
                                            fontSize = 12.5.sp,
                                            color = JBeautyColors.TextSecondary,
                                        )
                                    }
                                    Text(formatMoney(inv.paidAmount), fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                                }
                            }
                        }
                    }
                }
            }

            if (subTab == "ledger" && ledger != null) {
                val lg = ledger!!
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("الداخل", formatMoney(lg.totalIn), JBeautyColors.EmeraldSoft, JBeautyColors.Emerald, Modifier.weight(1f))
                    KpiBox("الخارج", formatMoney(lg.totalOut), JBeautyColors.RoseSoft, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox("الصافي", formatMoney(lg.netFlow), JBeautyColors.PeonySoft, JBeautyColors.Plum, Modifier.weight(1f))
                }

                Surface(shape = RoundedCornerShape(18.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("حركة الرايح والجاي (${lg.entries.size})", fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                        lg.entries.forEach { e ->
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(e.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text("${paymentMethodLabel(e.method)} • ${formatDateTimeShort(e.createdAt)}", fontSize = 12.sp, color = JBeautyColors.TextSecondary)
                                }
                                Text(
                                    text = "${if (e.direction == "in") "+" else "-"} ${formatMoney(e.amount)}",
                                    fontWeight = FontWeight.ExtraBold,
                                    color = if (e.direction == "in") JBeautyColors.Emerald else JBeautyColors.Rose,
                                )
                            }
                            HorizontalDivider(color = JBeautyColors.Border)
                        }
                    }
                }
            }
        }
    }

    if (showCloseDialog && shiftsResp?.activeSummary != null) {
        val active = shiftsResp!!.activeSummary!!
        AlertDialog(
            onDismissRequest = { showCloseDialog = false },
            title = { Text("تقفيل الوردية", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("المفروض في الدرج: ${formatMoney(active.expectedCash)}", fontWeight = FontWeight.Bold, color = JBeautyColors.Plum)
                    OutlinedTextField(
                        value = closeCashText,
                        onValueChange = { closeCashText = it },
                        label = { Text("الكاش الفعلي في الدرج (ج.م)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = closeNotes,
                        onValueChange = { closeNotes = it },
                        label = { Text("ملاحظات التقفيل (اختياري)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Rose),
                    onClick = {
                        scope.launch {
                            try {
                                api.closeShift(active.shift.id, closeCashText.toDoubleOrNull() ?: active.expectedCash, closeNotes.trim())
                                showCloseDialog = false
                                loadAll()
                                onRefreshBootstrap()
                            } catch (_: Exception) {
                            }
                        }
                    },
                ) { Text("تأكيد التقفيل") }
            },
            dismissButton = { TextButton(onClick = { showCloseDialog = false }) { Text("إلغاء") } },
        )
    }
}

@Composable
private fun KpiBox(label: String, value: String, bg: Color, valueColor: Color, modifier: Modifier) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(16.dp),
        color = bg,
        border = BorderStroke(1.dp, JBeautyColors.Border),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(label, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
            Text(value, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold, color = valueColor)
        }
    }
}
