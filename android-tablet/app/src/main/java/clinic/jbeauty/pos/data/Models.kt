package clinic.jbeauty.pos.data

import java.text.NumberFormat
import java.util.Locale
import kotlin.math.roundToLong

data class ClinicSettings(
    val clinicName: String = "jBeauty",
    val taglineAr: String = "عيادة التجميل اللاجراحي",
    val taglineEn: String = "Non-Surgical Aesthetics Clinic",
    val phone: String = "01000000000",
    val addressAr: String = "القاهرة - مدينة نصر",
    val addressEn: String = "Nasr City, Cairo",
    val receiptFooterAr: String = "شكراً لزيارتك عيادة jBeauty",
    val receiptFooterEn: String = "Thank you for visiting jBeauty Clinic",
    val taxRate: Double = 0.0,
    val openHour: Int = 12,
    val closeHour: Int = 21,
    val closedDays: String = "5",
    val bookingEnabled: Boolean = true,
    val bookingShowPrices: Boolean = true,
    val bookingNoticeAr: String = "",
    val bookingNoticeEn: String = "",
    val bookingConfirmMsgAr: String = "",
    val bookingConfirmMsgEn: String = "",
    val promoEnabled: Boolean = false,
    val promoNameAr: String = "عرض أسبوع الافتتاح",
    val promoNameEn: String = "Opening Week Offer",
    val promoPercent: Double = 0.0,
    val promoEndDate: String = "",
    val promoFooterAr: String = "تم تطبيق خصم بمناسبة أسبوع الافتتاح — أهلاً بكِ في jBeauty",
    val promoShowInBooking: Boolean = false,
    val adminPin: String = "1234",
    val cashierPin: String = "0000",
) {
    fun isPromoCurrentlyActive(): Boolean {
        if (!promoEnabled) return false
        if (promoEndDate.isBlank()) return true
        val today = java.text.SimpleDateFormat("yyyy-MM-dd", Locale.US).format(java.util.Date())
        return promoEndDate >= today
    }
}

data class StaffMember(
    val id: Int,
    val nameAr: String,
    val nameEn: String,
    val roleAr: String,
    val commissionRate: Double = 0.0,
    val phone: String = "",
    val active: Boolean = true,
)

data class ServiceMaterial(
    val id: Int = 0,
    val inventoryItemId: Int = 0,
    val nameAr: String = "",
    val nameEn: String = "",
    val unitAr: String = "",
    val costPrice: Double = 0.0,
    val qty: Double = 0.0,
    val lineCost: Double = 0.0,
)

data class CatalogItem(
    val id: Int,
    val type: String = "service", // service | package | product
    val categoryAr: String = "",
    val categoryEn: String = "",
    val nameAr: String = "",
    val nameEn: String = "",
    val price: Double = 0.0,
    val durationMin: Int = 30,
    val sessionsCount: Int = 1,
    val fixedMaterialCost: Double = 0.0,
    val materialCost: Double = 0.0,
    val estimatedProfit: Double = 0.0,
    val marginPct: Double = 0.0,
    val materials: List<ServiceMaterial> = emptyList(),
)

data class InventoryOption(
    val id: Int,
    val nameAr: String,
    val unitAr: String,
    val costPrice: Double,
    val stockQty: Double,
)

data class Client(
    val id: Int,
    val name: String,
    val phone: String = "",
    val skinType: String = "",
    val medicalAlerts: String = "",
    val allergies: String = "",
    val notes: String = "",
    val createdAt: String = "",
    val balanceDue: Double = 0.0,
    val totalSpent: Double = 0.0,
    val activePackages: Int = 0,
)

data class InvoiceItem(
    val id: Int = 0,
    val catalogId: Int? = null,
    val itemType: String = "service",
    val nameAr: String = "",
    val nameEn: String = "",
    val staffId: Int? = null,
    val staffNameAr: String = "",
    val qty: Int = 1,
    val unitPrice: Double = 0.0,
    val lineTotal: Double = 0.0,
)

data class InvoicePayment(
    val id: Int = 0,
    val amount: Double = 0.0,
    val method: String = "cash", // cash | visa | instapay | wallet
    val note: String = "",
    val createdAt: String = "",
)

