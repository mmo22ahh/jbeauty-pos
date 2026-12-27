package clinic.jbeauty.pos.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class ApiClient(private val context: Context) {

    companion object {
        const val DEFAULT_BASE_URL = "https://jbeauty-pos.vercel.app"
        private const val PREFS = "jbeauty_native_prefs"
        private const val KEY_BASE_URL = "base_url"
    }

    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val cacheDir = File(context.filesDir, "api_cache").apply { mkdirs() }
    private val queueFile = File(context.filesDir, "offline_queue.json")

    @Volatile
    var isOnline: Boolean = true
        private set

    fun getBaseUrl(): String {
        val raw = prefs.getString(KEY_BASE_URL, DEFAULT_BASE_URL)?.trim().orEmpty()
        return (if (raw.isBlank()) DEFAULT_BASE_URL else raw).trimEnd('/')
    }

    fun setBaseUrl(url: String) {
        val clean = url.trim().trimEnd('/').ifBlank { DEFAULT_BASE_URL }
        prefs.edit().putString(KEY_BASE_URL, clean).apply()
    }

    fun getPendingQueueCount(): Int = synchronized(queueFile) {
        readQueueArray().length()
    }

    private fun readQueueArray(): JSONArray {
        return try {
            if (!queueFile.exists()) JSONArray() else JSONArray(queueFile.readText())
        } catch (_: Exception) {
            JSONArray()
        }
    }

    private fun saveQueueArray(arr: JSONArray) {
        queueFile.writeText(arr.toString())
    }

    private fun enqueueMutation(method: String, path: String, body: JSONObject?) {
        synchronized(queueFile) {
            val arr = readQueueArray()
            val item = JSONObject().apply {
                put("method", method)
                put("path", path)
                if (body != null) put("body", body)
                put("queuedAt", System.currentTimeMillis())
            }
            arr.put(item)
            saveQueueArray(arr)
        }
    }

    suspend fun flushOfflineQueue(): Int = withContext(Dispatchers.IO) {
        val items = synchronized(queueFile) { readQueueArray() }
        if (items.length() == 0) return@withContext 0

        var synced = 0
        val remaining = JSONArray()
        var stop = false
        for (i in 0 until items.length()) {
            val item = items.getJSONObject(i)
            if (stop) {
                remaining.put(item)
                continue
            }
            val method = item.optString("method", "POST")
            val path = item.optString("path", "")
            val body = item.optJSONObject("body")
            try {
                executeRawHttp(method, path, body?.toString())
                synced++
                isOnline = true
            } catch (e: NetworkUnavailableException) {
                isOnline = false
                stop = true
                remaining.put(item)
            } catch (_: Exception) {
                // Drop invalid/stale item so it doesn't block the queue forever
            }
        }
        synchronized(queueFile) { saveQueueArray(remaining) }
        synced
    }

    private fun cacheFileFor(path: String): File {
        val md = MessageDigest.getInstance("SHA-1").digest(path.toByteArray())
        val hex = md.joinToString("") { "%02x".format(it) }
        return File(cacheDir, "$hex.json")
    }

    private fun writeCache(path: String, text: String) {
        try {
            cacheFileFor(path).writeText(text)
        } catch (_: Exception) {
        }
    }

    private fun readCache(path: String): String? {
        return try {
            val f = cacheFileFor(path)
            if (f.exists()) f.readText() else null
        } catch (_: Exception) {
            null
        }
    }

    private class NetworkUnavailableException(msg: String) : Exception(msg)

    private fun executeRawHttp(method: String, path: String, jsonBody: String? = null): String {
        val url = URL("${getBaseUrl()}/api$path")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 9000
            readTimeout = 14000
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Cache-Control", "no-cache")
            if (jsonBody != null) {
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                doOutput = true
            }
        }
        return try {
            if (jsonBody != null) {
                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(jsonBody) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.let { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use(BufferedReader::readText) }.orEmpty()
            if (code !in 200..299) {
                val errMsg = try {
                    JSONObject(text).optString("error").ifBlank { "HTTP $code" }
                } catch (_: Exception) {
                    "HTTP $code"
                }
                throw Exception(errMsg)
            }
            text
        } catch (e: java.io.IOException) {
            throw NetworkUnavailableException(e.message ?: "لا يوجد اتصال بالإنترنت")
        } finally {
            conn.disconnect()
        }
    }

    private suspend fun getJsonText(path: String): String = withContext(Dispatchers.IO) {
        try {
            val text = executeRawHttp("GET", path)
            isOnline = true
            writeCache(path, text)
            text
        } catch (e: NetworkUnavailableException) {
            isOnline = false
            readCache(path) ?: throw Exception("لا يوجد اتصال بالإنترنت حالياً")
        }
    }

    private suspend fun sendJson(
        method: String,
        path: String,
        body: JSONObject? = null,
        allowOfflineQueue: Boolean = true,
    ): String = withContext(Dispatchers.IO) {
        try {
            val res = executeRawHttp(method, path, body?.toString())
            isOnline = true
            res
        } catch (e: NetworkUnavailableException) {
            isOnline = false
            if (allowOfflineQueue) {
                enqueueMutation(method, path, body)
                return@withContext "{\"offlineQueued\":true}"
            }
            throw Exception("لا يوجد اتصال بالإنترنت حالياً")
        }
    }

    // ==================== BOOTSTRAP ====================
    suspend fun getBootstrap(): BootstrapData {
        val obj = JSONObject(getJsonText("/bootstrap"))
        val settingsObj = obj.optJSONObject("settings")
        val settings = if (settingsObj != null) parseSettings(settingsObj) else ClinicSettings()
        val staff = parseList(obj.optJSONArray("staff"), ::parseStaff)
        val catalog = parseList(obj.optJSONArray("catalog"), ::parseCatalogItem)
        val clients = parseList(obj.optJSONArray("clients"), ::parseClient)
        val shift = obj.optJSONObject("shift")?.let(::parseShift)
        val pendingBookings = obj.optInt("pendingBookingsCount", 0)
        return BootstrapData(
            settings = settings,
            staff = staff,
            catalog = catalog,
            clients = clients,
            activeShift = shift,
            pendingBookings = pendingBookings,
        )
    }

    // ==================== INVOICES ====================
    suspend fun getInvoices(q: String = "", status: String = "all"): List<Invoice> {
        val encQ = URLEncoder.encode(q, "UTF-8")
        val encS = URLEncoder.encode(status, "UTF-8")
        val arr = JSONArray(getJsonText("/invoices?q=$encQ&status=$encS"))
        return parseList(arr, ::parseInvoice)
    }

    suspend fun getInvoice(id: Int): Invoice {
        val obj = JSONObject(getJsonText("/invoices/$id"))
        return parseInvoice(obj)
    }

    suspend fun createInvoice(
        clientId: Int?,
        clientName: String,
        clientPhone: String,
        discount: Double,
        promoName: String = "",
        promoPercent: Double = 0.0,
        notes: String,
        appointmentId: Int?,
        items: List<CartLine>,
        payments: List<Pair<String, Double>>,
    ): Invoice {
        val body = JSONObject().apply {
            if (clientId != null) put("client_id", clientId) else put("client_id", JSONObject.NULL)
            put("client_name", clientName)
            put("client_phone", clientPhone)
            put("discount", discount)
            put("promo_name", if (discount > 0) promoName else "")
            put("promo_percent", if (discount > 0) promoPercent else 0.0)
            put("notes", notes)
            if (appointmentId != null) put("appointment_id", appointmentId) else put("appointment_id", JSONObject.NULL)
            put("items", JSONArray().apply {
                items.forEach { l ->
                    put(JSONObject().apply {
                        if (l.catalogId != null) put("catalog_id", l.catalogId) else put("catalog_id", JSONObject.NULL)
                        put("item_type", l.itemType)
                        put("name_ar", l.nameAr)
                        put("name_en", l.nameEn)
                        put("qty", l.qty)
                        put("unit_price", l.unitPrice)
                        if (l.staffId != null) put("staff_id", l.staffId) else put("staff_id", JSONObject.NULL)
                    })
                }
            })
            put("payments", JSONArray().apply {
                payments.filter { it.second > 0 }.forEach { (m, amt) ->
                    put(JSONObject().apply {
                        put("method", m)
                        put("amount", amt)
                    })
                }
            })
        }

        val text = sendJson("POST", "/invoices", body, allowOfflineQueue = true)
        val obj = JSONObject(text)
        if (obj.optBoolean("offlineQueued", false)) {
            val subtotal = items.sumOf { it.unitPrice * it.qty }
            val total = (subtotal - discount).coerceAtLeast(0.0)
            val paid = payments.sumOf { it.second }
            val nowStr = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())
            return Invoice(
                id = -(System.currentTimeMillis() % 100000).toInt(),
                invoiceNo = "OFFLINE-${System.currentTimeMillis() % 10000}",
                clientId = clientId,
                clientName = clientName.ifBlank { "عميل سريع" },
                clientPhone = clientPhone,
                subtotal = subtotal,
                discount = discount,
                promoName = if (discount > 0) promoName else "",
                promoPercent = if (discount > 0) promoPercent else 0.0,
                total = total,
                paidAmount = paid,
                remainingAmount = (total - paid).coerceAtLeast(0.0),
                paymentMethod = if (payments.size > 1) "mixed" else (payments.firstOrNull()?.first ?: "cash"),
                status = if (paid >= total) "paid" else if (paid > 0) "partial" else "unpaid",
                notes = notes,
                createdAt = nowStr,
                items = items.map {
                    InvoiceItem(
                        catalogId = it.catalogId,
                        itemType = it.itemType,
                        nameAr = it.nameAr,
                        nameEn = it.nameEn,
                        qty = it.qty,
                        unitPrice = it.unitPrice,
                        lineTotal = it.unitPrice * it.qty,
                    )
                },
                payments = payments.map { InvoicePayment(amount = it.second, method = it.first, createdAt = nowStr) },
                isOfflinePending = true,
            )
        }
        return parseInvoice(obj)
    }

    suspend fun updateInvoice(
        id: Int,
        items: List<InvoiceItem>,
        discount: Double,
        notes: String,
        payments: List<Pair<String, Double>>,
    ): Invoice {
        val body = JSONObject().apply {
            put("discount", discount)
            put("notes", notes)
            put("items", JSONArray().apply {
                items.forEach { it ->
                    put(JSONObject().apply {
                        if (it.catalogId != null) put("catalog_id", it.catalogId) else put("catalog_id", JSONObject.NULL)
                        put("item_type", it.itemType)
                        put("name_ar", it.nameAr)
                        put("name_en", it.nameEn)
                        put("qty", it.qty)
                        put("unit_price", it.unitPrice)
                        if (it.staffId != null) put("staff_id", it.staffId) else put("staff_id", JSONObject.NULL)
                    })
                }
            })
            put("payments", JSONArray().apply {
                payments.filter { it.second > 0 }.forEach { (m, amt) ->
                    put(JSONObject().apply {
                        put("method", m)
                        put("amount", amt)
                    })
                }
            })
        }
        val obj = JSONObject(sendJson("PUT", "/invoices/$id", body, allowOfflineQueue = false))
        return parseInvoice(obj)
    }

    suspend fun addInvoicePayment(id: Int, amount: Double, method: String, note: String = ""): Invoice {
        val body = JSONObject().apply {
            put("amount", amount)
            put("method", method)
            put("note", note)
        }
        val obj = JSONObject(sendJson("POST", "/invoices/$id/payments", body, allowOfflineQueue = false))
        return parseInvoice(obj)
    }

    suspend fun refundInvoice(id: Int, reason: String, refundMethod: String = "original"): Invoice {
        val body = JSONObject().apply {
            put("reason", reason)
            put("refund_method", refundMethod)
        }
        val obj = JSONObject(sendJson("POST", "/invoices/$id/refund", body, allowOfflineQueue = false))
        return parseInvoice(obj)
    }

    suspend fun deleteInvoice(id: Int) {
        sendJson("DELETE", "/invoices/$id", null, allowOfflineQueue = false)
    }

    // ==================== APPOINTMENTS ====================
    suspend fun getAppointments(status: String = "all"): List<Appointment> {
        val enc = URLEncoder.encode(status, "UTF-8")
        return parseList(JSONArray(getJsonText("/appointments?status=$enc")), ::parseAppointment)
    }

    suspend fun createAppointment(
        clientName: String,
        clientPhone: String,
        catalogId: Int?,
        serviceNameAr: String,
        price: Double,
        staffId: Int?,
        date: String,
        time: String,
        notes: String,
    ) {
        val body = JSONObject().apply {
            put("client_name", clientName)
            put("client_phone", clientPhone)
            if (catalogId != null) put("catalog_id", catalogId)
            put("service_name_ar", serviceNameAr)
            put("service_name_en", serviceNameAr)
            put("price", price)
            if (staffId != null) put("staff_id", staffId)
            put("appointment_date", date)
            put("appointment_time", time)
            put("notes", notes)
        }
        sendJson("POST", "/appointments", body)
    }

    suspend fun updateAppointmentStatus(id: Int, status: String) {
        val body = JSONObject().apply { put("status", status) }
        sendJson("PATCH", "/appointments/$id/status", body)
    }

    suspend fun deleteAppointment(id: Int) {
        sendJson("DELETE", "/appointments/$id", null, allowOfflineQueue = false)
    }

    // ==================== CLIENTS ====================
    suspend fun getClients(q: String = ""): List<Client> {
        val path = if (q.isBlank()) "/clients" else "/clients?q=${URLEncoder.encode(q, "UTF-8")}"
        return parseList(JSONArray(getJsonText(path)), ::parseClient)
    }

    suspend fun createClient(name: String, phone: String, skinType: String = "", allergies: String = "", notes: String = ""): Client {
        val body = JSONObject().apply {
            put("name", name)
            put("phone", phone)
            put("skin_type", skinType)
            put("allergies", allergies)
            put("notes", notes)
        }
        val text = sendJson("POST", "/clients", body)
        val obj = JSONObject(text)
        if (obj.optBoolean("offlineQueued", false)) {
            return Client(id = -(System.currentTimeMillis() % 100000).toInt(), name = name, phone = phone, skinType = skinType, allergies = allergies, notes = notes)
        }
        return parseClient(obj)
    }

    suspend fun updateClient(id: Int, name: String, phone: String, skinType: String, allergies: String, notes: String) {
        val body = JSONObject().apply {
            put("name", name)
            put("phone", phone)
            put("skin_type", skinType)
            put("allergies", allergies)
            put("notes", notes)
        }
        sendJson("PUT", "/clients/$id", body)
    }

    suspend fun deleteClient(id: Int) {
        sendJson("DELETE", "/clients/$id", null, allowOfflineQueue = false)
    }

    suspend fun getClientDetails(id: Int): ClientDetails {
        val obj = JSONObject(getJsonText("/clients/$id/details"))
        val client = parseClient(obj.getJSONObject("client"))
        val invoices = parseList(obj.optJSONArray("invoices"), ::parseInvoice)
        val packages = parseList(obj.optJSONArray("packages"), ::parsePackage)
        val clinical = parseList(obj.optJSONArray("clinicalRecords"), ::parseClinicalRecord)
        return ClientDetails(client, invoices, packages, clinical)
    }

    suspend fun createClinicalRecord(clientId: Int, procedureName: String, treatedArea: String, notes: String, followupDate: String) {
        val body = JSONObject().apply {
            put("procedure_name", procedureName)
            put("treated_area", treatedArea)
            put("notes", notes)
            put("followup_date", followupDate)
        }
        sendJson("POST", "/clients/$clientId/clinical", body)
    }

    suspend fun getPackages(): List<ClientPackage> {
        return parseList(JSONArray(getJsonText("/packages")), ::parsePackage)
    }

    suspend fun redeemPackageSession(packageId: Int, staffId: Int?, notes: String = "") {
        val body = JSONObject().apply {
            if (staffId != null) put("staff_id", staffId)
            put("notes", notes)
        }
        sendJson("POST", "/packages/$packageId/redeem", body, allowOfflineQueue = false)
    }

    suspend fun undoPackageSession(packageId: Int) {
        sendJson("POST", "/packages/$packageId/undo-session", JSONObject(), allowOfflineQueue = false)
    }

    suspend fun getFollowups(): List<FollowupRecord> {
        return parseList(JSONArray(getJsonText("/followups"))) { o ->
            FollowupRecord(
                id = o.optInt("id"),
                clientId = o.optInt("client_id"),
                clientName = o.optString("client_name"),
                clientPhone = o.optString("client_phone"),
                procedureName = o.optString("procedure_name"),
                treatedArea = o.optString("treated_area"),
                followupDate = o.optString("followup_date"),
                followupDone = o.optInt("followup_done", 0) == 1,
            )
        }
    }

    suspend fun toggleFollowupDone(clinicalId: Int, done: Boolean) {
        val body = JSONObject().apply { put("done", done) }
        sendJson("PATCH", "/clinical/$clinicalId/followup-done", body, allowOfflineQueue = false)
    }

    suspend fun getRebookingDue(): List<RebookingDueClient> {
        return parseList(JSONArray(getJsonText("/rebooking-due"))) { o ->
            RebookingDueClient(
                clientId = o.optInt("client_id"),
                clientName = o.optString("client_name"),
                clientPhone = o.optString("client_phone"),
                lastVisit = o.optString("last_visit"),
                daysSince = o.optInt("days_since", 0),
                visitsCount = o.optInt("visits_count", 1),
                totalSpent = o.optDouble("total_spent", 0.0),
                lastServiceAr = o.optString("last_service_ar"),
            )
        }
    }

    fun getHeldInvoices(): List<HeldInvoice> {
        val raw = prefs.getString("held_invoices_json", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            val list = mutableListOf<HeldInvoice>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val cartArr = o.optJSONArray("cart") ?: JSONArray()
                val cart = mutableListOf<CartLine>()
                for (j in 0 until cartArr.length()) {
                    val c = cartArr.getJSONObject(j)
                    cart.add(
                        CartLine(
                            key = c.optString("key"),
                            catalogId = if (c.isNull("catalogId")) null else c.optInt("catalogId"),
                            itemType = c.optString("itemType", "service"),
                            nameAr = c.optString("nameAr"),
                            nameEn = c.optString("nameEn"),
                            unitPrice = c.optDouble("unitPrice", 0.0),
                            qty = c.optInt("qty", 1),
                            staffId = if (c.isNull("staffId")) null else c.optInt("staffId"),
                        )
                    )
                }
                list.add(
                    HeldInvoice(
                        id = o.optString("id"),
                        label = o.optString("label"),
                        createdAt = o.optString("createdAt"),
                        clientId = if (o.isNull("clientId")) null else o.optInt("clientId"),
                        quickClientName = o.optString("quickClientName"),
                        quickClientPhone = o.optString("quickClientPhone"),
                        cart = cart,
                        discountText = o.optString("discountText"),
                        discountPercent = if (o.isNull("discountPercent")) null else o.optInt("discountPercent"),
                        notes = o.optString("notes"),
                    )
                )
            }
            list
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun saveHeldInvoices(list: List<HeldInvoice>) {
        val arr = JSONArray()
        for (h in list) {
            val cartArr = JSONArray()
            for (c in h.cart) {
                cartArr.put(
                    JSONObject().apply {
                        put("key", c.key)
                        if (c.catalogId != null) put("catalogId", c.catalogId) else put("catalogId", JSONObject.NULL)
                        put("itemType", c.itemType)
                        put("nameAr", c.nameAr)
                        put("nameEn", c.nameEn)
                        put("unitPrice", c.unitPrice)
                        put("qty", c.qty)
                        if (c.staffId != null) put("staffId", c.staffId) else put("staffId", JSONObject.NULL)
                    }
                )
            }
            arr.put(
                JSONObject().apply {
                    put("id", h.id)
                    put("label", h.label)
                    put("createdAt", h.createdAt)
                    if (h.clientId != null) put("clientId", h.clientId) else put("clientId", JSONObject.NULL)
                    put("quickClientName", h.quickClientName)
                    put("quickClientPhone", h.quickClientPhone)
                    put("cart", cartArr)
                    put("discountText", h.discountText)
                    if (h.discountPercent != null) put("discountPercent", h.discountPercent) else put("discountPercent", JSONObject.NULL)
                    put("notes", h.notes)
                }
            )
        }
        prefs.edit().putString("held_invoices_json", arr.toString()).apply()
    }

    // ==================== SHIFTS, TREASURY, REPORTS & LEDGER ====================
    suspend fun getShifts(): ShiftsResponse {
        val obj = JSONObject(getJsonText("/shifts"))
        val shifts = parseList(obj.optJSONArray("shifts"), ::parseShift)
        val sumObj = obj.optJSONObject("activeSummary")
        val activeSummary = if (sumObj != null) {
            ActiveShiftSummary(
                shift = parseShift(sumObj.getJSONObject("shift")),
                cashIn = sumObj.optDouble("cashIn", 0.0),
                visaIn = sumObj.optDouble("visaIn", 0.0),
                instapayIn = sumObj.optDouble("instapayIn", 0.0),
                walletIn = sumObj.optDouble("walletIn", 0.0),
                totalCollected = sumObj.optDouble("totalCollected", 0.0),
                expensesTotal = sumObj.optDouble("totalExpenses", 0.0),
                cashExpensesTotal = sumObj.optDouble("cashExpenses", 0.0),
                treasuryIn = sumObj.optDouble("totalDeposits", 0.0),
                treasuryOut = sumObj.optDouble("totalWithdrawals", 0.0),
                cashTreasuryIn = sumObj.optDouble("cashDeposits", 0.0),
                cashTreasuryOut = sumObj.optDouble("cashWithdrawals", 0.0),
                expectedCash = sumObj.optDouble("expectedCash", 0.0),
                expenses = parseList(sumObj.optJSONArray("expenses"), ::parseExpense),
                movements = parseList(sumObj.optJSONArray("movements"), ::parseMovement),
            )
        } else null
        return ShiftsResponse(activeSummary, shifts)
    }

    suspend fun openShift(openedBy: String, openingCash: Double) {
        val body = JSONObject().apply {
            put("opened_by", openedBy)
            put("opening_cash", openingCash)
        }
        sendJson("POST", "/shifts/open", body, allowOfflineQueue = false)
    }

    suspend fun closeShift(id: Int, closingCash: Double, notes: String) {
        val body = JSONObject().apply {
            put("closing_cash", closingCash)
            put("notes", notes)
        }
        sendJson("POST", "/shifts/$id/close", body, allowOfflineQueue = false)
    }

    suspend fun createExpense(
        description: String,
        amount: Double,
        method: String,
        categoryAr: String = "مصروفات تشغيلية",
        isInventoryPurchase: Int = 0,
    ) {
        val body = JSONObject().apply {
            put("category_ar", categoryAr)
            put("category_en", categoryAr)
            put("is_inventory_purchase", isInventoryPurchase)
            put("description", description)
            put("amount", amount)
            put("payment_method", method)
        }
        sendJson("POST", "/expenses", body)
    }

    suspend fun deleteExpense(id: Int) {
        sendJson("DELETE", "/expenses/$id", null, allowOfflineQueue = false)
    }

    suspend fun createTreasuryMovement(type: String, reason: String, amount: Double, method: String) {
        val body = JSONObject().apply {
            put("type", type)
            put("reason", reason)
            put("amount", amount)
            put("payment_method", method)
        }
        sendJson("POST", "/treasury", body)
    }

    suspend fun deleteTreasuryMovement(id: Int) {
        sendJson("DELETE", "/treasury/$id", null, allowOfflineQueue = false)
    }

    suspend fun getDailyReport(from: String, to: String): DailyReport {
        val obj = JSONObject(getJsonText("/reports/daily?from=$from&to=$to"))
        val s = obj.optJSONObject("summary") ?: JSONObject()
        val pbm = obj.optJSONArray("paymentsByMethod") ?: JSONArray()
        var cashC = 0.0
        var visaC = 0.0
        var instaC = 0.0
        var walletC = 0.0
        for (i in 0 until pbm.length()) {
            val row = pbm.getJSONObject(i)
            when (row.optString("method")) {
                "cash" -> cashC = row.optDouble("total", 0.0)
                "visa" -> visaC = row.optDouble("total", 0.0)
                "instapay" -> instaC = row.optDouble("total", 0.0)
                "wallet" -> walletC = row.optDouble("total", 0.0)
            }
        }
        return DailyReport(
            from = obj.optString("fromDate", from),
            to = obj.optString("toDate", to),
            invoiceCount = s.optInt("invoicesCount", 0),
            totalBilled = s.optDouble("totalBilled", 0.0),
            totalCollected = s.optDouble("totalCollected", 0.0),
            cashCollected = cashC,
            visaCollected = visaC,
            instapayCollected = instaC,
            walletCollected = walletC,
            totalExpenses = s.optDouble("totalExpenses", 0.0),
            netIncome = s.optDouble("netTotal", 0.0),
            invoices = parseList(obj.optJSONArray("invoices"), ::parseInvoice),
            expenses = parseList(obj.optJSONArray("expenses"), ::parseExpense),
        )
    }

    suspend fun getLedger(from: String, to: String): LedgerResponse {
        val obj = JSONObject(getJsonText("/ledger?from=$from&to=$to"))
        val totals = obj.optJSONObject("totals") ?: JSONObject()
        val channels = obj.optJSONArray("channels") ?: JSONArray()
        val byIn = mutableMapOf<String, Double>()
        val byOut = mutableMapOf<String, Double>()
        for (i in 0 until channels.length()) {
            val ch = channels.getJSONObject(i)
            val key = ch.optString("method")
            byIn[key] = ch.optDouble("in", 0.0)
            byOut[key] = ch.optDouble("out", 0.0)
        }
        val entriesArr = obj.optJSONArray("entries") ?: JSONArray()
        val entries = mutableListOf<LedgerEntry>()
        for (i in 0 until entriesArr.length()) {
            val e = entriesArr.getJSONObject(i)
            entries.add(
                LedgerEntry(
                    id = e.optString("id"),
                    sourceType = e.optString("kind"),
                    direction = e.optString("direction"),
                    method = e.optString("method", "cash"),
                    amount = e.optDouble("amount", 0.0),
                    title = e.optString("title_ar").ifBlank { e.optString("title_en") },
                    subtitle = e.optString("note"),
                    invoiceId = if (e.isNull("invoice_id")) null else e.optInt("invoice_id"),
                    createdAt = e.optString("created_at"),
                )
            )
        }
        return LedgerResponse(
            from = obj.optString("fromDate", from),
            to = obj.optString("toDate", to),
            totalIn = totals.optDouble("totalIn", 0.0),
            totalOut = totals.optDouble("totalOut", 0.0),
            netFlow = totals.optDouble("netFlow", 0.0),
            byMethodIn = byIn,
            byMethodOut = byOut,
            entries = entries,
        )
    }

    suspend fun getAccountingSummary(from: String, to: String, allTime: Boolean = false): AccountingSummary {
        val q = "/accounting/summary?from=$from&to=$to${if (allTime) "&all=1" else ""}"
        val obj = JSONObject(getJsonText(q))
        val ov = obj.optJSONObject("overview") ?: JSONObject()
        val svcs = parseList(obj.optJSONArray("serviceBreakdown")) { s ->
            ServiceProfitRow(
                nameAr = s.optString("name_ar"),
                qty = s.optInt("qty", 0),
                salesTotal = s.optDouble("sales_total", 0.0),
                costTotal = s.optDouble("cost_total", 0.0),
                commissionTotal = s.optDouble("commission_total", 0.0),
                netProfit = s.optDouble("net_profit", 0.0),
                marginPct = s.optDouble("margin_pct", 0.0),
            )
        }
        val staff = parseList(obj.optJSONArray("staffCommissions")) { st ->
            StaffCommissionSummary(
                nameAr = st.optString("name_ar"),
                sessionsCount = st.optInt("sessions_count", 0),
                salesTotal = st.optDouble("sales_total", 0.0),
                commissionTotal = st.optDouble("commission_total", 0.0),
            )
        }
        val expCats = parseList(obj.optJSONArray("expensesByCategory")) { ex ->
            ExpenseCategorySummary(
                categoryAr = ex.optString("category_ar"),
                isInventoryPurchase = ex.optBoolean("is_inventory_purchase", false),
                total = ex.optDouble("total", 0.0),
                count = ex.optInt("count", 0),
            )
        }
        return AccountingSummary(
            grossSales = ov.optDouble("grossSales", 0.0),
            totalDiscounts = ov.optDouble("totalDiscounts", 0.0),
            netSales = ov.optDouble("netSales", 0.0),
            totalCollected = ov.optDouble("totalCollected", 0.0),
            allTimeReceivables = ov.optDouble("allTimeReceivables", 0.0),
            materialCostCogs = ov.optDouble("materialCostCogs", 0.0),
            grossProfit = ov.optDouble("grossProfit", 0.0),
            grossMarginPct = ov.optDouble("grossMarginPct", 0.0),
            totalCommissions = ov.optDouble("totalCommissions", 0.0),
            operatingExpenses = ov.optDouble("operatingExpenses", 0.0),
            inventoryPurchases = ov.optDouble("inventoryPurchases", 0.0),
            netProfit = ov.optDouble("netProfit", 0.0),
            netMarginPct = ov.optDouble("netMarginPct", 0.0),
            netCashFlow = ov.optDouble("netCashFlow", 0.0),
            inventoryValuation = ov.optDouble("inventoryValuation", 0.0),
            invoicesCount = ov.optInt("invoicesCount", 0),
            services = svcs,
            staffCommissions = staff,
            expensesByCategory = expCats,
        )
    }

    suspend fun getInventoryOptions(): List<InventoryOption> {
        val arr = JSONArray(getJsonText("/inventory"))
        return parseList(arr) { o ->
            InventoryOption(
                id = o.optInt("id"),
                nameAr = o.optString("name_ar"),
                unitAr = o.optString("unit_ar", "قطعة"),
                costPrice = o.optDouble("cost_price", 0.0),
                stockQty = o.optDouble("stock_qty", 0.0),
            )
        }
    }

    // ==================== CATALOG & SETTINGS ====================
    suspend fun createCatalogItem(
        type: String,
        categoryAr: String,
        nameAr: String,
        price: Double,
        durationMin: Int,
        sessionsCount: Int,
        fixedMaterialCost: Double = 0.0,
        materials: List<Pair<Int, Double>> = emptyList(),
    ) {
        val matArr = JSONArray().apply {
            materials.forEach { (invId, qty) ->
                if (invId > 0 && qty > 0) {
                    put(JSONObject().apply {
                        put("inventory_item_id", invId)
                        put("qty", qty)
                    })
                }
            }
        }
        val body = JSONObject().apply {
            put("type", type)
            put("category_ar", categoryAr)
            put("category_en", categoryAr)
            put("name_ar", nameAr)
            put("name_en", nameAr)
            put("price", price)
            put("duration_min", durationMin)
            put("sessions_count", sessionsCount)
            put("fixed_material_cost", fixedMaterialCost)
            put("materials", matArr)
        }
        sendJson("POST", "/catalog", body)
    }

    suspend fun updateCatalogItem(
        id: Int,
        type: String,
        categoryAr: String,
        nameAr: String,
        price: Double,
        durationMin: Int,
        sessionsCount: Int,
        fixedMaterialCost: Double = 0.0,
        materials: List<Pair<Int, Double>> = emptyList(),
    ) {
        val matArr = JSONArray().apply {
            materials.forEach { (invId, qty) ->
                if (invId > 0 && qty > 0) {
                    put(JSONObject().apply {
                        put("inventory_item_id", invId)
                        put("qty", qty)
                    })
                }
            }
        }
        val body = JSONObject().apply {
            put("type", type)
            put("category_ar", categoryAr)
            put("category_en", categoryAr)
            put("name_ar", nameAr)
            put("name_en", nameAr)
            put("price", price)
            put("duration_min", durationMin)
            put("sessions_count", sessionsCount)
            put("fixed_material_cost", fixedMaterialCost)
            put("materials", matArr)
        }
        sendJson("PUT", "/catalog/$id", body)
    }

    suspend fun deleteCatalogItem(id: Int) {
        sendJson("DELETE", "/catalog/$id", null, allowOfflineQueue = false)
    }

    suspend fun updateSettings(s: ClinicSettings) {
        val body = JSONObject().apply {
            put("clinic_name", s.clinicName)
            put("tagline_ar", s.taglineAr)
            put("tagline_en", s.taglineEn)
            put("phone", s.phone)
            put("address_ar", s.addressAr)
            put("address_en", s.addressEn)
            put("receipt_footer_ar", s.receiptFooterAr)
            put("receipt_footer_en", s.receiptFooterEn)
            put("tax_rate", s.taxRate)
            put("open_hour", s.openHour)
            put("close_hour", s.closeHour)
            put("closed_days", s.closedDays)
            put("booking_enabled", if (s.bookingEnabled) 1 else 0)
            put("booking_show_prices", if (s.bookingShowPrices) 1 else 0)
            put("booking_notice_ar", s.bookingNoticeAr)
            put("booking_notice_en", s.bookingNoticeEn)
            put("booking_confirm_msg_ar", s.bookingConfirmMsgAr)
            put("booking_confirm_msg_en", s.bookingConfirmMsgEn)
            put("promo_enabled", if (s.promoEnabled) 1 else 0)
            put("promo_name_ar", s.promoNameAr)
            put("promo_name_en", s.promoNameEn)
            put("promo_percent", s.promoPercent)
            put("promo_end_date", s.promoEndDate)
            put("promo_footer_ar", s.promoFooterAr)
            put("promo_show_in_booking", if (s.promoShowInBooking) 1 else 0)
            put("admin_pin", s.adminPin)
            put("cashier_pin", s.cashierPin)
        }
        sendJson("PUT", "/settings", body)
    }

    suspend fun checkAndroidUpdate(): AndroidUpdateInfo? = withContext(Dispatchers.IO) {
        try {
            val text = executeRawHttp("GET", "/android-update")
            val o = JSONObject(text)
            val code = o.optInt("versionCode", 0)
            val apkUrl = o.optString("apkUrl", "")
            if (code <= 0 || apkUrl.isBlank()) return@withContext null
            AndroidUpdateInfo(
                versionCode = code,
                versionName = o.optString("versionName", ""),
                apkUrl = apkUrl,
                notesAr = o.optString("notesAr", "تحديث جديد للبرنامج"),
            )
        } catch (_: Exception) {
            null
        }
    }

    // ==================== PARSERS ====================
    private fun <T> parseList(arr: JSONArray?, mapper: (JSONObject) -> T): List<T> {
        if (arr == null) return emptyList()
        val out = ArrayList<T>(arr.length())
        for (i in 0 until arr.length()) {
            arr.optJSONObject(i)?.let { out.add(mapper(it)) }
        }
        return out
    }

    private fun parseSettings(o: JSONObject) = ClinicSettings(
        clinicName = o.optString("clinic_name", "jBeauty"),
        taglineAr = o.optString("tagline_ar", "عيادة التجميل اللاجراحي"),
        taglineEn = o.optString("tagline_en", "Non-Surgical Aesthetics Clinic"),
        phone = o.optString("phone", "01000000000"),
        addressAr = o.optString("address_ar", ""),
        addressEn = o.optString("address_en", ""),
        receiptFooterAr = o.optString("receipt_footer_ar", ""),
        receiptFooterEn = o.optString("receipt_footer_en", ""),
        taxRate = o.optDouble("tax_rate", 0.0),
        openHour = o.optInt("open_hour", 12),
        closeHour = o.optInt("close_hour", 21),
        closedDays = o.optString("closed_days", "5"),
        bookingEnabled = o.optInt("booking_enabled", 1) == 1,
        bookingShowPrices = o.optInt("booking_show_prices", 1) == 1,
        bookingNoticeAr = o.optString("booking_notice_ar", ""),
        bookingNoticeEn = o.optString("booking_notice_en", ""),
        bookingConfirmMsgAr = o.optString("booking_confirm_msg_ar", ""),
        bookingConfirmMsgEn = o.optString("booking_confirm_msg_en", ""),
        promoEnabled = o.optInt("promo_enabled", 0) == 1,
        promoNameAr = o.optString("promo_name_ar", "عرض أسبوع الافتتاح"),
        promoNameEn = o.optString("promo_name_en", "Opening Week Offer"),
        promoPercent = o.optDouble("promo_percent", 0.0),
        promoEndDate = o.optString("promo_end_date", ""),
        promoFooterAr = o.optString("promo_footer_ar", "تم تطبيق خصم بمناسبة أسبوع الافتتاح — أهلاً بكِ في jBeauty"),
        promoShowInBooking = o.optInt("promo_show_in_booking", 0) == 1,
        adminPin = o.optString("admin_pin", "1234"),
        cashierPin = o.optString("cashier_pin", "0000"),
    )

    private fun parseStaff(o: JSONObject) = StaffMember(
        id = o.optInt("id"),
        nameAr = o.optString("name_ar"),
        nameEn = o.optString("name_en"),
        roleAr = o.optString("role_ar"),
        commissionRate = o.optDouble("commission_rate", 0.0),
        phone = o.optString("phone"),
        active = o.optInt("active", 1) == 1,
    )

    private fun parseCatalogItem(o: JSONObject): CatalogItem {
        val price = o.optDouble("price", 0.0)
        val matCost = o.optDouble("material_cost", 0.0)
        val estProfit = if (o.has("estimated_profit")) o.optDouble("estimated_profit", price - matCost) else (price - matCost)
        val margin = if (o.has("margin_pct")) o.optDouble("margin_pct", 0.0) else if (price > 0) kotlin.math.round(((estProfit / price) * 1000.0)) / 10.0 else 0.0
        val mats = parseList(o.optJSONArray("materials")) { m ->
            ServiceMaterial(
                id = m.optInt("id", 0),
                inventoryItemId = m.optInt("inventory_item_id", 0),
                nameAr = m.optString("name_ar"),
                nameEn = m.optString("name_en"),
                unitAr = m.optString("unit_ar"),
                costPrice = m.optDouble("cost_price", 0.0),
                qty = m.optDouble("qty", 0.0),
                lineCost = m.optDouble("line_cost", 0.0),
            )
        }
        return CatalogItem(
            id = o.optInt("id"),
            type = o.optString("type", "service"),
            categoryAr = o.optString("category_ar"),
            categoryEn = o.optString("category_en"),
            nameAr = o.optString("name_ar"),
            nameEn = o.optString("name_en"),
            price = price,
            durationMin = o.optInt("duration_min", 30),
            sessionsCount = o.optInt("sessions_count", 1),
            fixedMaterialCost = o.optDouble("fixed_material_cost", 0.0),
            materialCost = matCost,
            estimatedProfit = estProfit,
            marginPct = margin,
            materials = mats,
        )
    }

    private fun parseClient(o: JSONObject) = Client(
        id = o.optInt("id"),
        name = o.optString("name"),
        phone = o.optString("phone"),
        skinType = o.optString("skin_type"),
        medicalAlerts = o.optString("medical_alerts"),
        allergies = o.optString("allergies"),
        notes = o.optString("notes"),
        createdAt = o.optString("created_at"),
        balanceDue = o.optDouble("balance_due", 0.0),
        totalSpent = o.optDouble("total_spent", 0.0),
        activePackages = o.optInt("active_packages", 0),
    )

    private fun parseInvoice(o: JSONObject) = Invoice(
        id = o.optInt("id"),
        invoiceNo = o.optString("invoice_no"),
        clientId = if (o.isNull("client_id")) null else o.optInt("client_id"),
        clientName = o.optString("client_name"),
        clientPhone = o.optString("client_phone"),
        shiftId = if (o.isNull("shift_id")) null else o.optInt("shift_id"),
        subtotal = o.optDouble("subtotal", 0.0),
        discount = o.optDouble("discount", 0.0),
        promoName = o.optString("promo_name", ""),
        promoPercent = o.optDouble("promo_percent", 0.0),
        total = o.optDouble("total", 0.0),
        paidAmount = o.optDouble("paid_amount", 0.0),
        remainingAmount = o.optDouble("remaining_amount", 0.0),
        paymentMethod = o.optString("payment_method", "cash"),
        status = o.optString("status", "paid"),
        isRefunded = o.optInt("is_refunded", 0) == 1,
        refundReason = o.optString("refund_reason"),
        notes = o.optString("notes"),
        createdAt = o.optString("created_at"),
        items = parseList(o.optJSONArray("items")) { item ->
            InvoiceItem(
                id = item.optInt("id"),
                catalogId = if (item.isNull("catalog_id")) null else item.optInt("catalog_id"),
                itemType = item.optString("item_type", "service"),
                nameAr = item.optString("name_ar"),
                nameEn = item.optString("name_en"),
                staffId = if (item.isNull("staff_id")) null else item.optInt("staff_id"),
                staffNameAr = item.optString("staff_name_ar"),
                qty = item.optInt("qty", 1),
                unitPrice = item.optDouble("unit_price", 0.0),
                lineTotal = item.optDouble("line_total", 0.0),
            )
        },
        payments = parseList(o.optJSONArray("payments")) { p ->
            InvoicePayment(
                id = p.optInt("id"),
                amount = p.optDouble("amount", 0.0),
                method = p.optString("method", "cash"),
                note = p.optString("note"),
                createdAt = p.optString("created_at"),
            )
        },
    )

    private fun parseAppointment(o: JSONObject) = Appointment(
        id = o.optInt("id"),
        bookingCode = o.optString("booking_code"),
        clientId = if (o.isNull("client_id")) null else o.optInt("client_id"),
        clientName = o.optString("client_name"),
        clientPhone = o.optString("client_phone"),
        catalogId = if (o.isNull("catalog_id")) null else o.optInt("catalog_id"),
        serviceNameAr = o.optString("service_name_ar"),
        serviceNameEn = o.optString("service_name_en"),
        price = o.optDouble("price", 0.0),
        staffId = if (o.isNull("staff_id")) null else o.optInt("staff_id"),
        staffNameAr = o.optString("staff_name_ar"),
        appointmentDate = o.optString("appointment_date"),
        appointmentTime = o.optString("appointment_time"),
        source = o.optString("source", "online"),
        status = o.optString("status", "pending"),
        notes = o.optString("notes"),
        invoiceId = if (o.isNull("invoice_id")) null else o.optInt("invoice_id"),
    )

    private fun parsePackage(o: JSONObject) = ClientPackage(
        id = o.optInt("id"),
        clientId = o.optInt("client_id"),
        packageNameAr = o.optString("package_name_ar"),
        totalSessions = o.optInt("total_sessions", 1),
        usedSessions = o.optInt("used_sessions", 0),
        status = o.optString("status", "active"),
        createdAt = o.optString("created_at"),
        clientName = o.optString("client_name"),
        clientPhone = o.optString("client_phone"),
        invoiceNo = o.optString("invoice_no"),
        remainingAmount = o.optDouble("remaining_amount", 0.0),
    )

    private fun parseClinicalRecord(o: JSONObject) = ClinicalRecord(
        id = o.optInt("id"),
        clientId = o.optInt("client_id"),
        procedureName = o.optString("procedure_name"),
        treatedArea = o.optString("treated_area"),
        notes = o.optString("notes"),
        followupDate = o.optString("followup_date"),
        followupDone = o.optInt("followup_done", 0) == 1,
        visitDate = o.optString("visit_date"),
    )

    private fun parseShift(o: JSONObject) = Shift(
        id = o.optInt("id"),
        openedBy = o.optString("opened_by", "الكاشير"),
        openingCash = o.optDouble("opening_cash", 0.0),
        closingCash = if (o.isNull("closing_cash")) null else o.optDouble("closing_cash"),
        expectedCash = if (o.isNull("expected_cash")) null else o.optDouble("expected_cash"),
        status = o.optString("status", "open"),
        notes = o.optString("notes"),
        openedAt = o.optString("opened_at"),
        closedAt = if (o.isNull("closed_at")) null else o.optString("closed_at"),
    )

    private fun parseExpense(o: JSONObject) = Expense(
        id = o.optInt("id"),
        description = o.optString("description"),
        amount = o.optDouble("amount", 0.0),
        paymentMethod = o.optString("payment_method", "cash"),
        createdAt = o.optString("created_at"),
    )

    private fun parseMovement(o: JSONObject) = TreasuryMovement(
        id = o.optInt("id"),
        type = o.optString("type", "out"),
        reason = o.optString("reason"),
        amount = o.optDouble("amount", 0.0),
        paymentMethod = o.optString("payment_method", "cash"),
        createdAt = o.optString("created_at"),
    )
}
