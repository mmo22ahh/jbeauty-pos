package clinic.jbeauty.pos.ui.screens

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import clinic.jbeauty.pos.data.*
import clinic.jbeauty.pos.ui.theme.JBeautyColors
import kotlinx.coroutines.launch

@Composable
fun PosScreen(
    isTablet: Boolean,
    bootstrap: BootstrapData,
    api: ApiClient,
    linkedAppointment: Appointment?,
    onClearLinkedAppointment: () -> Unit,
    onInvoiceCreated: (Invoice) -> Unit,
    onRefreshData: () -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()

    var searchQuery by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("الكل") }
    var cart by remember { mutableStateOf<List<CartLine>>(emptyList()) }

    var selectedClient by remember { mutableStateOf<Client?>(null) }
    var quickClientName by remember { mutableStateOf("") }
    var quickClientPhone by remember { mutableStateOf("") }
    var showClientPicker by remember { mutableStateOf(false) }

    var discountText by remember { mutableStateOf("") }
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

    // Pre-fill POS when arriving from "تحويل للكاشير" in Bookings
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

    val subtotal = cart.sumOf { it.unitPrice * it.qty }
    val discount = (discountText.toDoubleOrNull() ?: 0.0).coerceIn(0.0, subtotal)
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
                    notes = notes.trim(),
                    appointmentId = linkedAppointment?.id,
                    items = cart,
                    payments = payments,
                )

                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                cart = emptyList()
                discountText = ""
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
        Column(modifier = mod, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // Search + Custom item button
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("ابحث عن جلسة أو باقة...") },
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = JBeautyColors.TextMuted) },
                    trailingIcon = {
                        if (searchQuery.isNotEmpty()) {
                            IconButton(onClick = { searchQuery = "" }) {
                                Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(18.dp))
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = Color.White,
                        unfocusedContainerColor = Color.White,
                        focusedBorderColor = JBeautyColors.Plum,
                        unfocusedBorderColor = JBeautyColors.Border,
                    ),
                    modifier = Modifier.weight(1f),
                )
                FilledTonalButton(
                    onClick = { showCustomItemDialog = true },
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.filledTonalButtonColors(
                        containerColor = JBeautyColors.PeonySoft,
                        contentColor = JBeautyColors.Plum,
                    ),
                    modifier = Modifier.height(54.dp),
                ) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("بند حر", fontWeight = FontWeight.Bold)
                }
            }

            // Category Pills
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(categories) { cat ->
                    val active = cat == selectedCategory
                    Surface(
                        color = if (active) JBeautyColors.Plum else Color.White,
                        contentColor = if (active) Color.White else JBeautyColors.TextSecondary,
                        shape = RoundedCornerShape(999.dp),
                        border = BorderStroke(1.dp, if (active) JBeautyColors.Plum else JBeautyColors.Border),
                        modifier = Modifier.clickable { selectedCategory = cat },
                    ) {
                        Text(
                            text = cat,
                            color = if (active) Color.White else JBeautyColors.TextSecondary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.5.sp,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp),
                        )
                    }
                }
            }

            // Services Grid
            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = if (isTablet) 195.dp else 155.dp),
                horizontalArrangement = Arrangement.spacedBy(11.dp),
                verticalArrangement = Arrangement.spacedBy(11.dp),
                contentPadding = PaddingValues(bottom = if (isTablet) 12.dp else 90.dp),
                modifier = Modifier.weight(1f),
            ) {
                items(filteredCatalog, key = { it.id }) { item ->
                    val inCartQty = cart.find { it.catalogId == item.id }?.qty ?: 0
                    Surface(
                        onClick = { addCatalogToCart(item) },
                        shape = RoundedCornerShape(16.dp),
                        color = if (inCartQty > 0) JBeautyColors.PeonySoft else Color.White,
                        border = BorderStroke(
                            width = if (inCartQty > 0) 1.6.dp else 1.dp,
                            color = if (inCartQty > 0) JBeautyColors.Plum else JBeautyColors.Border,
                        ),
                    ) {
                        Column(
                            modifier = Modifier
                                .padding(15.dp)
                                .defaultMinSize(minHeight = 104.dp),
                            verticalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = if (item.sessionsCount > 1) "${item.sessionsCount} جلسات" else item.categoryAr,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = JBeautyColors.TextMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                if (inCartQty > 0) {
                                    Box(
                                        modifier = Modifier
                                            .size(24.dp)
                                            .clip(CircleShape)
                                            .background(JBeautyColors.Plum),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text("$inCartQty", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                                    }
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = item.nameAr,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                                color = JBeautyColors.TextPrimary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                lineHeight = 20.sp,
                            )
                            Spacer(Modifier.height(10.dp))
                            Text(
                                text = formatMoney(item.price),
                                fontSize = 15.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = JBeautyColors.Plum,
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
            shape = RoundedCornerShape(20.dp),
            color = Color.White,
            border = BorderStroke(1.dp, JBeautyColors.Border),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // Header
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("الفاتورة الحالية", style = MaterialTheme.typography.titleMedium, color = JBeautyColors.Plum)
                    if (cart.isNotEmpty()) {
                        TextButton(
                            onClick = { cart = emptyList(); onClearLinkedAppointment() },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text("مسح", color = JBeautyColors.Rose, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }

                // Client selection strip
                if (selectedClient != null) {
                    Surface(
                        color = JBeautyColors.PeonySoft,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(selectedClient!!.name, fontWeight = FontWeight.Bold, color = JBeautyColors.Plum, fontSize = 14.sp)
                                if (selectedClient!!.phone.isNotBlank()) {
                                    Text(selectedClient!!.phone, color = JBeautyColors.TextSecondary, fontSize = 12.sp)
                                }
                            }
                            IconButton(onClick = { selectedClient = null }, modifier = Modifier.size(32.dp)) {
                                Icon(Icons.Default.Close, contentDescription = null, tint = JBeautyColors.Plum, modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = quickClientName,
                            onValueChange = { quickClientName = it },
                            placeholder = { Text("اسم العميلة", fontSize = 13.sp) },
                            singleLine = true,
                            shape = RoundedCornerShape(11.dp),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = quickClientPhone,
                            onValueChange = { quickClientPhone = it },
                            placeholder = { Text("الموبايل", fontSize = 13.sp) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            shape = RoundedCornerShape(11.dp),
                            modifier = Modifier.weight(1f),
                        )
                        FilledTonalIconButton(
                            onClick = { showClientPicker = true },
                            colors = IconButtonDefaults.filledTonalIconButtonColors(
                                containerColor = JBeautyColors.PeonySoft,
                                contentColor = JBeautyColors.Plum,
                            ),
                        ) {
                            Icon(Icons.Default.People, contentDescription = "اختيار عميلة")
                        }
                    }
                }

                // Cart items list (scrollable middle section)
                if (cart.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Default.PointOfSale, contentDescription = null, tint = JBeautyColors.BorderStrong, modifier = Modifier.size(40.dp))
                            Text("اضغط على أي جلسة لإضافتها للفاتورة", color = JBeautyColors.TextMuted, fontSize = 14.sp)
                        }
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(cart, key = { it.key }) { line ->
                            Surface(
                                color = JBeautyColors.SurfaceSoft,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(line.nameAr, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(formatMoney(line.unitPrice * line.qty), color = JBeautyColors.Plum, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        SmallQtyButton(Icons.Default.Remove) {
                                            cart = if (line.qty <= 1) cart.filterNot { it.key == line.key }
                                            else cart.map { if (it.key == line.key) it.copy(qty = it.qty - 1) else it }
                                        }
                                        Text("${line.qty}", fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(horizontal = 4.dp))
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

                // Discount + Paid input row
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = discountText,
                        onValueChange = { discountText = it },
                        label = { Text("خصم", fontSize = 12.sp) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(11.dp),
                        modifier = Modifier.weight(1f),
                    )
                    if (!splitMode) {
                        OutlinedTextField(
                            value = customPaidText,
                            onValueChange = { customPaidText = it },
                            label = { Text("المدفوع (فارغ = كامل)", fontSize = 11.5.sp) },
                            placeholder = { Text(formatMoney(total), fontSize = 12.sp) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            shape = RoundedCornerShape(11.dp),
                            modifier = Modifier.weight(1.3f),
                        )
                    }
                }

                // Payment Methods Capsule
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("طريقة الدفع", fontSize = 12.5.sp, fontWeight = FontWeight.Bold, color = JBeautyColors.TextSecondary)
                        Text(
                            text = if (splitMode) "رجوع لدفع واحد" else "دفع مقسم؟",
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = JBeautyColors.Plum,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .clickable {
                                    splitMode = !splitMode
                                    if (splitMode && splitLines.all { it.amountText.isBlank() } && total > 0) {
                                        val half = (total / 2.0).toInt().toString()
                                        splitLines = listOf(SplitPaymentLine("cash", half), SplitPaymentLine("visa", (total - half.toDouble()).toInt().toString()))
                                    }
                                }
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                        )
                    }

                    if (!splitMode) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("cash" to "كاش", "visa" to "فيزا", "instapay" to "إنستا باي", "wallet" to "فودافون").forEach { (key, label) ->
                                val active = paymentMethod == key
                                Surface(
                                    onClick = { paymentMethod = key },
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (active) JBeautyColors.Plum else JBeautyColors.SurfaceSoft,
                                    border = BorderStroke(1.dp, if (active) JBeautyColors.Plum else JBeautyColors.Border),
                                ) {
                                    Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(vertical = 10.dp, horizontal = 2.dp)) {
                                        Text(
                                            text = label,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (active) Color.White else JBeautyColors.TextPrimary,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                        }
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            splitLines.forEachIndexed { idx, line ->
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    clinic.jbeauty.pos.ui.components.PaymentMethodCycleChip(
                                        selected = line.method,
                                        onChange = { m ->
                                            splitLines = splitLines.toMutableList().also { it[idx] = line.copy(method = m) }
                                        },
                                    )
                                    OutlinedTextField(
                                        value = line.amountText,
                                        onValueChange = { v ->
                                            splitLines = splitLines.toMutableList().also { it[idx] = line.copy(amountText = v) }
                                        },
                                        singleLine = true,
                                        placeholder = { Text("المبلغ") },
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                    }
                }

                errorMsg?.let {
                    Text(it, color = JBeautyColors.Rose, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                }

                // Total & Checkout Button
                Surface(
                    color = JBeautyColors.PeonySoft,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("الإجمالي", fontWeight = FontWeight.Bold, color = JBeautyColors.Plum, fontSize = 15.sp)
                        Text(formatMoney(total), fontWeight = FontWeight.ExtraBold, color = JBeautyColors.Plum, fontSize = 20.sp)
                    }
                }

                Button(
                    onClick = { submitCheckout() },
                    enabled = cart.isNotEmpty() && !submitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                ) {
                    if (submitting) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                    } else {
                        Icon(Icons.Default.CheckCircle, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("إصدار الفاتورة", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                    }
                }
            }
        }
    }

    if (isTablet) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            catalogPane(Modifier.weight(1.4f).fillMaxHeight())
            checkoutPane(Modifier.weight(1f).widthIn(min = 340.dp, max = 430.dp).fillMaxHeight())
        }
    } else {
        Box(modifier = Modifier.fillMaxSize()) {
            if (showMobileCart) {
                Column(modifier = Modifier.fillMaxSize().padding(12.dp)) {
                    TextButton(onClick = { showMobileCart = false }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null)
                        Spacer(Modifier.width(6.dp))
                        Text("رجوع للجلسات", fontWeight = FontWeight.Bold)
                    }
                    checkoutPane(Modifier.weight(1f).fillMaxWidth())
                }
            } else {
                catalogPane(Modifier.fillMaxSize().padding(12.dp))
                if (cart.isNotEmpty()) {
                    Button(
                        onClick = { showMobileCart = true },
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .padding(14.dp)
                            .height(56.dp),
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = JBeautyColors.Plum),
                    ) {
                        Text(
                            "عرض الفاتورة (${cart.sumOf { it.qty }}) • ${formatMoney(total)}",
                            fontSize = 15.5.sp,
                            fontWeight = FontWeight.ExtraBold,
                        )
                    }
                }
            }
        }
    }

    // Client Picker Modal
    if (showClientPicker) {
        var q by remember { mutableStateOf("") }
        val filtered = remember(bootstrap.clients, q) {
            bootstrap.clients.filter {
                q.isBlank() || it.name.contains(q, ignoreCase = true) || it.phone.contains(q)
            }
        }
        AlertDialog(
            onDismissRequest = { showClientPicker = false },
            title = { Text("اختيار عميلة مسجلة", fontWeight = FontWeight.Bold) },
            text = {
                Column(modifier = Modifier.heightIn(max = 420.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = q,
                        onValueChange = { q = it },
                        placeholder = { Text("ابحث بالاسم أو رقم الموبايل...") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(filtered, key = { it.id }) { client ->
                            Surface(
                                onClick = {
                                    selectedClient = client
                                    quickClientName = ""
                                    quickClientPhone = ""
                                    showClientPicker = false
                                },
                                shape = RoundedCornerShape(10.dp),
                                color = JBeautyColors.SurfaceSoft,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(client.name, fontWeight = FontWeight.Bold)
                                    Text(client.phone, color = JBeautyColors.TextSecondary)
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

    // Quick Custom Item Modal
    if (showCustomItemDialog) {
        var itemName by remember { mutableStateOf("") }
        var itemPrice by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showCustomItemDialog = false },
            title = { Text("إضافة بند حر للفاتورة", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = itemName,
                        onValueChange = { itemName = it },
                        label = { Text("اسم الجلسة أو المنتج") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = itemPrice,
                        onValueChange = { itemPrice = it },
                        label = { Text("السعر (ج.م)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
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
        shape = RoundedCornerShape(8.dp),
        color = Color.White,
        border = BorderStroke(1.dp, JBeautyColors.Border),
        modifier = Modifier.size(30.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp), tint = JBeautyColors.Plum)
        }
    }
}
