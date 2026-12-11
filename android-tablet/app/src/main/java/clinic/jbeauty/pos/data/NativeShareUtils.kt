package clinic.jbeauty.pos.data

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

object NativeShareUtils {

    private fun normalizeEgyptPhone(raw: String): String {
        val digits = raw.filter { it.isDigit() }
        if (digits.isBlank()) return ""
        return when {
            digits.startsWith("20") -> digits
            digits.startsWith("0") -> "2$digits"
            else -> digits
        }
    }

    fun openWhatsAppChat(context: Context, phone: String, message: String) {
        val clean = normalizeEgyptPhone(phone)
        val uri = if (clean.isNotBlank()) {
            Uri.parse("https://wa.me/$clean?text=${Uri.encode(message)}")
        } else {
            Uri.parse("https://wa.me/?text=${Uri.encode(message)}")
        }
        try {
            context.startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: Exception) {
            Toast.makeText(context, "تطبيق واتساب غير مثبت على الجهاز", Toast.LENGTH_SHORT).show()
        }
    }

    fun renderReceiptBitmap(invoice: Invoice, settings: ClinicSettings): Bitmap {
        val width = 760
        val pad = 44f
        val lineH = 38f
        val itemCount = invoice.items.size.coerceAtLeast(1)
        val payCount = invoice.payments.size.coerceAtLeast(1)
        val hasPromoBanner = invoice.discount > 0 && invoice.promoName.isNotBlank()
        val height = (520 + itemCount * 56 + payCount * 36 + if (invoice.notes.isNotBlank()) 54 else 0 + if (hasPromoBanner) 72 else 0).coerceAtLeast(680)

        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(Color.WHITE)

        val plum = Color.parseColor("#4A182B")
        val peony = Color.parseColor("#F4C9D6")
        val dark = Color.parseColor("#1E1418")
        val muted = Color.parseColor("#756068")
        val border = Color.parseColor("#EADCE1")

        // Top soft peony header band
        val headerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FDF3F6") }
        c.drawRect(0f, 0f, width.toFloat(), 158f, headerPaint)
        val accentBar = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = peony }
        c.drawRect(0f, 0f, width.toFloat(), 10f, accentBar)

