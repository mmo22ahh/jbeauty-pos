package clinic.jbeauty.pos.ui.screens

import android.widget.Toast
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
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
import java.util.Date
import java.util.Locale

@Composable
fun PosScreen(
    isTablet: Boolean,
    isCompactTablet: Boolean,
    bootstrap: BootstrapData,
    api: ApiClient,
    linkedAppointment: Appointment?,
    onClearLinkedAppointment: () -> Unit,
    onInvoiceCreated: (Invoice) -> Unit,
    onRefreshData: () -> Unit,
) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()

    var searchQuery by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("الكل") }
    var cart by remember { mutableStateOf<List<CartLine>>(emptyList()) }
    var heldInvoices by remember { mutableStateOf(api.getHeldInvoices()) }

    var selectedClient by remember { mutableStateOf<Client?>(null) }
    var selectedClientDetails by remember { mutableStateOf<ClientDetails?>(null) }
    var quickClientName by remember { mutableStateOf("") }
    var quickClientPhone by remember { mutableStateOf("") }
    var showClientPicker by remember { mutableStateOf(false) }

    var discountText by remember { mutableStateOf("") }
    var discountPercent by remember { mutableStateOf<Int?>(null) }
    var promoOverridden by remember { mutableStateOf(false) }
    var notes by remember { mutableStateOf("") }

    var paymentMethod by remember { mutableStateOf("cash") }
    var splitMode by remember { mutableStateOf(false) }
    var splitLines by remember {
        mutableStateOf(
            listOf(
                SplitPaymentLine("cash", ""),
                SplitPaymentLine("visa", ""),
            )
        )
    }
    var customPaidText by remember { mutableStateOf("") }

    var submitting by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var showMobileCart by remember { mutableStateOf(false) }
    var showCustomItemDialog by remember { mutableStateOf(false) }

    val defaultStaffId = bootstrap.staff.firstOrNull()?.id

    LaunchedEffect(selectedClient?.id) {
        val cid = selectedClient?.id
        if (cid == null || cid <= 0) {
            selectedClientDetails = null
        } else {
            selectedClientDetails = try {
                api.getClientDetails(cid)
            } catch (_: Exception) {
                null
            }
        }
    }

    fun holdCurrentCart() {
        if (cart.isEmpty()) return
        val label = selectedClient?.name
            ?: quickClientName.trim().ifBlank { null }
            ?: quickClientPhone.trim().ifBlank { null }
            ?: "عميلة #${heldInvoices.size + 1}"
        val nowTime = SimpleDateFormat("hh:mm a", Locale.US).format(Date())
        val held = HeldInvoice(
            id = System.currentTimeMillis().toString(),
            label = label,
            createdAt = nowTime,
            clientId = selectedClient?.id,
            quickClientName = quickClientName,
            quickClientPhone = quickClientPhone,
            cart = cart,
            discountText = discountText,
            discountPercent = discountPercent,
            notes = notes,
        )
        val updated = listOf(held) + heldInvoices
        heldInvoices = updated
        api.saveHeldInvoices(updated)
        cart = emptyList()
        selectedClient = null
        selectedClientDetails = null
        quickClientName = ""
        quickClientPhone = ""
        discountText = ""
        discountPercent = null
        promoOverridden = false
        notes = ""
        showMobileCart = false
        onClearLinkedAppointment()
        Toast.makeText(context, "تم تعليق فاتورة $label مؤقتاً", Toast.LENGTH_SHORT).show()
    }

    fun resumeHeldCart(held: HeldInvoice) {
        val updated = heldInvoices.filterNot { it.id == held.id }
        heldInvoices = updated
        api.saveHeldInvoices(updated)
        cart = held.cart
        selectedClient = held.clientId?.let { id -> bootstrap.clients.find { it.id == id } }
        quickClientName = held.quickClientName
        quickClientPhone = held.quickClientPhone
        discountText = held.discountText
        discountPercent = held.discountPercent
        promoOverridden = held.discountPercent != null || held.discountText.isNotBlank()
        notes = held.notes
        if (!isTablet) showMobileCart = true
    }

    fun deleteHeldCart(id: String) {
        val updated = heldInvoices.filterNot { it.id == id }
        heldInvoices = updated
        api.saveHeldInvoices(updated)
    }

    LaunchedEffect(linkedAppointment?.id) {
        if (linkedAppointment != null) {
            val matchedClient = bootstrap.clients.find {
                it.id == linkedAppointment.clientId || (linkedAppointment.clientPhone.isNotBlank() && it.phone == linkedAppointment.clientPhone)
            }
            if (matchedClient != null) {
                selectedClient = matchedClient
                quickClientName = ""
                quickClientPhone = ""
            } else {
                selectedClient = null
                quickClientName = linkedAppointment.clientName
                quickClientPhone = linkedAppointment.clientPhone
            }
            val matchedItem = bootstrap.catalog.find { it.id == linkedAppointment.catalogId }
            val line = CartLine(
                key = "appt-${linkedAppointment.id}",
                catalogId = matchedItem?.id ?: linkedAppointment.catalogId,
                itemType = matchedItem?.type ?: "service",
                nameAr = linkedAppointment.serviceNameAr.ifBlank { matchedItem?.nameAr ?: "جلسة" },
                nameEn = linkedAppointment.serviceNameEn.ifBlank { matchedItem?.nameEn ?: "Session" },
                unitPrice = if (linkedAppointment.price > 0) linkedAppointment.price else (matchedItem?.price ?: 0.0),
                qty = 1,
                staffId = linkedAppointment.staffId ?: defaultStaffId,
            )
            cart = listOf(line)
            notes = linkedAppointment.notes
        }
    }

    val categories = remember(bootstrap.catalog) {
        listOf("الكل") + bootstrap.catalog.map { it.categoryAr.ifBlank { "جلسات" } }.distinct()
    }

    val filteredCatalog = remember(bootstrap.catalog, searchQuery, selectedCategory) {
        bootstrap.catalog.filter { item ->
            val catOk = selectedCategory == "الكل" || item.categoryAr.ifBlank { "جلسات" } == selectedCategory
            val q = searchQuery.trim().lowercase()
            val qOk = q.isEmpty() || item.nameAr.lowercase().contains(q) || item.nameEn.lowercase().contains(q) || item.categoryAr.lowercase().contains(q)
            catOk && qOk
        }
    }

    val isPromoActive = remember(bootstrap.settings) { bootstrap.settings.isPromoCurrentlyActive() }
    val activePromoName = bootstrap.settings.promoNameAr.ifBlank { "عرض أسبوع الافتتاح" }
    val defaultPromoPct = bootstrap.settings.promoPercent.toInt().coerceIn(0, 100)

    LaunchedEffect(cart.isEmpty(), isPromoActive, defaultPromoPct, promoOverridden) {
        if (cart.isEmpty()) {
            promoOverridden = false
            discountPercent = null
            discountText = ""
        } else if (isPromoActive && defaultPromoPct > 0 && !promoOverridden) {
            discountPercent = defaultPromoPct
            discountText = ""
        }
    }

    val subtotal = cart.sumOf { it.unitPrice * it.qty }
    val discount = if (discountPercent != null) {
        kotlin.math.round(subtotal * (discountPercent!!.coerceIn(0, 100) / 100.0)).coerceIn(0.0, subtotal)
    } else {
        (discountText.toDoubleOrNull() ?: 0.0).coerceIn(0.0, subtotal)
    }
    val effectivePromoPct = when {
        discount <= 0.0 -> 0.0
        discountPercent != null -> discountPercent!!.toDouble()
        subtotal > 0.0 -> kotlin.math.round((discount / subtotal) * 100.0)
        else -> 0.0
    }
    val total = (subtotal - discount).coerceAtLeast(0.0)

    fun addCatalogToCart(item: CatalogItem) {
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        val existing = cart.find { it.catalogId == item.id }
        cart = if (existing != null) {
            cart.map { if (it.key == existing.key) it.copy(qty = it.qty + 1) else it }
        } else {
            cart + CartLine(
                key = "cat-${item.id}",
                catalogId = item.id,
                itemType = item.type,
                nameAr = item.nameAr,
                nameEn = item.nameEn,
                unitPrice = item.price,
                qty = 1,
                staffId = defaultStaffId,
            )
        }
    }

    fun submitCheckout() {
        if (cart.isEmpty() || submitting) return
        scope.launch {
            submitting = true
            errorMsg = null
            try {
                val payments: List<Pair<String, Double>> = if (splitMode) {
                    splitLines.mapNotNull { line ->
                        val amt = line.amountText.toDoubleOrNull() ?: 0.0
                        if (amt > 0) line.method to amt else null
                    }
                } else {
                    val paidAmt = if (customPaidText.isBlank()) total else (customPaidText.toDoubleOrNull() ?: 0.0)
                    if (paidAmt > 0) listOf(paymentMethod to paidAmt) else emptyList()
                }

                val created = api.createInvoice(
                    clientId = selectedClient?.id,
                    clientName = if (selectedClient != null) "" else quickClientName.trim(),
                    clientPhone = if (selectedClient != null) "" else quickClientPhone.trim(),
                    discount = discount,
                    promoName = if (isPromoActive && discount > 0) activePromoName else "",
                    promoPercent = if (isPromoActive && discount > 0) effectivePromoPct else 0.0,
                    notes = notes.trim(),
                    appointmentId = linkedAppointment?.id,
                    items = cart,
                    payments = payments,
                )

                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                cart = emptyList()
                discountText = ""
                discountPercent = null
                promoOverridden = false
                customPaidText = ""
                notes = ""
                selectedClient = null
                quickClientName = ""
                quickClientPhone = ""
                splitMode = false
                splitLines = listOf(SplitPaymentLine("cash", ""), SplitPaymentLine("visa", ""))
                showMobileCart = false
                onClearLinkedAppointment()
                onInvoiceCreated(created)
                onRefreshData()
            } catch (e: Exception) {
                errorMsg = e.message ?: "تعذر إصدار الفاتورة"
            } finally {
                submitting = false
            }
        }
    }

    val catalogPane: @Composable (Modifier) -> Unit = { mod ->
        Column(modifier = mod, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            // Compact Search + Custom Item Row
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CompactTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = "ابحث عن جلسة أو باقة...",
                    leadingIcon = Icons.Default.Search,
                    modifier = Modifier.weight(1f),
                )
                CompactActionButton(
                    label = "بند حر",
                    icon = Icons.Default.Add,
                    containerColor = JBeautyColors.PeonySoft,
                    contentColor = JBeautyColors.Plum,
                    onClick = { showCustomItemDialog = true },
                )
            }

            // Held Invoices quick resume strip
            if (heldInvoices.isNotEmpty()) {
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    item {
                        Text("معلقة:", fontSize = 11.5.sp, fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                    }
                    items(heldInvoices, key = { it.id }) { h ->
                        Surface(
                            onClick = { resumeHeldCart(h) },
                            shape = RoundedCornerShape(9.dp),
                            color = JBeautyColors.AmberSoft,
                            border = BorderStroke(1.dp, JBeautyColors.Amber.copy(alpha = 0.45f)),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(Icons.Default.PauseCircleOutline, contentDescription = null, tint = JBeautyColors.Amber, modifier = Modifier.size(14.dp))
                                Text(
                                    text = "${h.label} (${h.cart.sumOf { it.qty }})",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = JBeautyColors.TextPrimary,
                                )
                                Icon(
                                    Icons.Default.Close,
                                    contentDescription = "حذف",
                                    tint = JBeautyColors.TextSecondary,
                                    modifier = Modifier.size(13.dp).clickable { deleteHeldCart(h.id) },
                                )
                            }
                        }
                    }
                }
            }

            // Compact Category Pills
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(categories) { cat ->
                    CompactPill(
                        label = cat,
                        selected = cat == selectedCategory,
                        onClick = { selectedCategory = cat },
                    )
                }
            }

            // Dense, Crisp Service Grid (3 columns on Samsung Tab A 2016)
            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = if (isTablet) 144.dp else 140.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(bottom = if (isTablet) 8.dp else 74.dp),
                modifier = Modifier.weight(1f),
            ) {
                items(filteredCatalog, key = { it.id }) { item ->
                    val inCartQty = cart.find { it.catalogId == item.id }?.qty ?: 0
                    val isPkg = item.type == "package" || item.sessionsCount > 1
                    val isProd = item.type == "product"
                    val pillBg = when {
                        isPkg -> JBeautyColors.WarmGoldSoft
                        isProd -> JBeautyColors.EmeraldSoft
                        else -> JBeautyColors.PeonySoft
                    }
                    val pillFg = when {
                        isPkg -> JBeautyColors.WarmGoldText
                        isProd -> JBeautyColors.Emerald
                        else -> JBeautyColors.BurgundyStart
                    }
                    val cardBg by animateColorAsState(
                        targetValue = if (inCartQty > 0) JBeautyColors.PeonySoft else Color.White,
                        animationSpec = tween(160),
                        label = "cardBg",
                    )
                    val cardScale by animateFloatAsState(
                        targetValue = if (inCartQty > 0) 1.015f else 1f,
                        animationSpec = tween(160),
                        label = "cardScale",
                    )
                    Surface(
                        onClick = { addCatalogToCart(item) },
                        shape = RoundedCornerShape(14.dp),
                        color = cardBg,
                        border = BorderStroke(
                            width = if (inCartQty > 0) 1.6.dp else 1.dp,
                            color = if (inCartQty > 0) JBeautyColors.BurgundyStart else JBeautyColors.Border,
                        ),
                        modifier = Modifier.scale(cardScale),
                    ) {
                        Column(
                            modifier = Modifier
                                .padding(horizontal = 11.dp, vertical = 10.dp)
                                .defaultMinSize(minHeight = 82.dp),
                            verticalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = pillBg,
                                ) {
                                    Text(
                                        text = when {
                                            item.sessionsCount > 1 -> "باقة ${item.sessionsCount} جلسات"
                                            isProd -> "منتج"
                                            else -> item.categoryAr.ifBlank { "جلسة" }
                                        },
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = pillFg,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                    )
                                }
                                if (inCartQty > 0) {
                                    Box(
                                        modifier = Modifier
                                            .size(21.dp)
                                            .clip(CircleShape)
                                            .background(JBeautyColors.BurgundyStart),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text("$inCartQty", color = Color.White, fontSize = 10.5.sp, fontWeight = FontWeight.ExtraBold)
                                    }
                                }
                            }
                            Text(
                                text = item.nameAr,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = JBeautyColors.TextPrimary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                lineHeight = 16.sp,
                                modifier = Modifier.padding(vertical = 4.dp),
                            )
                            Text(
                                text = formatMoney(item.price),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = JBeautyColors.BurgundyStart,
                            )
                        }
                    }
                }
            }
        }
    }

    val checkoutPane: @Composable (Modifier) -> Unit = { mod ->
        Surface(
            modifier = mod,
            shape = RoundedCornerShape(14.dp),
            color = Color.White,
            border = BorderStroke(1.dp, JBeautyColors.Border),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(11.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                // Blush Header
                Surface(
                    shape = RoundedCornerShape(11.dp),
                    color = JBeautyColors.PeonySoft,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 7.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = if (cart.isEmpty()) "الفاتورة الحالية" else "الفاتورة (${cart.sumOf { it.qty }})",
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 13.5.sp,
                            color = JBeautyColors.BurgundyStart,
                        )
                        if (cart.isNotEmpty()) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Surface(
                                    onClick = { holdCurrentCart() },
                                    shape = RoundedCornerShape(7.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, JBeautyColors.Border),
                                ) {
                                    Text(
                                        text = "تعليق",
                                        color = JBeautyColors.Amber,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                    )
                                }
                                Text(
                                    text = "مسح",
                                    color = JBeautyColors.Rose,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(6.dp))
                                        .clickable { cart = emptyList(); onClearLinkedAppointment() }
                                        .padding(horizontal = 6.dp, vertical = 2.dp),
                                )
                            }
                        }
                    }
                }

                // Compact Client Selector + Live Auto-Lookup & Client Health/Package Alerts
                if (selectedClient != null) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Surface(
                            color = JBeautyColors.PeonySoft,
                            shape = RoundedCornerShape(9.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(selectedClient!!.name, fontWeight = FontWeight.Bold, color = JBeautyColors.Plum, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    if (selectedClient!!.phone.isNotBlank()) {
                                        Text(selectedClient!!.phone, color = JBeautyColors.TextSecondary, fontSize = 11.sp)
                                    }
                                }
                                Icon(
                                    Icons.Default.Close,
                                    contentDescription = null,
                                    tint = JBeautyColors.Plum,
                                    modifier = Modifier.size(16.dp).clickable { selectedClient = null; selectedClientDetails = null },
                                )
                            }
                        }

                        val allergy = selectedClientDetails?.client?.allergies?.takeIf { it.isNotBlank() && it != "لا يوجد" }
                        if (allergy != null) {
                            Surface(color = JBeautyColors.AmberSoft, shape = RoundedCornerShape(7.dp), modifier = Modifier.fillMaxWidth()) {
                                Text("تنبيه حساسية: $allergy", color = JBeautyColors.Amber, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
                            }
                        }

                        if ((selectedClient!!.balanceDue) > 0.01) {
                            Surface(color = JBeautyColors.RoseSoft, shape = RoundedCornerShape(7.dp), modifier = Modifier.fillMaxWidth()) {
                                Text("متبقي سابق: ${formatMoney(selectedClient!!.balanceDue)}", color = JBeautyColors.Rose, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
                            }
                        }

                        val activePkgs = selectedClientDetails?.packages?.filter { it.status == "active" && it.usedSessions < it.totalSessions }.orEmpty()
                        activePkgs.forEach { pkg ->
                            Surface(
                                color = JBeautyColors.EmeraldSoft,
                                shape = RoundedCornerShape(8.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(pkg.packageNameAr, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text("متبقي ${pkg.totalSessions - pkg.usedSessions} من ${pkg.totalSessions} جلسات", fontSize = 10.5.sp, color = JBeautyColors.Emerald, fontWeight = FontWeight.Bold)
                                    }
                                    Surface(
                                        onClick = {
                                            scope.launch {
                                                try {
                                                    api.redeemPackageSession(pkg.id, defaultStaffId)
                                                    selectedClientDetails = api.getClientDetails(selectedClient!!.id)
                                                    onRefreshData()
                                                    Toast.makeText(context, "تم خصم جلسة من ${pkg.packageNameAr}", Toast.LENGTH_SHORT).show()
                                                } catch (e: Exception) {
                                                    Toast.makeText(context, e.message ?: "تعذر خصم الجلسة", Toast.LENGTH_SHORT).show()
                                                }
                                            }
                                        },
                                        shape = RoundedCornerShape(6.dp),
                                        color = JBeautyColors.Emerald,
                                    ) {
                                        Text("خصم جلسة", color = Color.White, fontSize = 10.5.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
                                    }
                                }
                            }
                        }
                    }
                } else {
                    val liveMatches = remember(bootstrap.clients, quickClientName, quickClientPhone) {
                        val qn = quickClientName.trim()
                        val qp = quickClientPhone.trim()
                        if (qn.length < 2 && qp.length < 3) emptyList()
                        else bootstrap.clients.filter {
                            (qn.length >= 2 && it.name.contains(qn, ignoreCase = true)) ||
                                (qp.length >= 3 && it.phone.contains(qp))
                        }.take(3)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                            CompactTextField(
                                value = quickClientName,
                                onValueChange = { quickClientName = it },
                                placeholder = "اسم العميلة",
                                modifier = Modifier.weight(1f),
                            )
                            CompactTextField(
                                value = quickClientPhone,
                                onValueChange = { quickClientPhone = it },
                                placeholder = "الموبايل",
                                keyboardType = KeyboardType.Phone,
                                modifier = Modifier.weight(1f),
                            )
                            Surface(
                                onClick = { showClientPicker = true },
                                shape = RoundedCornerShape(9.dp),
                                color = JBeautyColors.PeonySoft,
                                modifier = Modifier.size(38.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Default.People, contentDescription = "العملاء", tint = JBeautyColors.Plum, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                        if (liveMatches.isNotEmpty()) {
                            Surface(
                                color = Color.White,
                                shape = RoundedCornerShape(8.dp),
                                border = BorderStroke(1.dp, JBeautyColors.Plum.copy(alpha = 0.35f)),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column {
                                    liveMatches.forEach { m ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable {
                                                    selectedClient = m
                                                    quickClientName = ""
                                                    quickClientPhone = ""
                                                }
                                                .padding(horizontal = 9.dp, vertical = 6.dp),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Text(m.name, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.Plum)
                                            Text(m.phone, fontSize = 11.sp, color = JBeautyColors.TextSecondary)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Scrollable Cart Items (spacious even on 600dp tall tablets)
                if (cart.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Icon(Icons.Default.PointOfSale, contentDescription = null, tint = JBeautyColors.BorderStrong, modifier = Modifier.size(28.dp))
                            Text("اضغط على أي جلسة لإضافتها", color = JBeautyColors.TextMuted, fontSize = 12.sp)
                        }
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        items(cart, key = { it.key }) { line ->
                            Surface(
                                color = JBeautyColors.SurfaceSoft,
                                shape = RoundedCornerShape(9.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(line.nameAr, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(formatMoney(line.unitPrice * line.qty), color = JBeautyColors.Plum, fontWeight = FontWeight.Bold, fontSize = 11.5.sp)
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                                        SmallQtyButton(Icons.Default.Remove) {
                                            cart = if (line.qty <= 1) cart.filterNot { it.key == line.key }
                                            else cart.map { if (it.key == line.key) it.copy(qty = it.qty - 1) else it }
                                        }
                                        Text("${line.qty}", fontWeight = FontWeight.ExtraBold, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 3.dp))
                                        SmallQtyButton(Icons.Default.Add) {
                                            cart = cart.map { if (it.key == line.key) it.copy(qty = it.qty + 1) else it }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                HorizontalDivider(color = JBeautyColors.Border)

                // Active Promo / 1-Tap Quick Discount % Strip
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (isPromoActive) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(activePromoName, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum)
                            if (discount > 0) {
                                Text("- ${formatMoney(discount)}", fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Emerald)
                            }
                        }
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                        listOf(0, 10, 15, 20, 25, 30).forEach { pct ->
                            val selected = (pct == 0 && discount <= 0.0) || (pct > 0 && discountPercent == pct)
                            Surface(
                                onClick = {
                                    promoOverridden = true
                                    discountText = ""
                                    discountPercent = if (pct == 0) 0 else pct
                                },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(7.dp),
                                color = if (selected) JBeautyColors.Plum else JBeautyColors.SurfaceSoft,
                                border = BorderStroke(1.dp, if (selected) JBeautyColors.Plum else JBeautyColors.Border),
                            ) {
                                Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 5.dp)) {
                                    Text(
                                        text = if (pct == 0) "بدون" else "$pct%",
                                        fontSize = 10.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (selected) Color.White else JBeautyColors.TextPrimary,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }
                }

                // Compact Discount & Paid Row
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CompactTextField(
                        value = discountText,
                        onValueChange = {
                            promoOverridden = true
                            discountPercent = null
                            discountText = it
                        },
                        placeholder = if (discountPercent != null && discountPercent!! > 0) "خصم ${discountPercent}%" else "خصم ج.م",
                        keyboardType = KeyboardType.Number,
                        modifier = Modifier.weight(0.9f),
                    )
                    if (!splitMode) {
                        CompactTextField(
                            value = customPaidText,
                            onValueChange = { customPaidText = it },
                            placeholder = "المدفوع (فارغ = كامل)",
                            keyboardType = KeyboardType.Number,
                            modifier = Modifier.weight(1.3f),
                        )
                    }
                }

                // Payment Methods Capsule
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("طريقة الدفع", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                        Text(
                            text = if (splitMode) "دفع واحد" else "دفع مقسم؟",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = JBeautyColors.Plum,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable {
                                    splitMode = !splitMode
                                    if (splitMode && splitLines.all { it.amountText.isBlank() } && total > 0) {
                                        val half = (total / 2.0).toInt().toString()
                                        splitLines = listOf(SplitPaymentLine("cash", half), SplitPaymentLine("visa", (total - half.toDouble()).toInt().toString()))
                                    }
                                }
                                .padding(horizontal = 4.dp, vertical = 1.dp),
                        )
                    }

                    if (!splitMode) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            listOf("cash" to "كاش", "visa" to "فيزا", "instapay" to "إنستا", "wallet" to "فودافون").forEach { (key, label) ->
                                val active = paymentMethod == key
                                Surface(
                                    onClick = { paymentMethod = key },
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(8.dp),
                                    color = if (active) JBeautyColors.Plum else JBeautyColors.SurfaceSoft,
                                    border = BorderStroke(1.dp, if (active) JBeautyColors.Plum else JBeautyColors.Border),
                                ) {
                                    Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 7.dp, horizontal = 2.dp)) {
                                        Text(
                                            text = label,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (active) Color.White else JBeautyColors.TextPrimary,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                        }
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            splitLines.forEachIndexed { idx, line ->
                                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                                    PaymentMethodCycleChip(
                                        selected = line.method,
                                        onChange = { m ->
                                            splitLines = splitLines.toMutableList().also { it[idx] = line.copy(method = m) }
                                        },
                                    )
                                    CompactTextField(
                                        value = line.amountText,
                                        onValueChange = { v ->
                                            splitLines = splitLines.toMutableList().also { it[idx] = line.copy(amountText = v) }
                                        },
                                        placeholder = "المبلغ",
                                        keyboardType = KeyboardType.Number,
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                    }
                }

                errorMsg?.let {
                    Text(it, color = JBeautyColors.Rose, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                }

                // Live Change Due / Remaining Balance Hint
                if (!splitMode && customPaidText.isNotBlank() && total > 0) {
                    val customVal = customPaidText.toDoubleOrNull() ?: 0.0
                    if (paymentMethod == "cash" && customVal > total + 0.01) {
                        Surface(color = JBeautyColors.EmeraldSoft, shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth()) {
                            Row(modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("الباقي للعميلة", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.Emerald)
                                Text(formatMoney(customVal - total), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Emerald)
                            }
                        }
                    } else if (customVal < total - 0.01) {
                        Surface(color = JBeautyColors.RoseSoft, shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth()) {
                            Row(modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("متبقي على الفاتورة", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.Rose)
                                Text(formatMoney(total - customVal), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Rose)
                            }
                        }
                    }
                }

                // Compact Total + Checkout CTA
                Surface(
                    color = JBeautyColors.PeonySoft,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("الإجمالي", fontWeight = FontWeight.Bold, color = JBeautyColors.Plum, fontSize = 13.sp)
                        Text(formatMoney(total), fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum, fontSize = 16.sp)
                    }
                }

                Surface(
                    onClick = { if (cart.isNotEmpty() && !submitting) submitCheckout() },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp),
                    shape = RoundedCornerShape(12.dp),
                    color = Color.Transparent,
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                if (cart.isNotEmpty() && !submitting) {
                                    Brush.horizontalGradient(listOf(JBeautyColors.BurgundyStart, JBeautyColors.BurgundyEnd))
                                } else {
                                    Brush.horizontalGradient(listOf(JBeautyColors.Plum.copy(alpha = 0.42f), JBeautyColors.BurgundyEnd.copy(alpha = 0.42f)))
                                }
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (submitting) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                        } else {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color.White, modifier = Modifier.size(17.dp))
                                Text("إصدار الفاتورة", color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.ExtraBold)
                            }
                        }
                    }
                }
            }
        }
    }

    if (isTablet) {
        val checkoutWidth = if (isCompactTablet) 292.dp else 336.dp
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            catalogPane(Modifier.weight(1f).fillMaxHeight())
            checkoutPane(Modifier.width(checkoutWidth).fillMaxHeight())
        }
    } else {
        Box(modifier = Modifier.fillMaxSize()) {
            if (showMobileCart) {
                Column(modifier = Modifier.fillMaxSize().padding(10.dp)) {
                    TextButton(onClick = { showMobileCart = false }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null)
                        Spacer(Modifier.width(5.dp))
                        Text("رجوع للجلسات", fontWeight = FontWeight.Bold)
                    }
                    checkoutPane(Modifier.weight(1f).fillMaxWidth())
                }
            } else {
                catalogPane(Modifier.fillMaxSize().padding(10.dp))
                if (cart.isNotEmpty()) {
                    Button(
                        onClick = { showMobileCart = true },
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .padding(12.dp)
                            .height(48.dp),
                        shape = RoundedCornerShape(13.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    ) {
                        Text(
                            "عرض الفاتورة (${cart.sumOf { it.qty }}) • ${formatMoney(total)}",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.ExtraBold,
                        )
                    }
                }
            }
        }
    }

    if (showClientPicker) {
        var q by remember { mutableStateOf("") }
        val filtered = remember(bootstrap.clients, q) {
            bootstrap.clients.filter {
                q.isBlank() || it.name.contains(q, ignoreCase = true) || it.phone.contains(q)
            }
        }
        AlertDialog(
            onDismissRequest = { showClientPicker = false },
            title = { Text("اختيار عميلة مسجلة", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(modifier = Modifier.heightIn(max = 340.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    CompactTextField(
                        value = q,
                        onValueChange = { q = it },
                        placeholder = "ابحث بالاسم أو الموبايل...",
                        leadingIcon = Icons.Default.Search,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        items(filtered, key = { it.id }) { client ->
                            Surface(
                                onClick = {
                                    selectedClient = client
                                    quickClientName = ""
                                    quickClientPhone = ""
                                    showClientPicker = false
                                },
                                shape = RoundedCornerShape(9.dp),
                                color = JBeautyColors.SurfaceSoft,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(client.name, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text(client.phone, color = JBeautyColors.TextSecondary, fontSize = 12.sp)
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showClientPicker = false }) { Text("إغلاق") }
            },
        )
    }

    if (showCustomItemDialog) {
        var itemName by remember { mutableStateOf("") }
        var itemPrice by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showCustomItemDialog = false },
            title = { Text("إضافة بند حر للفاتورة", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    CompactTextField(value = itemName, onValueChange = { itemName = it }, placeholder = "اسم الجلسة أو المنتج", modifier = Modifier.fillMaxWidth())
                    CompactTextField(value = itemPrice, onValueChange = { itemPrice = it }, placeholder = "السعر (ج.م)", keyboardType = KeyboardType.Number, modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    onClick = {
                        val p = itemPrice.toDoubleOrNull() ?: 0.0
                        if (itemName.isNotBlank() && p > 0) {
                            cart = cart + CartLine(
                                key = "custom-${System.currentTimeMillis()}",
                                catalogId = null,
                                itemType = "service",
                                nameAr = itemName.trim(),
                                nameEn = itemName.trim(),
                                unitPrice = p,
                                qty = 1,
                                staffId = defaultStaffId,
                            )
                            showCustomItemDialog = false
                        }
                    },
                ) { Text("إضافة") }
            },
            dismissButton = {
                TextButton(onClick = { showCustomItemDialog = false }) { Text("إلغاء") }
            },
        )
    }
}

@Composable
private fun SmallQtyButton(icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(6.dp),
        color = Color.White,
        border = BorderStroke(1.dp, JBeautyColors.Border),
        modifier = Modifier.size(25.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(14.dp), tint = JBeautyColors.Plum)
        }
    }
}
