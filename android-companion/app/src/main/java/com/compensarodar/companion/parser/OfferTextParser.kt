package com.compensarodar.companion.parser

import com.compensarodar.companion.model.ParsedOffer
import com.compensarodar.companion.model.ReviewField
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Parser tolerante a múltiplos layouts para texto OCR de ofertas de corrida no Brasil.
 * Não fixa coordenadas de tela e nunca inventa valores ausentes.
 */
object OfferTextParser {

    private data class CurrencyMatch(
        val value: Double,
        val isSurgeAddon: Boolean,
        val startIndex: Int,
        val endIndex: Int
    )

    private data class MetricMatch(
        val value: Double,
        val context: String,
        val startIndex: Int
    )

    private val currencyRegex = Regex(
        """([+-])?[ \t]*(?:R[ \t]*\$|RS)[ \t]*([+-]?[ \t]*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)""",
        RegexOption.IGNORE_CASE
    )

    private val rateSuffixRegex = Regex("""^\s*(?:/\s*(?:km|h|hr|hora|min)|por\s+(?:km|hora))""", RegexOption.IGNORE_CASE)

    private val hoursMinsRegex = Regex(
        """(\d+)\s*(?:h|hr|hrs|horas?)\s*(?:(\d{1,2})\s*(?:min|mins|minutos?|m(?![a-zA-Z0-9]))|(\d{1,2})(?![a-zA-Z0-9.,]|\s*(?:km|quil[oô]metros?|metros?|m\b|r\$|rs\b)))?""",
        RegexOption.IGNORE_CASE
    )

    private val minutesOnlyRegex = Regex(
        """(-?\d+(?:[.,]\d+)?)\s*(?:min|mins|minutos?)\b""",
        RegexOption.IGNORE_CASE
    )

    private val distanceRegex = Regex(
        """(-?\d+(?:[.,]\d+)?)\s*(km|quil[oô]metros?|metros?|m(?![a-zA-Z0-9]))""",
        RegexOption.IGNORE_CASE
    )

    private val offerKeywordRegex = Regex(
        """\b(uber\s*x|comfort|black|flash|99\s*pop|99\s*moto|indrive|embarque|passageiro|aceitar|nova\s+corrida|viagem)\b""",
        RegexOption.IGNORE_CASE
    )

    private val dynamicHintRegex = Regex("""(din[aâ]mic[oa]|alta\s+demanda|turbo|\+\s*R\$\s*\d+(?:[.,]\d{1,2})?)""", RegexOption.IGNORE_CASE)
    private val ratingHintRegex = Regex("""(?:★|nota|estrelas?)\s*([1-5][.,]\d{1,2})""", RegexOption.IGNORE_CASE)

