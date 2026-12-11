package clinic.jbeauty.pos.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Receipt
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.ui.components.StatusBadge
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch

@Composable
fun InvoicesScreen(
    api: ApiClient,
    refreshKey: Int,
    onOpenInvoice: (Invoice) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var statusFilter by remember { mutableStateOf("all") }
    var invoices by remember { mutableStateOf<List<Invoice>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }

    fun load() {
        scope.launch {
            loading = true
            try {
                invoices = api.getInvoices(query.trim(), statusFilter)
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
            Text("الفواتير", style = MaterialTheme.typography.headlineMedium, color = JBeautyColors.Plum)
            IconButton(onClick = { load() }) {
                Icon(Icons.Default.Refresh, contentDescription = "تحديث", tint = JBeautyColors.Plum)
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it; load() },
                placeholder = { Text("ابحث برقم الفاتورة أو اسم العميلة أو الموبايل...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = Color.White,
                    unfocusedContainerColor = Color.White,
                ),
                modifier = Modifier.weight(1f),
            )
            listOf("all" to "الكل", "paid" to "مدفوعة", "partial" to "متبقي", "refunded" to "مرتجع").forEach { (k, lbl) ->
                FilterChip(
                    selected = statusFilter == k,
                    onClick = { statusFilter = k },
                    label = { Text(lbl, fontWeight = FontWeight.Bold) },
                )
            }
        }

        if (loading && invoices.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = JBeautyColors.Plum)
            }
        } else if (invoices.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("لا توجد فواتير مطابقة حالياً", color = JBeautyColors.TextMuted)
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(invoices, key = { it.id }) { inv ->
                    Surface(
                        onClick = { onOpenInvoice(inv) },
                        shape = RoundedCornerShape(16.dp),
                        color = Color.White,
                        border = BorderStroke(1.dp, JBeautyColors.Border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(16.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f),
                            ) {
                                Surface(
                                    color = JBeautyColors.PeonySoft,
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.size(44.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(Icons.Default.Receipt, contentDescription = null, tint = JBeautyColors.Plum)
                                    }
                                }
                                Column {
                                    Text(
                                        text = "${inv.invoiceNo} • ${inv.clientName.ifBlank { "عميل سريع" }}",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 15.sp,
                                        color = JBeautyColors.TextPrimary,
                                    )
                                    Text(
                                        text = "${formatDateTimeShort(inv.createdAt)} • ${paymentMethodLabel(inv.paymentMethod)}",
                                        fontSize = 13.sp,
                                        color = JBeautyColors.TextSecondary,
                                    )
                                }
                            }
                            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(formatMoney(inv.total), fontWeight = FontWeight.ExtraBold, fontSize = 16.sp, color = JBeautyColors.Plum)
                                StatusBadge(
                                    text = when {
                                        inv.isRefunded -> "مرتجع"
                                        inv.remainingAmount > 0.01 -> "متبقي ${formatMoney(inv.remainingAmount)}"
                                        else -> "مدفوعة"
                                    },
                                    bg = when {
                                        inv.isRefunded -> JBeautyColors.RoseSoft
                                        inv.remainingAmount > 0.01 -> JBeautyColors.AmberSoft
                                        else -> JBeautyColors.EmeraldSoft
                                    },
                                    fg = when {
                                        inv.isRefunded -> JBeautyColors.Rose
                                        inv.remainingAmount > 0.01 -> JBeautyColors.Amber
                                        else -> JBeautyColors.Emerald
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
