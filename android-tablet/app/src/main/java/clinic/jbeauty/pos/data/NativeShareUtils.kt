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

    private fun wrapCanvasText(paint: Paint, text: String, maxWidth: Float): List<String> {
        val words = text.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
        if (words.isEmpty()) return emptyList()
        val lines = mutableListOf<String>()
        var current = words[0]
        for (i in 1 until words.size) {
            val candidate = "$current ${words[i]}"
            if (paint.measureText(candidate) <= maxWidth) {
                current = candidate
            } else {
                lines.add(current)
                current = words[i]
            }
        }
        lines.add(current)
        return lines
    }

    fun renderReceiptBitmap(invoice: Invoice, settings: ClinicSettings): Bitmap {
        val width = 820
        val outerPad = 36f
        val cardX = outerPad
        val cardW = width - outerPad * 2f
        val innerPad = 38f
        val contentX = cardX + innerPad
        val contentW = cardW - innerPad * 2f
        val rightEdge = cardX + cardW - innerPad
        val leftEdge = cardX + innerPad

        val plum = Color.parseColor("#4A182B")
        val peony = Color.parseColor("#F4C9D6")
        val dark = Color.parseColor("#1E1418")
        val muted = Color.parseColor("#7A656E")
        val softText = Color.parseColor("#5D4B52")
        val border = Color.parseColor("#EADCE1")
        val emerald = Color.parseColor("#166534")
        val rose = Color.parseColor("#BE123C")

        val clinicName = settings.clinicName.ifBlank { "jBeauty" }
        val addrText = settings.addressAr.trim()
        val phoneText = settings.phone.trim()
        val footerText = settings.receiptFooterAr.ifBlank { "شكراً لزيارتكم عيادة $clinicName" }

        val addrPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = muted
            textSize = 21f
            textAlign = Paint.Align.CENTER
        }
        val itemPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = dark
            textSize = 23f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.RIGHT
        }
        val promoPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = plum
            textSize = 20f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }

        val addrLines = if (addrText.isNotBlank()) wrapCanvasText(addrPaint, addrText, contentW - 24f) else emptyList()
        val measuredItems = invoice.items.map { item ->
            val label = (if (item.qty > 1) "${item.qty} × " else "") + item.nameAr.ifBlank { item.nameEn }
            val lines = wrapCanvasText(itemPaint, label, contentW - 190f).ifEmpty { listOf(label) }
            item to lines
        }

        val payMap = LinkedHashMap<String, Double>()
        invoice.payments.filter { it.amount > 0 }.forEach { p ->
            payMap[p.method] = (payMap[p.method] ?: 0.0) + p.amount
        }
        val paymentSummaryText = if (payMap.isNotEmpty()) {
            payMap.entries.joinToString(" + ") { (m, amt) ->
                if (payMap.size == 1) paymentMethodLabel(m) else "${paymentMethodLabel(m)} ${formatMoney(amt)}"
            }
        } else paymentMethodLabel(invoice.paymentMethod)

        val hasPromoBanner = invoice.discount > 0 && invoice.promoName.isNotBlank()
        val promoNote = if (hasPromoBanner) {
            settings.promoFooterAr.ifBlank { "تم تطبيق ${invoice.promoName} — أهلاً بكِ في $clinicName" }
        } else ""
        val promoLines = if (promoNote.isNotBlank()) wrapCanvasText(promoPaint, promoNote, contentW - 36f) else emptyList()
        val footerLines = wrapCanvasText(addrPaint, footerText, contentW - 20f)

        // Exact dynamic height — ZERO wasted blank space
        val headerH = 148f + addrLines.size * 30f + (if (phoneText.isNotBlank()) 30f else 0f) + (if (invoice.isRefunded) 42f else 0f)
        val metaH = 132f
        val tableHeaderH = 54f
        val itemsH = measuredItems.sumOf { (_, lines) -> (38 + lines.size * 32) }.toFloat().coerceAtLeast(56f)
        val hasSubOrDisc = invoice.discount > 0
        val totalsRows = (if (hasSubOrDisc) 2 else 0) + 3 + (if (invoice.remainingAmount > 0.01) 1 else 0)
        val totalsBoxH = 44f + totalsRows * 42f + 18f
        val notesH = if (invoice.notes.isNotBlank()) 48f else 0f
        val promoBoxH = if (promoLines.isNotEmpty()) 36f + promoLines.size * 30f + 16f else 0f
        val footerH = 34f + footerLines.size * 28f + 32f

        val cardH = headerH + 24f + metaH + 28f + tableHeaderH + itemsH + 22f + totalsBoxH + notesH + promoBoxH + footerH
        val totalHeight = (outerPad * 2f + cardH).toInt()

        val bmp = Bitmap.createBitmap(width, totalHeight, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)

        // Soft warm alabaster outer background
        c.drawColor(Color.parseColor("#F6F2F4"))

        // Rounded white card
        val cardRect = RectF(cardX, outerPad, cardX + cardW, outerPad + cardH)
        val cardPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
        c.drawRoundRect(cardRect, 30f, 30f, cardPaint)

        // Clip inside rounded card for top header band
        c.save()
        val clipPath = android.graphics.Path().apply { addRoundRect(cardRect, 30f, 30f, android.graphics.Path.Direction.CW) }
        c.clipPath(clipPath)

        // Header soft Peony band + top accent stripe
        c.drawRect(cardX, outerPad, cardX + cardW, outerPad + headerH, Paint().apply { color = Color.parseColor("#FDF6F8") })
        c.drawRect(cardX, outerPad, cardX + cardW, outerPad + 11f, Paint().apply { color = peony })
        c.drawLine(cardX, outerPad + headerH, cardX + cardW, outerPad + headerH, Paint().apply { color = Color.parseColor("#F1E2E8"); strokeWidth = 2f })

        var y = outerPad + 82f
        val brandPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = plum
            textSize = 58f
            typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD_ITALIC)
            textAlign = Paint.Align.CENTER
        }
        c.drawText(clinicName, width / 2f, y, brandPaint)

        y += 38f
        c.drawText(
            "د. جومانه",
            width / 2f,
            y,
            Paint(addrPaint).apply { color = Color.parseColor("#6D545E"); textSize = 23f; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
        )

        addrLines.forEach { line ->
            y += 30f
            c.drawText(line, width / 2f, y, addrPaint)
        }
        if (phoneText.isNotBlank()) {
            y += 30f
            c.drawText(phoneText, width / 2f, y, Paint(addrPaint).apply { typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) })
        }
        if (invoice.isRefunded) {
            y += 36f
            val badgeR = RectF(width / 2f - 80f, y - 24f, width / 2f + 80f, y + 12f)
            c.drawRoundRect(badgeR, 18f, 18f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FFF1F3") })
            c.drawText("فاتورة مرتجعة", width / 2f, y + 2f, Paint(promoPaint).apply { color = rose; textSize = 19f })
        }

        // Structured 2-column Metadata Box
        y = outerPad + headerH + 24f
        val metaRect = RectF(contentX, y, contentX + contentW, y + metaH)
        c.drawRoundRect(metaRect, 20f, 20f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FAF7F8") })
        c.drawRoundRect(metaRect, 20f, 20f, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = Color.parseColor("#EFE6E9"); strokeWidth = 2f })

        val metaRight = contentX + contentW - 24f
        val metaLeft = contentX + 24f
        val labelRight = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#8B767F"); textSize = 19f; textAlign = Paint.Align.RIGHT }
        val labelLeft = Paint(labelRight).apply { textAlign = Paint.Align.LEFT }

        c.drawText("رقم الفاتورة", metaRight, y + 32f, labelRight)
        c.drawText("التاريخ", metaLeft, y + 32f, labelLeft)

        c.drawText(invoice.invoiceNo, metaRight, y + 62f, Paint(itemPaint).apply { color = plum; textSize = 23f })
        c.drawText(formatDateTimeShort(invoice.createdAt), metaLeft, y + 62f, Paint(labelLeft).apply { color = softText; textSize = 20f; typeface = Typeface.DEFAULT_BOLD })

        val clientNameStr = invoice.clientName.ifBlank { "عميل العيادة" }
        c.drawText("العميلة: $clientNameStr", metaRight, y + 106f, Paint(itemPaint).apply { color = dark; textSize = 22f })
        if (invoice.clientPhone.isNotBlank()) {
            c.drawText(invoice.clientPhone, metaLeft, y + 106f, Paint(labelLeft).apply { color = softText; textSize = 20f; typeface = Typeface.DEFAULT_BOLD })
        }

        // Services Table Header
        y += metaH + 28f
        val thRect = RectF(contentX, y, contentX + contentW, y + 48f)
        c.drawRoundRect(thRect, 14f, 14f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#F7F1F3") })
        c.drawText("الخدمة / الجلسة", contentX + contentW - 20f, y + 31f, Paint(labelRight).apply { color = Color.parseColor("#735D66"); textSize = 20f; typeface = Typeface.DEFAULT_BOLD })
        c.drawText("المبلغ", contentX + 20f, y + 31f, Paint(labelLeft).apply { color = Color.parseColor("#735D66"); textSize = 20f; typeface = Typeface.DEFAULT_BOLD })

        y += tableHeaderH

        // Services Rows
        val linePaint = Paint().apply { color = Color.parseColor("#F2EAED"); strokeWidth = 2f }
        val pricePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = plum
            textSize = 23f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.LEFT
        }
        measuredItems.forEachIndexed { idx, (item, lines) ->
            val rowH = 38f + lines.size * 32f
            lines.forEachIndexed { lIdx, line ->
                c.drawText(line, rightEdge - 16f, y + 32f + lIdx * 32f, itemPaint)
            }
            c.drawText(formatMoney(item.lineTotal), leftEdge + 16f, y + 32f, pricePaint)
            y += rowH
            if (idx < measuredItems.lastIndex) {
                c.drawLine(contentX + 12f, y - 6f, contentX + contentW - 12f, y - 6f, linePaint)
            }
        }

        // Rounded Totals Summary Box
        y += 18f
        val totRect = RectF(contentX, y, contentX + contentW, y + totalsBoxH)
        c.drawRoundRect(totRect, 22f, 22f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FDF6F8") })
        c.drawRoundRect(totRect, 22f, 22f, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = Color.parseColor("#F4D8E2"); strokeWidth = 2f })

        var ty = y + 42f
        val tRight = contentX + contentW - 24f
        val tLeft = contentX + 24f

        fun drawSumRow(lbl: String, value: String, bold: Boolean, size: Float, lblCol: Int, valCol: Int) {
            val tf = Typeface.create(Typeface.DEFAULT, if (bold) Typeface.BOLD else Typeface.NORMAL)
            c.drawText(lbl, tRight, ty, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = lblCol; textSize = size; typeface = tf; textAlign = Paint.Align.RIGHT })
            c.drawText(value, tLeft, ty, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = valCol; textSize = size; typeface = tf; textAlign = Paint.Align.LEFT })
            ty += 42f
        }

        if (hasSubOrDisc) {
            drawSumRow("المجموع", formatMoney(invoice.subtotal), false, 21f, muted, softText)
            val discLabel = if (invoice.promoName.isNotBlank()) {
                val pctStr = if (invoice.promoPercent > 0) " ${invoice.promoPercent.toInt()}%" else ""
                "الخصم (${invoice.promoName}$pctStr)"
            } else "الخصم"
            drawSumRow(discLabel, "- ${formatMoney(invoice.discount)}", true, 21f, plum, rose)
            c.drawLine(contentX + 24f, ty - 24f, contentX + contentW - 24f, ty - 24f, Paint().apply { color = Color.parseColor("#EBD2DC"); strokeWidth = 2f })
            ty += 8f
        }

        drawSumRow("الإجمالي النهائي", formatMoney(invoice.total), true, 27f, plum, plum)
        drawSumRow("المدفوع", formatMoney(invoice.paidAmount), true, 23f, emerald, emerald)
        drawSumRow("طريقة الدفع", paymentSummaryText, false, 21f, muted, plum)
        if (invoice.remainingAmount > 0.01) {
            drawSumRow("المتبقي", formatMoney(invoice.remainingAmount), true, 23f, rose, rose)
        }

        y += totalsBoxH

        if (invoice.notes.isNotBlank()) {
            y += 36f
            c.drawText("ملاحظة: ${invoice.notes}", width / 2f, y, Paint(addrPaint).apply { color = softText })
        }

        if (promoLines.isNotEmpty()) {
            y += 24f
            val pBoxH = 26f + promoLines.size * 30f
            val pRect = RectF(contentX, y, contentX + contentW, y + pBoxH)
            c.drawRoundRect(pRect, 16f, 16f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FDF2F6") })
            c.drawRoundRect(pRect, 16f, 16f, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = peony; strokeWidth = 2f })
            promoLines.forEachIndexed { i, line ->
                c.drawText(line, width / 2f, y + 32f + i * 30f, promoPaint)
            }
            y += pBoxH + 8f
        }

        y += 34f
        footerLines.forEachIndexed { i, line ->
            c.drawText(line, width / 2f, y + i * 28f, Paint(addrPaint).apply { color = Color.parseColor("#8A767E"); typeface = Typeface.DEFAULT_BOLD })
        }

        c.restore()

        // Crisp card outer border
        c.drawRoundRect(cardRect, 30f, 30f, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = border; strokeWidth = 2f })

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