    fun parse(rawText: String): ParsedOffer {
        if (rawText.isBlank()) {
            return emptyOffer()
        }

        val normalizedLines = rawText
            .replace('\r', '\n')
            .split('\n')
            .map { it.trim().replace(Regex("""\s+"""), " ") }
            .filter { it.isNotEmpty() }

        val fullText = normalizedLines.joinToString("\n")
        val reviewFields = mutableSetOf<ReviewField>()
        val warnings = mutableListOf<String>()
        val hints = mutableListOf<String>()

        // 1. Plataforma
        val platformResult = detectPlatform(fullText)
        val detectedPlatform = platformResult.first
        if (platformResult.second != null) {
            reviewFields.add(ReviewField.PLATFORM)
            warnings.add(platformResult.second!!)
        } else if (detectedPlatform == null) {
            reviewFields.add(ReviewField.PLATFORM)
        }

        // 2. Valor monetário principal (filtra taxas unitárias R$/km, R$/h e bônus "+ R$")
        val currencyMatches = extractCurrencies(fullText, warnings)
        val primaryCandidates = currencyMatches.filter { !it.isSurgeAddon }.map { it.value }.distinct()
        val addonCandidates = currencyMatches.filter { it.isSurgeAddon }.map { it.value }

        val fareBrl: Double? = when {
            primaryCandidates.isEmpty() -> {
                if (addonCandidates.isNotEmpty()) {
                    warnings.add("Apenas valor adicional (+ R$) encontrado; confira o valor total.")
                }
                reviewFields.add(ReviewField.FARE)
                null
            }
            primaryCandidates.size == 1 -> primaryCandidates.first()
            else -> {
                reviewFields.add(ReviewField.FARE)
                warnings.add("Múltiplos valores encontrados na tela; confira o valor principal.")
                primaryCandidates.maxOrNull()
            }
        }

        // 3. Tempo (extraído antes da distância para evitar confundir "1h 15m" com "15 m")
        val timeExtraction = extractTimes(fullText, warnings)
        val times = timeExtraction.first
        val textWithoutTimes = timeExtraction.second
        var pickupTimeMin: Int? = null
        var tripTimeMin: Int? = null

        when (times.size) {
            0 -> reviewFields.add(ReviewField.TIME)
            1 -> {
                val single = times.first()
                if (single.context.contains("embarque") || single.context.contains("at[eé] voc") || single.context.contains("retirada")) {
                    pickupTimeMin = single.value.roundToInt()
                    reviewFields.add(ReviewField.TIME)
                    warnings.add("Somente tempo até o embarque reconhecido; informe o tempo da viagem.")
                } else {
                    tripTimeMin = single.value.roundToInt()
                }
            }
            2 -> {
                pickupTimeMin = times[0].value.roundToInt()
                tripTimeMin = times[1].value.roundToInt()
            }
            else -> {
                pickupTimeMin = times[0].value.roundToInt()
                tripTimeMin = times[1].value.roundToInt()
                reviewFields.add(ReviewField.TIME)
                warnings.add("Múltiplos tempos reconhecidos; confira embarque e viagem.")
            }
        }

        // 4. Distâncias (km e metros)
        val distances = extractDistances(textWithoutTimes, warnings)
        var pickupDistanceKm: Double? = null
        var tripDistanceKm: Double? = null

        when (distances.size) {
            0 -> reviewFields.add(ReviewField.DISTANCE)
            1 -> {
                val single = distances.first()
                if (single.context.contains("embarque") || single.context.contains("at[eé] voc") || single.context.contains("retirada")) {
                    pickupDistanceKm = round2(single.value)
                    reviewFields.add(ReviewField.DISTANCE)
                    warnings.add("Somente distância até o embarque reconhecida; informe a distância da viagem.")
                } else {
                    tripDistanceKm = round2(single.value)
                }
            }
            2 -> {
                pickupDistanceKm = round2(distances[0].value)
                tripDistanceKm = round2(distances[1].value)
            }
            else -> {
                pickupDistanceKm = round2(distances[0].value)
                tripDistanceKm = round2(distances[1].value)
                reviewFields.add(ReviewField.DISTANCE)
                warnings.add("Múltiplas distâncias reconhecidas; confira embarque e viagem.")
            }
        }

        // 5. Dicas adicionais opcionais
        dynamicHintRegex.find(fullText)?.let {
            hints.add("Adicional/dinâmico: ${it.value.trim()}")
        }
        ratingHintRegex.find(fullText)?.let {
            hints.add("Passageiro: nota ${it.groupValues[1].replace('.', ',')}")
        }

        val hasDistance = pickupDistanceKm != null || tripDistanceKm != null
        val hasTime = pickupTimeMin != null || tripTimeMin != null
        val hasKeyword = offerKeywordRegex.containsMatchIn(fullText)
        val isLikelyOffer = fareBrl != null && fareBrl > 0.0 && (hasDistance || hasTime || hasKeyword)

        if (isLikelyOffer && (!hasDistance || !hasTime)) {
            warnings.add("Alguns campos não foram reconhecidos no OCR e exigem conferência manual.")
        }

        val fingerprint = buildFingerprint(
            platform = detectedPlatform,
            fareBrl = fareBrl,
            pickupDistanceKm = pickupDistanceKm,
            tripDistanceKm = tripDistanceKm,
            pickupTimeMin = pickupTimeMin,
            tripTimeMin = tripTimeMin
        )

        return ParsedOffer(
            platform = detectedPlatform,
            fareBrl = fareBrl,
            pickupDistanceKm = pickupDistanceKm,
            tripDistanceKm = tripDistanceKm,
            pickupTimeMin = pickupTimeMin,
            tripTimeMin = tripTimeMin,
            isLikelyOffer = isLikelyOffer,
            fieldsNeedingReview = reviewFields.toSet(),
            warnings = warnings.distinct(),
            additionalHints = hints.distinct().take(3),
            fingerprint = fingerprint
        )
    }