data class Invoice(
    val id: Int,
    val invoiceNo: String,
    val clientId: Int? = null,
    val clientName: String = "",
    val clientPhone: String = "",
    val shiftId: Int? = null,
    val subtotal: Double = 0.0,
    val discount: Double = 0.0,
    val promoName: String = "",
    val promoPercent: Double = 0.0,
    val total: Double = 0.0,
    val paidAmount: Double = 0.0,
    val remainingAmount: Double = 0.0,
    val paymentMethod: String = "cash",
    val status: String = "paid", // paid | partial | unpaid
    val isRefunded: Boolean = false,
    val refundReason: String = "",
    val notes: String = "",
    val createdAt: String = "",
    val items: List<InvoiceItem> = emptyList(),
    val payments: List<InvoicePayment> = emptyList(),
    val isOfflinePending: Boolean = false,
)

data class Appointment(
    val id: Int,
    val bookingCode: String = "",
    val clientId: Int? = null,
    val clientName: String = "",
    val clientPhone: String = "",
    val catalogId: Int? = null,
    val serviceNameAr: String = "",
    val serviceNameEn: String = "",
    val price: Double = 0.0,
    val staffId: Int? = null,
    val staffNameAr: String = "",
    val appointmentDate: String = "",
    val appointmentTime: String = "",
    val source: String = "online",
    val status: String = "pending", // pending | confirmed | completed | cancelled
    val notes: String = "",
    val invoiceId: Int? = null,
)

data class ClientPackage(
    val id: Int,
    val clientId: Int,
    val packageNameAr: String,
    val totalSessions: Int,
    val usedSessions: Int,
    val status: String = "active",
    val createdAt: String = "",
    val clientName: String = "",
    val clientPhone: String = "",
    val invoiceNo: String = "",
    val remainingAmount: Double = 0.0,
)

data class FollowupRecord(
    val id: Int,
    val clientId: Int,
    val clientName: String,
    val clientPhone: String,
    val procedureName: String,
    val treatedArea: String = "",
    val followupDate: String = "",
    val followupDone: Boolean = false,
)

data class RebookingDueClient(
    val clientId: Int,
    val clientName: String,
    val clientPhone: String,
    val lastVisit: String,
    val daysSince: Int,
    val visitsCount: Int,
    val totalSpent: Double,
    val lastServiceAr: String = "",
)

data class HeldInvoice(
    val id: String,
    val label: String,
    val createdAt: String,
    val clientId: Int?,
    val quickClientName: String,
    val quickClientPhone: String,
    val cart: List<CartLine>,
    val discountText: String,
    val discountPercent: Int?,
    val notes: String,
)

data class ClinicalRecord(
    val id: Int,
    val clientId: Int,
    val procedureName: String,
    val treatedArea: String = "",
    val notes: String = "",
    val followupDate: String = "",
    val followupDone: Boolean = false,
    val visitDate: String = "",
)

data class ClientDetails(
    val client: Client,
    val invoices: List<Invoice>,
    val packages: List<ClientPackage>,
    val clinicalRecords: List<ClinicalRecord>,
)

data class Shift(
    val id: Int,
    val openedBy: String,
    val openingCash: Double,
    val closingCash: Double? = null,
    val expectedCash: Double? = null,
    val status: String = "open",
    val notes: String = "",
    val openedAt: String = "",
    val closedAt: String? = null,
)

data class Expense(
    val id: Int,
    val description: String,
    val amount: Double,
    val paymentMethod: String = "cash",
    val createdAt: String = "",
)

data class TreasuryMovement(
    val id: Int,
    val type: String, // in | out
    val reason: String,
    val amount: Double,
    val paymentMethod: String = "cash",
    val createdAt: String = "",
)

data class ActiveShiftSummary(
    val shift: Shift,
    val cashIn: Double = 0.0,
    val visaIn: Double = 0.0,
    val instapayIn: Double = 0.0,
    val walletIn: Double = 0.0,
    val totalCollected: Double = 0.0,
    val expensesTotal: Double = 0.0,
    val cashExpensesTotal: Double = 0.0,
    val treasuryIn: Double = 0.0,
    val treasuryOut: Double = 0.0,
    val cashTreasuryIn: Double = 0.0,
    val cashTreasuryOut: Double = 0.0,
    val expectedCash: Double = 0.0,
    val invoiceCount: Int = 0,
    val expenses: List<Expense> = emptyList(),
    val movements: List<TreasuryMovement> = emptyList(),
)

data class ShiftsResponse(
    val activeSummary: ActiveShiftSummary?,
    val shifts: List<Shift>,
)

data class LedgerEntry(
    val id: String,
    val sourceType: String,
    val direction: String, // in | out
    val method: String,
    val amount: Double,
    val title: String,
    val subtitle: String,
    val invoiceId: Int?,
    val createdAt: String,
)

