package clinic.jbeauty.pos.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.ui.components.CompactActionButton
import clinic.jbeauty.pos.ui.components.CompactPill
import clinic.jbeauty.pos.ui.components.CompactTextField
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

    var subTab by remember { mutableStateOf("treasury") }

    var shiftsResp by remember { mutableStateOf<ShiftsResponse?>(null) }
    var entryType by remember { mutableStateOf("expense") }
    var expenseCategory by remember { mutableStateOf("مصروفات تشغيلية") }
    var entryMethod by remember { mutableStateOf("cash") }
    var entryDesc by remember { mutableStateOf("") }
    var entryAmount by remember { mutableStateOf("") }
    var openCashText by remember { mutableStateOf("0") }
    var closeCashText by remember { mutableStateOf("") }
    var closeNotes by remember { mutableStateOf("") }
    var showCloseDialog by remember { mutableStateOf(false) }

    val today = remember { SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()) }
    var rangePreset by remember { mutableStateOf("today") }
    var fromDate by remember { mutableStateOf(today) }
    var toDate by remember { mutableStateOf(today) }
    var report by remember { mutableStateOf<DailyReport?>(null) }
    var ledger by remember { mutableStateOf<LedgerResponse?>(null) }
    var accounting by remember { mutableStateOf<AccountingSummary?>(null) }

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
                    "profit" -> accounting = api.getAccountingSummary(fromDate, toDate, rangePreset == "all")
                    "report" -> report = api.getDailyReport(fromDate, toDate)
                    "ledger" -> ledger = api.getLedger(fromDate, toDate)
                }
            } catch (_: Exception) {
            }
        }
    }

    LaunchedEffect(refreshKey, subTab, fromDate, toDate, rangePreset) { loadAll() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("الحسابات والخزنة", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)
                listOf("treasury" to "الخزنة", "profit" to "الأرباح P&L", "report" to "الجرد", "ledger" to "كشف الحساب").forEach { (k, lbl) ->
                    CompactPill(label = lbl, selected = subTab == k, onClick = { subTab = k })
                }
            }
            IconButton(onClick = { loadAll() }, modifier = Modifier.size(34.dp)) {
                Icon(Icons.Default.Refresh, contentDescription = "تحديث", tint = JBeautyColors.Plum, modifier = Modifier.size(19.dp))
            }
        }

        if (subTab == "treasury") {
            val active = shiftsResp?.activeSummary
            if (active == null) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = Color.White,
                    border = BorderStroke(1.dp, JBeautyColors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("لا توجد وردية مفتوحة", fontWeight = FontWeight.Bold, color = JBeautyColors.Plum)
                        CompactTextField(
                            value = openCashText,
                            onValueChange = { openCashText = it },
                            placeholder = "رصيد بداية الدرج",
                            keyboardType = KeyboardType.Number,
                            modifier = Modifier.width(160.dp),
                        )
                        CompactActionButton(
                            label = "فتح وردية جديدة",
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
                        )
                    }
                }
            } else {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiBox("المفروض بالدرج (كاش)", formatMoney(active.expectedCash), JBeautyColors.PeonySoft, JBeautyColors.Plum, Modifier.weight(1f))
                    KpiBox("تحصيل فيزا", formatMoney(active.visaIn), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("إنستا باي", formatMoney(active.instapayIn), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("فودافون كاش", formatMoney(active.walletIn), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiBox("بداية الدرج", formatMoney(active.shift.openingCash), Color.White, JBeautyColors.TextSecondary, Modifier.weight(1f))
                    KpiBox("تحصيل كاش", "+ ${formatMoney(active.cashIn)}", JBeautyColors.EmeraldSoft, JBeautyColors.Emerald, Modifier.weight(1f))
                    KpiBox("المصروفات", "- ${formatMoney(active.expensesTotal)}", JBeautyColors.RoseSoft, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox("إجمالي التحصيل", formatMoney(active.totalCollected), Color.White, JBeautyColors.Plum, Modifier.weight(1f))
                }

                // Compact Expense / Movement Strip
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = Color.White,
                    border = BorderStroke(1.dp, JBeautyColors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("تسجيل مصروف أو حركة خزنة", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = JBeautyColors.Plum)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf("expense" to "مصروف", "out" to "سحب", "in" to "إيداع").forEach { (k, lbl) ->
                                    CompactPill(label = lbl, selected = entryType == k, onClick = { entryType = k })
                                }
                            }
                        }
                        if (entryType == "expense") {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf("مصروفات تشغيلية", "شراء خامات ومخزون", "إيجار ومرافق", "رواتب وحوافز", "دعاية وإعلانات").forEach { cat ->
                                    CompactPill(label = cat, selected = expenseCategory == cat, onClick = { expenseCategory = cat })
                                }
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            PaymentMethodCycleChip(selected = entryMethod, onChange = { entryMethod = it })
                            CompactTextField(
                                value = entryDesc,
                                onValueChange = { entryDesc = it },
                                placeholder = "البيان / السبب",
                                modifier = Modifier.weight(1.5f),
                            )
                            CompactTextField(
                                value = entryAmount,
                                onValueChange = { entryAmount = it },
                                placeholder = "المبلغ ج.م",
                                keyboardType = KeyboardType.Number,
                                modifier = Modifier.weight(0.75f),
                            )
                            CompactActionButton(
                                label = "تسجيل",
                                onClick = {
                                    val amt = entryAmount.toDoubleOrNull() ?: 0.0
                                    if (entryDesc.isBlank() || amt <= 0) return@CompactActionButton
                                    scope.launch {
                                        try {
                                            if (entryType == "expense") {
                                                val isInv = if (expenseCategory.contains("مخزون") || expenseCategory.contains("خامات")) 1 else 0
                                                api.createExpense(entryDesc.trim(), amt, entryMethod, expenseCategory, isInv)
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
                            )
                        }
                    }
                }

                if (active.expenses.isNotEmpty() || active.movements.isNotEmpty()) {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("حركات الوردية الحالية", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = JBeautyColors.Plum)
                            active.expenses.forEach { e ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text("مصروف: ${e.description} (${paymentMethodLabel(e.paymentMethod)})", fontSize = 12.5.sp, modifier = Modifier.weight(1f))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text("- ${formatMoney(e.amount)}", color = JBeautyColors.Rose, fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                                        IconButton(onClick = { scope.launch { try { api.deleteExpense(e.id); loadAll() } catch (_: Exception) {} } }, modifier = Modifier.size(30.dp)) {
                                            Icon(Icons.Default.DeleteOutline, contentDescription = null, tint = JBeautyColors.Rose, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                            active.movements.forEach { m ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text("${if (m.type == "in") "إيداع" else "سحب"}: ${m.reason} (${paymentMethodLabel(m.paymentMethod)})", fontSize = 12.5.sp, modifier = Modifier.weight(1f))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            text = "${if (m.type == "in") "+" else "-"} ${formatMoney(m.amount)}",
                                            color = if (m.type == "in") JBeautyColors.Emerald else JBeautyColors.Rose,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 12.5.sp,
                                        )
                                        IconButton(onClick = { scope.launch { try { api.deleteTreasuryMovement(m.id); loadAll() } catch (_: Exception) {} } }, modifier = Modifier.size(30.dp)) {
                                            Icon(Icons.Default.DeleteOutline, contentDescription = null, tint = JBeautyColors.Rose, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                CompactActionButton(
                    label = "تقفيل الوردية الحالية",
                    icon = Icons.Default.Lock,
                    containerColor = JBeautyColors.Rose,
                    outlined = true,
                    onClick = { showCloseDialog = true },
                )
            }
        } else {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("today" to "اليوم", "week" to "آخر 7 أيام", "month" to "هذا الشهر").plus(
                        if (subTab == "profit") listOf("all" to "كل الوقت") else emptyList()
                    ).forEach { (k, lbl) ->
                        CompactPill(label = lbl, selected = rangePreset == k, onClick = { applyPreset(k) })
                    }
                }
                if (subTab == "profit" && accounting != null) {
                val ac = accounting!!
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiBox("صافي المبيعات", formatMoney(ac.netSales), Color.White, JBeautyColors.Plum, Modifier.weight(1f))
                    KpiBox("تكلفة الخامات", "- ${formatMoney(ac.materialCostCogs)}", JBeautyColors.RoseSoft, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox("عمولات + تشغيل", "- ${formatMoney(ac.totalCommissions + ac.operatingExpenses)}", Color.White, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox(
                        "صافي الربح (${ac.netMarginPct}%)",
                        formatMoney(ac.netProfit),
                        if (ac.netProfit >= 0) JBeautyColors.PeonySoft else JBeautyColors.RoseSoft,
                        if (ac.netProfit >= 0) JBeautyColors.Emerald else JBeautyColors.Rose,
                        Modifier.weight(1f),
                    )
                }

                Surface(shape = RoundedCornerShape(14.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("قائمة الأرباح والخسائر التفصيلية (P&L)", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("إجمالي المبيعات (${ac.invoicesCount} فاتورة)", fontSize = 12.5.sp)
                            Text(formatMoney(ac.grossSales), fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                        }
                        if (ac.totalDiscounts > 0) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("(-) الخصومات والعروض", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                                Text("- ${formatMoney(ac.totalDiscounts)}", fontSize = 12.5.sp, color = JBeautyColors.Rose)
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(-) تكلفة خامات الجلسات (COGS)", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                            Text("- ${formatMoney(ac.materialCostCogs)}", fontSize = 12.5.sp, color = JBeautyColors.Rose)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(=) مجمل الربح (${ac.grossMarginPct}%)", fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                            Text(formatMoney(ac.grossProfit), fontWeight = FontWeight.ExtraBold, fontSize = 12.5.sp, color = JBeautyColors.Plum)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(-) عمولات الدكاترة والاستاف", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                            Text("- ${formatMoney(ac.totalCommissions)}", fontSize = 12.5.sp, color = JBeautyColors.Rose)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(-) مصاريف التشغيل", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                            Text("- ${formatMoney(ac.operatingExpenses)}", fontSize = 12.5.sp, color = JBeautyColors.Rose)
                        }
                        HorizontalDivider(color = JBeautyColors.Border)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(=) صافي الربح النهائي", fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, color = JBeautyColors.Plum)
                            Text(
                                "${formatMoney(ac.netProfit)} (${ac.netMarginPct}%)",
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 14.sp,
                                color = if (ac.netProfit >= 0) JBeautyColors.Emerald else JBeautyColors.Rose,
                            )
                        }
                        HorizontalDivider(color = JBeautyColors.Border)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("قيمة المخزون الآن: ${formatMoney(ac.inventoryValuation)}", fontSize = 12.sp, color = JBeautyColors.TextSecondary)
                            Text("آجل مستحق: ${formatMoney(ac.allTimeReceivables)}", fontSize = 12.sp, color = if (ac.allTimeReceivables > 0) JBeautyColors.Rose else JBeautyColors.TextSecondary)
                        }
                    }
                }

                if (ac.services.isNotEmpty()) {
                    Surface(shape = RoundedCornerShape(14.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border), modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("أرباح كل خدمة في الفترة", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = JBeautyColors.Plum)
                            ac.services.forEach { sv ->
                                Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text("${sv.nameAr} (${sv.qty})", fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                                        Text(
                                            "مبيعات ${formatMoney(sv.salesTotal)} • خامات ${formatMoney(sv.costTotal)} • عمولة ${formatMoney(sv.commissionTotal)}",
                                            fontSize = 11.sp,
                                            color = JBeautyColors.TextSecondary,
                                        )
                                    }
                                    Text(
                                        "${formatMoney(sv.netProfit)} (${sv.marginPct}%)",
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 12.5.sp,
                                        color = if (sv.netProfit >= 0) JBeautyColors.Emerald else JBeautyColors.Rose,
                                    )
                                }
                                HorizontalDivider(color = JBeautyColors.Border)
                            }
                        }
                    }
                }
            }

            if (subTab == "report" && report != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        CompactActionButton(
                            label = "تصدير PDF",
                            icon = Icons.Default.PictureAsPdf,
                            onClick = { NativeShareUtils.exportDailyReportPdf(context, report!!, settings) },
                        )
                        CompactActionButton(
                            label = "تصدير Excel",
                            icon = Icons.Default.TableChart,
                            outlined = true,
                            onClick = { NativeShareUtils.exportDailyReportCsv(context, report!!) },
                        )
                    }
                }
            }

            if (subTab == "profit" && accounting != null) {
                val ac = accounting!!
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiBox("صافي المبيعات", formatMoney(ac.netSales), Color.White, JBeautyColors.Plum, Modifier.weight(1f))
                    KpiBox("تكلفة الخامات", "- ${formatMoney(ac.materialCostCogs)}", JBeautyColors.RoseSoft, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox("عمولات + تشغيل", "- ${formatMoney(ac.totalCommissions + ac.operatingExpenses)}", Color.White, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox(
                        "صافي الربح (${ac.netMarginPct}%)",
                        formatMoney(ac.netProfit),
                        if (ac.netProfit >= 0) JBeautyColors.PeonySoft else JBeautyColors.RoseSoft,
                        if (ac.netProfit >= 0) JBeautyColors.Emerald else JBeautyColors.Rose,
                        Modifier.weight(1f),
                    )
                }

                Surface(shape = RoundedCornerShape(14.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("قائمة الأرباح والخسائر التفصيلية (P&L)", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("إجمالي المبيعات (${ac.invoicesCount} فاتورة)", fontSize = 12.5.sp)
                            Text(formatMoney(ac.grossSales), fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                        }
                        if (ac.totalDiscounts > 0) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("(-) الخصومات والعروض", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                                Text("- ${formatMoney(ac.totalDiscounts)}", fontSize = 12.5.sp, color = JBeautyColors.Rose)
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(-) تكلفة خامات الجلسات (COGS)", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                            Text("- ${formatMoney(ac.materialCostCogs)}", fontSize = 12.5.sp, color = JBeautyColors.Rose)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(=) مجمل الربح (${ac.grossMarginPct}%)", fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                            Text(formatMoney(ac.grossProfit), fontWeight = FontWeight.ExtraBold, fontSize = 12.5.sp, color = JBeautyColors.Plum)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(-) عمولات الدكاترة والاستاف", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                            Text("- ${formatMoney(ac.totalCommissions)}", fontSize = 12.5.sp, color = JBeautyColors.Rose)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(-) مصاريف التشغيل", fontSize = 12.5.sp, color = JBeautyColors.TextSecondary)
                            Text("- ${formatMoney(ac.operatingExpenses)}", fontSize = 12.5.sp, color = JBeautyColors.Rose)
                        }
                        HorizontalDivider(color = JBeautyColors.Border)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("(=) صافي الربح النهائي", fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, color = JBeautyColors.Plum)
                            Text(
                                "${formatMoney(ac.netProfit)} (${ac.netMarginPct}%)",
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 14.sp,
                                color = if (ac.netProfit >= 0) JBeautyColors.Emerald else JBeautyColors.Rose,
                            )
                        }
                        HorizontalDivider(color = JBeautyColors.Border)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("قيمة المخزون الآن: ${formatMoney(ac.inventoryValuation)}", fontSize = 12.sp, color = JBeautyColors.TextSecondary)
                            Text("آجل مستحق: ${formatMoney(ac.allTimeReceivables)}", fontSize = 12.sp, color = if (ac.allTimeReceivables > 0) JBeautyColors.Rose else JBeautyColors.TextSecondary)
                        }
                    }
                }

                if (ac.services.isNotEmpty()) {
                    Surface(shape = RoundedCornerShape(14.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border), modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("أرباح كل خدمة في الفترة", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = JBeautyColors.Plum)
                            ac.services.forEach { sv ->
                                Row(Modifier.fillMaxWidth().padding(vertical = 2.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text("${sv.nameAr} (${sv.qty})", fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                                        Text(
                                            "مبيعات ${formatMoney(sv.salesTotal)} • خامات ${formatMoney(sv.costTotal)} • عمولة ${formatMoney(sv.commissionTotal)}",
                                            fontSize = 11.sp,
                                            color = JBeautyColors.TextSecondary,
                                        )
                                    }
                                    Text(
                                        "${formatMoney(sv.netProfit)} (${sv.marginPct}%)",
                                        fontWeight = FontWeight.ExtraBold,
                                        fontSize = 12.5.sp,
                                        color = if (sv.netProfit >= 0) JBeautyColors.Emerald else JBeautyColors.Rose,
                                    )
                                }
                                HorizontalDivider(color = JBeautyColors.Border)
                            }
                        }
                    }
                }
            }

            if (subTab == "report" && report != null) {
                val r = report!!
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiBox("إجمالي التحصيل", formatMoney(r.totalCollected), JBeautyColors.EmeraldSoft, JBeautyColors.Emerald, Modifier.weight(1f))
                    KpiBox("المصروفات", formatMoney(r.totalExpenses), JBeautyColors.RoseSoft, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox("الصافي", formatMoney(r.netIncome), JBeautyColors.PeonySoft, JBeautyColors.Plum, Modifier.weight(1f))
                    KpiBox("الفواتير", "${r.invoiceCount}", Color.White, JBeautyColors.TextPrimary, Modifier.weight(0.65f))
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiBox("كاش", formatMoney(r.cashCollected), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("فيزا", formatMoney(r.visaCollected), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("إنستا باي", formatMoney(r.instapayCollected), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                    KpiBox("فودافون كاش", formatMoney(r.walletCollected), Color.White, JBeautyColors.TextPrimary, Modifier.weight(1f))
                }

                Surface(shape = RoundedCornerShape(14.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("فواتير الفترة (${r.invoices.size})", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = JBeautyColors.Plum)
                        r.invoices.forEach { inv ->
                            Surface(
                                onClick = { onOpenInvoice(inv) },
                                color = JBeautyColors.SurfaceSoft,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(Modifier.padding(10.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${inv.invoiceNo} • ${inv.clientName.ifBlank { "عميل سريع" }}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text(
                                            inv.items.joinToString(" + ") { it.nameAr }.ifBlank { paymentMethodLabel(inv.paymentMethod) },
                                            fontSize = 11.5.sp,
                                            color = JBeautyColors.TextSecondary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    Text(formatMoney(inv.paidAmount), fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                                }
                            }
                        }
                    }
                }
            }

            if (subTab == "ledger" && ledger != null) {
                val lg = ledger!!
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiBox("الداخل", formatMoney(lg.totalIn), JBeautyColors.EmeraldSoft, JBeautyColors.Emerald, Modifier.weight(1f))
                    KpiBox("الخارج", formatMoney(lg.totalOut), JBeautyColors.RoseSoft, JBeautyColors.Rose, Modifier.weight(1f))
                    KpiBox("الصافي", formatMoney(lg.netFlow), JBeautyColors.PeonySoft, JBeautyColors.Plum, Modifier.weight(1f))
                }

                Surface(shape = RoundedCornerShape(14.dp), color = Color.White, border = BorderStroke(1.dp, JBeautyColors.Border), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("حركة الرايح والجاي (${lg.entries.size})", fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, color = JBeautyColors.Plum)
                        lg.entries.forEach { e ->
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(e.title, fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                                    Text("${paymentMethodLabel(e.method)} • ${formatDateTimeShort(e.createdAt)}", fontSize = 11.sp, color = JBeautyColors.TextSecondary)
                                }
                                Text(
                                    text = "${if (e.direction == "in") "+" else "-"} ${formatMoney(e.amount)}",
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 13.sp,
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
            title = { Text("تقفيل الوردية", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("المفروض في الدرج: ${formatMoney(active.expectedCash)}", fontWeight = FontWeight.Bold, fontSize = 13.5.sp, color = JBeautyColors.Plum)
                    CompactTextField(value = closeCashText, onValueChange = { closeCashText = it }, placeholder = "الكاش الفعلي في الدرج", keyboardType = KeyboardType.Number, modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = closeNotes, onValueChange = { closeNotes = it }, placeholder = "ملاحظات التقفيل (اختياري)", modifier = Modifier.fillMaxWidth())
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
        shape = RoundedCornerShape(14.dp),
        color = bg,
        border = BorderStroke(1.dp, JBeautyColors.BorderStrong),
    ) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(label, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(value, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = valueColor, maxLines = 1)
        }
    }
}