    private fun extractCurrencies(text: String, warnings: MutableList<String>): List<CurrencyMatch> {
        val found = mutableListOf<CurrencyMatch>()
        for (match in currencyRegex.findAll(text)) {
            val prefixSign = match.groupValues[1].trim()
            val numStr = match.groupValues[2].trim()
            val ctxEnd = match.range.first
            val lineStart = if (ctxEnd <= 0) 0 else text.lastIndexOf('\n', ctxEnd - 1).let { if (it < 0) 0 else it + 1 }
            val safeCtxStart = minOf(ctxEnd, maxOf(lineStart, ctxEnd - 14))
            val tailStart = minOf(text.length, match.range.last + 1)
            val lineEnd = if (tailStart >= text.length) text.length else text.indexOf('\n', tailStart).let { if (it < 0) text.length else it }
            val tailEnd = maxOf(tailStart, minOf(lineEnd, tailStart + 15))
            val tailSameLine = text.substring(tailStart, tailEnd)
            if (rateSuffixRegex.containsMatchIn(tailSameLine)) {
                continue
            }
            if (numStr.startsWith("-") || prefixSign == "-") {
                warnings.add("Valor negativo ignorado durante o reconhecimento.")
                continue
            }
            val parsed = parseFlexibleNumber(numStr)
            if (parsed == null || parsed <= 0.0 || parsed > 10_000.0) {
                warnings.add("Valor monetário inválido ignorado no OCR.")
                continue
            }
            val ctxBeforeSameLine = text.substring(safeCtxStart, ctxEnd).lowercase(Locale.ROOT)
            val tailLower = tailSameLine.lowercase(Locale.ROOT)
            val isSurgeAddon = prefixSign == "+" ||
                ctxBeforeSameLine.contains("adicional") ||
                ctxBeforeSameLine.contains("bônus") ||
                ctxBeforeSameLine.contains("bonus") ||
                ctxBeforeSameLine.contains("dinâm") ||
                ctxBeforeSameLine.contains("dinam") ||
                tailLower.contains("dinâm") ||
                tailLower.contains("dinam")
            found.add(
                CurrencyMatch(
                    value = round2(parsed),
                    isSurgeAddon = isSurgeAddon,
                    startIndex = match.range.first,
                    endIndex = match.range.last
                )
            )
        }
        return found
    }

    private fun extractTimes(text: String, warnings: MutableList<String>): Pair<List<MetricMatch>, String> {
        val matches = mutableListOf<MetricMatch>()
        val occupiedRanges = mutableListOf<IntRange>()

        for (m in hoursMinsRegex.findAll(text)) {
            val hours = m.groupValues[1].toIntOrNull() ?: continue
            val rawMins = m.groupValues[2].ifEmpty { m.groupValues[3] }
            val mins = if (rawMins.isNotEmpty()) rawMins.toIntOrNull() ?: 0 else 0
            val totalMin = hours * 60 + mins
            if (totalMin in 1..600) {
                val ctx = surroundingLowerContext(text, m.range)
                matches.add(MetricMatch(totalMin.toDouble(), ctx, m.range.first))
                occupiedRanges.add(m.range)
            } else {
                warnings.add("Tempo fora da faixa esperada ignorado.")
            }
        }

        // Remove faixas de "Xh Ym" para evitar dupla leitura ou colisão com metros ("1h 15m")
        val maskedBuilder = StringBuilder(text)
        for (range in occupiedRanges) {
            for (i in range) {
                maskedBuilder.setCharAt(i, ' ')
            }
        }
        val textWithoutCompound = maskedBuilder.toString()

        for (m in minutesOnlyRegex.findAll(textWithoutCompound)) {
            val parsed = parseFlexibleNumber(m.groupValues[1])
            if (parsed == null || parsed <= 0.0 || parsed > 600.0) {
                warnings.add("Tempo em minutos inválido ou negativo ignorado.")
                continue
            }
            val ctx = surroundingLowerContext(textWithoutCompound, m.range)
            matches.add(MetricMatch(parsed, ctx, m.range.first))
            for (i in m.range) {
                maskedBuilder.setCharAt(i, ' ')
            }
        }

        matches.sortBy { it.startIndex }
        return matches to maskedBuilder.toString()
    }