data class LedgerResponse(
    val from: String,
    val to: String,
    val totalIn: Double,
    val totalOut: Double,
    val netFlow: Double,
    val byMethodIn: Map<String, Double>,
    val byMethodOut: Map<String, Double>,
    val entries: List<LedgerEntry>,
)

data class ServiceProfitRow(
    val nameAr: String,
    val qty: Int,
    val salesTotal: Double,
    val costTotal: Double,
    val commissionTotal: Double,
    val netProfit: Double,
    val marginPct: Double,
)

data class ExpenseCategorySummary(
    val categoryAr: String,
    val isInventoryPurchase: Boolean,
    val total: Double,
    val count: Int,
)

data class StaffCommissionSummary(
    val nameAr: String,
    val sessionsCount: Int,
    val salesTotal: Double,
    val commissionTotal: Double,
)

data class AccountingSummary(
    val grossSales: Double = 0.0,
    val totalDiscounts: Double = 0.0,
    val netSales: Double = 0.0,
    val totalCollected: Double = 0.0,
    val allTimeReceivables: Double = 0.0,
    val materialCostCogs: Double = 0.0,
    val grossProfit: Double = 0.0,
    val grossMarginPct: Double = 0.0,
    val totalCommissions: Double = 0.0,
    val operatingExpenses: Double = 0.0,
    val inventoryPurchases: Double = 0.0,
    val netProfit: Double = 0.0,
    val netMarginPct: Double = 0.0,
    val netCashFlow: Double = 0.0,
    val inventoryValuation: Double = 0.0,
    val invoicesCount: Int = 0,
    val services: List<ServiceProfitRow> = emptyList(),
    val staffCommissions: List<StaffCommissionSummary> = emptyList(),
    val expensesByCategory: List<ExpenseCategorySummary> = emptyList(),
)

data class DailyReport(
    val from: String,
    val to: String,
    val invoiceCount: Int,
    val totalBilled: Double,
    val totalCollected: Double,
    val cashCollected: Double,
    val visaCollected: Double,
    val instapayCollected: Double,
    val walletCollected: Double,
    val totalExpenses: Double,
    val netIncome: Double,
    val invoices: List<Invoice>,
    val expenses: List<Expense>,
)

data class BootstrapData(
    val settings: ClinicSettings = ClinicSettings(),
    val staff: List<StaffMember> = emptyList(),
    val catalog: List<CatalogItem> = emptyList(),
    val clients: List<Client> = emptyList(),
    val activeShift: Shift? = null,
    val pendingBookings: Int = 0,
)

data class CartLine(
    val key: String,
    val catalogId: Int?,
    val itemType: String,
    val nameAr: String,
    val nameEn: String,
    val unitPrice: Double,
    val qty: Int = 1,
    val staffId: Int?,
)

data class SplitPaymentLine(
    val method: String,
    val amountText: String,
)

fun formatMoney(amount: Double): String {
    val nf = NumberFormat.getNumberInstance(Locale.US)
    nf.maximumFractionDigits = if (amount % 1.0 == 0.0) 0 else 2
    nf.minimumFractionDigits = 0
    val rounded = if (amount % 1.0 == 0.0) amount.roundToLong().toDouble() else amount
    return "${nf.format(rounded)} ج.م"
}

fun paymentMethodLabel(method: String): String = when (method.lowercase()) {
    "cash" -> "كاش"
    "visa" -> "فيزا"
    "instapay" -> "إنستا باي"
    "wallet" -> "فودافون كاش"
    "mixed" -> "دفع مقسم"
    "unpaid" -> "آجل"
    else -> method
}

fun appointmentStatusLabel(status: String): String = when (status) {
    "pending" -> "قيد الانتظار"
    "confirmed" -> "مؤكد"
    "completed" -> "تم الحضور"
    "cancelled" -> "ملغي"
    else -> status
}

fun formatHour12Ar(hour24: Int): String {
    val h = ((hour24 % 24) + 24) % 24
    val period = if (h >= 12) "مساءً" else "صباحاً"
    val h12 = if (h % 12 == 0) 12 else h % 12
    return "$h12:00 $period"
}

fun formatTime12Ar(hhmm: String): String {
    val parts = hhmm.split(":")
    val h = parts.getOrNull(0)?.toIntOrNull() ?: return hhmm
    val m = parts.getOrNull(1) ?: "00"
    val period = if (h >= 12) "م" else "ص"
    val h12 = if (h % 12 == 0) 12 else h % 12
    return "$h12:$m $period"
}

fun formatDateTimeShort(raw: String): String {
    if (raw.length < 16) return raw
    val clean = raw.replace("T", " ")
    return clean.substring(0, 16)
}