        val brandPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = plum
            textSize = 46f
            typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD_ITALIC)
            textAlign = Paint.Align.CENTER
        }
        c.drawText(settings.clinicName.ifBlank { "jBeauty" }, width / 2f, 72f, brandPaint)

        val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = muted
            textSize = 22f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        c.drawText("د. جومانه • ${settings.addressAr.ifBlank { settings.taglineAr }}", width / 2f, 110f, subPaint)
        if (settings.phone.isNotBlank()) {
            c.drawText(settings.phone, width / 2f, 140f, subPaint.apply { textSize = 19f })
        }

        val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = border
            strokeWidth = 2f
        }
        var y = 198f

        val rightBold = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = dark
            textSize = 24f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.RIGHT
        }
        val rightMuted = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = muted
            textSize = 21f
            textAlign = Paint.Align.RIGHT
        }
        val leftBold = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = dark
            textSize = 23f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }

        // Invoice metadata
        c.drawText("فاتورة رقم: ${invoice.invoiceNo}", width - pad, y, rightBold)
        c.drawText(formatDateTimeShort(invoice.createdAt), pad, y, Paint(rightMuted).apply { textAlign = Paint.Align.LEFT })
        y += 38f

        val clientLabel = invoice.clientName.ifBlank { "عميل العيادة" }
        c.drawText("العميلة: $clientLabel", width - pad, y, rightMuted)
        if (invoice.clientPhone.isNotBlank()) {
            c.drawText(invoice.clientPhone, pad, y, Paint(rightMuted).apply { textAlign = Paint.Align.LEFT })
        }
        y += 28f
        c.drawLine(pad, y, width - pad, y, dividerPaint)
        y += 38f

        // Items
        c.drawText("الخدمة / الجلسة", width - pad, y, Paint(rightMuted).apply { typeface = Typeface.DEFAULT_BOLD })
        c.drawText("الإجمالي", pad, y, Paint(rightMuted).apply { textAlign = Paint.Align.LEFT; typeface = Typeface.DEFAULT_BOLD })
        y += 18f
        c.drawLine(pad, y, width - pad, y, dividerPaint)
        y += 36f

        invoice.items.forEach { item ->
            val name = item.nameAr.ifBlank { item.nameEn }
            val qtyPrefix = if (item.qty > 1) "${item.qty} × " else ""
            c.drawText("$qtyPrefix$name", width - pad, y, rightBold.apply { textSize = 23f })
            c.drawText(formatMoney(item.lineTotal), pad, y, leftBold)
            y += 48f
        }

        c.drawLine(pad, y - 10f, width - pad, y - 10f, dividerPaint)
        y += 30f

        // Totals box
        if (invoice.discount > 0) {
            c.drawText("المجموع", width - pad, y, rightMuted)
            c.drawText(formatMoney(invoice.subtotal), pad, y, Paint(leftBold).apply { color = muted })
            y += lineH
            val discLabel = if (invoice.promoName.isNotBlank()) {
                val pctStr = if (invoice.promoPercent > 0) " ${invoice.promoPercent.toInt()}%" else ""
                "الخصم (${invoice.promoName}$pctStr)"
            } else "الخصم"
            c.drawText(discLabel, width - pad, y, Paint(rightBold).apply { color = plum; textSize = 21f })
            c.drawText("- ${formatMoney(invoice.discount)}", pad, y, Paint(leftBold).apply { color = Color.parseColor("#BE123C") })
            y += lineH
        }

        val totalRect = RectF(pad - 8f, y - 32f, width - pad + 8f, y + 22f)
        c.drawRoundRect(totalRect, 14f, 14f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FDF3F6") })
        c.drawText("الإجمالي النهائي", width - pad - 6f, y + 4f, Paint(rightBold).apply { color = plum; textSize = 27f })
        c.drawText(formatMoney(invoice.total), pad + 6f, y + 4f, Paint(leftBold).apply { color = plum; textSize = 27f })
        y += 56f

        // Paid / Remaining
        c.drawText("المدفوع (${paymentMethodLabel(invoice.paymentMethod)})", width - pad, y, rightBold.apply { color = Color.parseColor("#166534"); textSize = 22f })
        c.drawText(formatMoney(invoice.paidAmount), pad, y, Paint(leftBold).apply { color = Color.parseColor("#166534") })
        y += 34f

        if (invoice.payments.size > 1) {
            invoice.payments.forEach { p ->
                c.drawText("• ${paymentMethodLabel(p.method)}", width - pad - 12f, y, rightMuted.apply { textSize = 20f })
                c.drawText(formatMoney(p.amount), pad, y, Paint(rightMuted).apply { textAlign = Paint.Align.LEFT; textSize = 20f })
                y += 30f
            }
        }

        if (invoice.remainingAmount > 0.01) {
            c.drawText("المتبقي", width - pad, y, rightBold.apply { color = Color.parseColor("#BE123C"); textSize = 22f })
            c.drawText(formatMoney(invoice.remainingAmount), pad, y, Paint(leftBold).apply { color = Color.parseColor("#BE123C") })
            y += 36f
        }

        if (invoice.isRefunded) {
            c.drawText("حالة الفاتورة: مرتجعة", width - pad, y, rightBold.apply { color = Color.parseColor("#BE123C") })
            y += 34f
        }

        if (invoice.notes.isNotBlank()) {
            c.drawText("ملاحظة: ${invoice.notes}", width - pad, y, rightMuted)
            y += 36f
        }

        if (hasPromoBanner) {
            val promoNote = settings.promoFooterAr.ifBlank {
                "تم تطبيق ${invoice.promoName} — أهلاً بكِ في ${settings.clinicName.ifBlank { "jBeauty" }}"
            }
            val bannerRect = RectF(pad, (height - 122).toFloat(), width - pad, (height - 72).toFloat())
            c.drawRoundRect(bannerRect, 12f, 12f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FDF3F6") })
            c.drawText(promoNote, width / 2f, (height - 90).toFloat(), Paint(subPaint).apply { color = plum; textSize = 19f })
        }

        // Footer
        y = (height - 34).toFloat()
        c.drawText(
            settings.receiptFooterAr.ifBlank { "شكراً لزيارتك عيادة jBeauty" },
            width / 2f,
            y,
            Paint(subPaint).apply { color = plum; textSize = 20f }
        )

        return bmp
    }

    fun shareReceiptImageToWhatsApp(context: Context, invoice: Invoice, settings: ClinicSettings) {
        try {
            val bmp = renderReceiptBitmap(invoice, settings)
            val dir = File(context.cacheDir, "receipts").apply { mkdirs() }
            val safeNo = invoice.invoiceNo.replace(Regex("[^A-Za-z0-9_-]"), "_")
            val file = File(dir, "jBeauty-$safeNo.png")
            FileOutputStream(file).use { out ->
                bmp.compress(Bitmap.CompressFormat.PNG, 96, out)
            }
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)

            val caption = "فاتورة عيادة ${settings.clinicName} رقم ${invoice.invoiceNo} — الإجمالي: ${formatMoney(invoice.total)}"
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_TEXT, caption)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }

            // Try WhatsApp directly first if installed; otherwise open native Android share sheet
            val pm = context.packageManager
            val waPkg = listOf("com.whatsapp", "com.whatsapp.w4b").firstOrNull { pkg ->
                try {
                    pm.getPackageInfo(pkg, 0)
                    true
                } catch (_: Exception) {
                    false
                }
            }
            if (waPkg != null) {
                intent.setPackage(waPkg)
                val cleanPhone = normalizeEgyptPhone(invoice.clientPhone)
                if (cleanPhone.isNotBlank()) {
                    intent.putExtra("jid", "$cleanPhone@s.whatsapp.net")
                }
                context.startActivity(intent)
            } else {
                context.startActivity(Intent.createChooser(intent, "مشاركة صورة الفاتورة"))
            }
        } catch (e: Exception) {
            Toast.makeText(context, "تعذر تجهيز صورة الفاتورة: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    fun exportDailyReportPdf(context: Context, report: DailyReport, settings: ClinicSettings) {
        try {
            val doc = PdfDocument()
            val pageW = 595
            val pageH = 842
            val pad = 34f
            var pageNum = 1
            var page = doc.startPage(PdfDocument.PageInfo.Builder(pageW, pageH, pageNum).create())
            var c = page.canvas

            val plum = Color.parseColor("#4A182B")
            val muted = Color.parseColor("#6E5A62")
            val lineP = Paint().apply { color = Color.parseColor("#E6D8DD"); strokeWidth = 1.2f }
            val titleP = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = plum
                textSize = 20f
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                textAlign = Paint.Align.RIGHT
            }
            val bodyR = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.parseColor("#1E1418")
                textSize = 12f
                textAlign = Paint.Align.RIGHT
            }
            val bodyL = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.parseColor("#1E1418")
                textSize = 12f
                textAlign = Paint.Align.LEFT
            }

            var y = 48f
            c.drawText("تقرير جرد عيادة ${settings.clinicName}", pageW - pad, y, titleP)
            c.drawText("${report.from} → ${report.to}", pad, y, Paint(bodyL).apply { color = muted })
            y += 26f
            c.drawLine(pad, y, pageW - pad, y, lineP)
            y += 24f

            val summaryLines = listOf(
                "عدد الفواتير الفعالة" to "${report.invoiceCount}",
                "إجمالي التحصيل" to formatMoney(report.totalCollected),
                "تحصيل الكاش" to formatMoney(report.cashCollected),
                "تحصيل الفيزا" to formatMoney(report.visaCollected),
                "تحصيل إنستا باي" to formatMoney(report.instapayCollected),
                "تحصيل فودافون كاش" to formatMoney(report.walletCollected),
                "إجمالي المصروفات" to formatMoney(report.totalExpenses),
                "الصافي" to formatMoney(report.netIncome),
            )
            summaryLines.forEach { (k, v) ->
                c.drawText(k, pageW - pad, y, Paint(bodyR).apply { typeface = Typeface.DEFAULT_BOLD })
                c.drawText(v, pad, y, Paint(bodyL).apply { typeface = Typeface.DEFAULT_BOLD; color = plum })
                y += 20f
            }

            y += 10f
            c.drawLine(pad, y, pageW - pad, y, lineP)
            y += 24f
            c.drawText("تفاصيل الفواتير", pageW - pad, y, Paint(titleP).apply { textSize = 15f })
            y += 22f

            report.invoices.forEach { inv ->
                if (y > pageH - 70) {
                    doc.finishPage(page)
                    pageNum++
                    page = doc.startPage(PdfDocument.PageInfo.Builder(pageW, pageH, pageNum).create())
                    c = page.canvas
                    y = 46f
                }
                val itemsSummary = inv.items.joinToString(" + ") { it.nameAr.ifBlank { it.nameEn } }
                val headerLine = "${inv.invoiceNo} • ${inv.clientName.ifBlank { "عميل سريع" }} (${paymentMethodLabel(inv.paymentMethod)})"
                c.drawText(headerLine, pageW - pad, y, Paint(bodyR).apply { typeface = Typeface.DEFAULT_BOLD })
                c.drawText(formatMoney(inv.paidAmount), pad, y, Paint(bodyL).apply { typeface = Typeface.DEFAULT_BOLD; color = plum })
                y += 16f
                if (itemsSummary.isNotBlank()) {
                    c.drawText(itemsSummary.take(65), pageW - pad, y, Paint(bodyR).apply { color = muted; textSize = 10.5f })
                    y += 16f
                }
                c.drawLine(pad, y, pageW - pad, y, lineP)
                y += 14f
            }

            doc.finishPage(page)
            val dir = File(context.cacheDir, "reports").apply { mkdirs() }
            val file = File(dir, "jBeauty-Report-${report.from}-to-${report.to}.pdf")
            FileOutputStream(file).use { doc.writeTo(it) }
            doc.close()

            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "مشاركة / حفظ ملف الجرد PDF"))
        } catch (e: Exception) {
            Toast.makeText(context, "تعذر إنشاء ملف PDF: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    fun exportDailyReportCsv(context: Context, report: DailyReport) {
        try {
            val sb = StringBuilder("\uFEFF")
            sb.appendLine("رقم الفاتورة,التاريخ,العميل,الموبايل,الخدمات,طريقة الدفع,الإجمالي,المدفوع,المتبقي,الحالة")
            report.invoices.forEach { inv ->
                val services = inv.items.joinToString(" | ") { "${it.nameAr} x${it.qty}" }.replace(",", " ")
                val status = if (inv.isRefunded) "مرتجعة" else if (inv.remainingAmount > 0) "جزئي" else "مدفوعة"
                sb.appendLine(
                    listOf(
                        inv.invoiceNo,
                        formatDateTimeShort(inv.createdAt),
                        inv.clientName.ifBlank { "عميل سريع" }.replace(",", " "),
                        inv.clientPhone,
                        services,
                        paymentMethodLabel(inv.paymentMethod),
                        inv.total.toString(),
                        inv.paidAmount.toString(),
                        inv.remainingAmount.toString(),
                        status,
                    ).joinToString(",")
                )
            }
            val dir = File(context.cacheDir, "reports").apply { mkdirs() }
            val file = File(dir, "jBeauty-Report-${report.from}-to-${report.to}.csv")
            file.writeText(sb.toString(), Charsets.UTF_8)

            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/csv"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "تصدير الجرد إلى Excel"))
        } catch (e: Exception) {
            Toast.makeText(context, "تعذر تصدير ملف إكسيل: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }
}