    private fun extractDistances(text: String, warnings: MutableList<String>): List<MetricMatch> {
        val matches = mutableListOf<MetricMatch>()
        for (m in distanceRegex.findAll(text)) {
            val rawNum = m.groupValues[1]
            val unit = m.groupValues[2].lowercase(Locale.ROOT)
            val parsed = parseFlexibleNumber(rawNum)
            if (parsed == null || parsed <= 0.0) {
                warnings.add("Distância inválida ou negativa ignorada.")
                continue
            }
            val km = if (unit == "m" || unit.startsWith("metro")) {
                parsed / 1000.0
            } else {
                parsed
            }
            if (km > 1000.0 || km <= 0.0) {
                warnings.add("Distância fora da faixa realista ignorada.")
                continue
            }
            val ctx = surroundingLowerContext(text, m.range)
            matches.add(MetricMatch(km, ctx, m.range.first))
        }
        return matches
    }

    private fun detectPlatform(text: String): Pair<String?, String?> {
        val hits = linkedSetOf<String>()
        if (Regex("""\buber\b|uber\s*x|\bcomfort\b""", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            hits.add("Uber")
        }
        if (Regex("""\b99\b|99\s*pop|99\s*plus""", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            hits.add("99")
        }
        if (Regex("""\bindrive\b|in\s*drive""", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            hits.add("InDrive")
        }
        if (Regex("""\bparticular\b""", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            hits.add("Particular")
        }

        return when {
            hits.size == 1 -> hits.first() to null
            hits.size > 1 -> hits.first() to "Mais de uma plataforma citada na tela; confirme o aplicativo correto."
            else -> null to null
        }
    }

    /**
     * Aceita vírgula decimal PT-BR, ponto decimal e separador de milhar simples (ex.: 1.250,50).
     */
    internal fun parseFlexibleNumber(raw: String): Double? {
        val clean = raw.trim().replace(" ", "")
        if (clean.isEmpty()) return null

        val hasComma = clean.contains(',')
        val hasDot = clean.contains('.')

        val normalized = when {
            hasComma && hasDot -> {
                // Ex: 1.250,50 -> remove ponto de milhar e troca vírgula por ponto
                if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
                    clean.replace(".", "").replace(",", ".")
                } else {
                    clean.replace(",", "")
                }
            }
            hasComma -> clean.replace(",", ".")
            else -> {
                // Evita tratar 1.250 como milhar caso tenha 3 dígitos e venha após R$ sem centavos? Em corridas, R$ 1.250 raramente ocorre sem vírgula, mantemos decimal padrão se <= 2 dígitos, milhar se padrão \d{1,3}\.\d{3}
                if (Regex("""^\d{1,3}(?:\.\d{3})+$""").matches(clean)) {
                    clean.replace(".", "")
                } else {
                    clean
                }
            }
        }
        return normalized.toDoubleOrNull()?.takeIf { it.isFinite() }
    }

    private fun surroundingLowerContext(text: String, range: IntRange): String {
        val start = maxOf(0, range.first - 24)
        val end = minOf(text.length, range.last + 25)
        return text.substring(start, end).lowercase(Locale.ROOT)
    }

    private fun round2(value: Double): Double = kotlin.math.round(value * 100.0) / 100.0

    private fun buildFingerprint(
        platform: String?,
        fareBrl: Double?,
        pickupDistanceKm: Double?,
        tripDistanceKm: Double?,
        pickupTimeMin: Int?,
        tripTimeMin: Int?
    ): String {
        return listOf(
            platform ?: "-",
            fareBrl?.let { String.format(Locale.US, "%.2f", it) } ?: "-",
            pickupDistanceKm?.let { String.format(Locale.US, "%.2f", it) } ?: "-",
            tripDistanceKm?.let { String.format(Locale.US, "%.2f", it) } ?: "-",
            pickupTimeMin?.toString() ?: "-",
            tripTimeMin?.toString() ?: "-"
        ).joinToString("|")
    }

    private fun emptyOffer(): ParsedOffer = ParsedOffer(
        platform = null,
        fareBrl = null,
        pickupDistanceKm = null,
        tripDistanceKm = null,
        pickupTimeMin = null,
        tripTimeMin = null,
        isLikelyOffer = false,
        fieldsNeedingReview = setOf(ReviewField.FARE, ReviewField.DISTANCE, ReviewField.TIME, ReviewField.PLATFORM),
        warnings = emptyList(),
        additionalHints = emptyList(),
        fingerprint = "-|-|-|-|-|-"
    )
}
