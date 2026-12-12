package com.compensarodar.companion.parser

import com.compensarodar.companion.model.FieldConfidence
import com.compensarodar.companion.model.ParsedOffer
import com.compensarodar.companion.model.ReviewField
import java.text.Normalizer
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Parser tolerante a múltiplos layouts para texto OCR de ofertas de corrida no Brasil.
 * - Não fixa coordenadas de tela.
 * - Separa rigorosamente distância/tempo até embarque, viagem e total.
 * - Nunca inventa valores ausentes e atribui nível de confiança por campo.
 */
object OfferTextParser {

    private enum class MetricRole {
        PICKUP,
        TRIP,
        TOTAL,
        UNKNOWN
    }

    private data class CurrencyMatch(
        val value: Double,
        val isSurgeAddon: Boolean,
        val startIndex: Int,
        val endIndex: Int
    )

    private data class MetricMatch(
        val value: Double,
        val context: String,
        val role: MetricRole,
        val startIndex: Int
    )

    private val diacriticsRegex = Regex("\\p{InCombiningDiacriticalMarks}+")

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
        """\b(uber\s*x|uber\s*moto|uber\s*flash|uber\s*bag|comfort|black|flash|99\s*pop|99\s*plus|99\s*moto|99\s*entrega|indrive|embarque|passageiro|aceitar|nova\s+corrida|viagem)\b""",
        RegexOption.IGNORE_CASE
    )

    private val totalRoleRegex = Regex("""\b(distancia\s+total|tempo\s+total|total)\b""")
    private val pickupRoleRegex = Regex("""\b(embarque|retirada|ate\s+voce|ate\s+o?\s*passageiro|coleta|buscar|de\s+distancia)\b""")
    private val tripRoleRegex = Regex("""\b(viagem|corrida|destino|entrega|percurso|trajeto)\b""")

    private val dynamicHintRegex = Regex("""(din[aâ]mic[oa]|alta\s+demanda|turbo|\+\s*R\$\s*\d+(?:[.,]\d{1,2})?)""", RegexOption.IGNORE_CASE)
    private val ratingHintRegex = Regex("""(?:★|nota|estrelas?)\s*([1-5][.,]\d{1,2})""", RegexOption.IGNORE_CASE)

    fun parse(rawText: String, capturedAtMs: Long = System.currentTimeMillis()): ParsedOffer {
        if (rawText.isBlank()) {
            return emptyOffer(capturedAtMs)
        }

        val normalizedLines = rawText
            .replace('\r', '\n')
            .split('\n')
            .map { it.trim().replace(Regex("""\s+"""), " ") }
            .filter { it.isNotEmpty() }

        val fullText = normalizedLines.joinToString("\n")
        val reviewFields = mutableSetOf<ReviewField>()
        val confidence = mutableMapOf(
            ReviewField.FARE to FieldConfidence.MISSING,
            ReviewField.DISTANCE to FieldConfidence.MISSING,
            ReviewField.TIME to FieldConfidence.MISSING,
            ReviewField.PLATFORM to FieldConfidence.MISSING
        )
        val warnings = mutableListOf<String>()
        val hints = mutableListOf<String>()

        // 1. Plataforma
        val platformResult = detectPlatform(fullText)
        val detectedPlatform = platformResult.first
        if (platformResult.second != null) {
            reviewFields.add(ReviewField.PLATFORM)
            confidence[ReviewField.PLATFORM] = FieldConfidence.LOW
            warnings.add(platformResult.second!!)
        } else if (detectedPlatform == null) {
            reviewFields.add(ReviewField.PLATFORM)
            confidence[ReviewField.PLATFORM] = FieldConfidence.MISSING
        } else {
            confidence[ReviewField.PLATFORM] = FieldConfidence.HIGH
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
                confidence[ReviewField.FARE] = FieldConfidence.MISSING
                null
            }
            primaryCandidates.size == 1 -> {
                confidence[ReviewField.FARE] = FieldConfidence.HIGH
                primaryCandidates.first()
            }
            else -> {
                reviewFields.add(ReviewField.FARE)
                confidence[ReviewField.FARE] = FieldConfidence.MEDIUM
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
            0 -> {
                reviewFields.add(ReviewField.TIME)
                confidence[ReviewField.TIME] = FieldConfidence.MISSING
            }
            1 -> {
                val single = times.first()
                if (single.role == MetricRole.PICKUP) {
                    pickupTimeMin = single.value.roundToInt()
                    reviewFields.add(ReviewField.TIME)
                    confidence[ReviewField.TIME] = FieldConfidence.LOW
                    warnings.add("Somente tempo até o embarque reconhecido; informe o tempo da viagem.")
                } else {
                    tripTimeMin = single.value.roundToInt()
                    confidence[ReviewField.TIME] = if (single.role == MetricRole.TRIP || single.role == MetricRole.TOTAL) {
                        FieldConfidence.HIGH
                    } else {
                        FieldConfidence.MEDIUM
                    }
                }
            }
            else -> {
                val pickupTagged = times.firstOrNull { it.role == MetricRole.PICKUP }
                val tripTagged = times.firstOrNull { it.role == MetricRole.TRIP }
                val totalTagged = times.firstOrNull { it.role == MetricRole.TOTAL }

                if (pickupTagged != null && tripTagged != null && pickupTagged != tripTagged) {
                    pickupTimeMin = pickupTagged.value.roundToInt()
                    tripTimeMin = tripTagged.value.roundToInt()
                    confidence[ReviewField.TIME] = FieldConfidence.HIGH
                } else if (pickupTagged != null && totalTagged != null && totalTagged.value > pickupTagged.value) {
                    pickupTimeMin = pickupTagged.value.roundToInt()
                    tripTimeMin = (totalTagged.value - pickupTagged.value).roundToInt()
                    confidence[ReviewField.TIME] = FieldConfidence.HIGH
                } else if (times.size == 2) {
                    // Respeita rótulos quando apenas um estiver explícito
                    if (times[0].role == MetricRole.TRIP && times[1].role != MetricRole.TRIP) {
                        tripTimeMin = times[0].value.roundToInt()
                        pickupTimeMin = times[1].value.roundToInt()
                    } else {
                        pickupTimeMin = times[0].value.roundToInt()
                        tripTimeMin = times[1].value.roundToInt()
                    }
                    confidence[ReviewField.TIME] = if (pickupTagged != null || tripTagged != null) {
                        FieldConfidence.HIGH
                    } else {
                        FieldConfidence.MEDIUM
                    }
                } else {
                    pickupTimeMin = times[0].value.roundToInt()
                    tripTimeMin = times[1].value.roundToInt()
                    reviewFields.add(ReviewField.TIME)
                    confidence[ReviewField.TIME] = FieldConfidence.LOW
                    warnings.add("Múltiplos tempos reconhecidos; confira embarque e viagem.")
                }
            }
        }

        // 4. Distâncias (km e metros) com separação estrita entre Embarque, Viagem e Total
        val distances = extractDistances(textWithoutTimes, warnings)
        var pickupDistanceKm: Double? = null
        var tripDistanceKm: Double? = null
        var totalDistanceKm: Double? = null

        when (distances.size) {
            0 -> {
                reviewFields.add(ReviewField.DISTANCE)
                confidence[ReviewField.DISTANCE] = FieldConfidence.MISSING
            }
            1 -> {
                val single = distances.first()
                if (single.role == MetricRole.PICKUP) {
                    pickupDistanceKm = round2(single.value)
                    reviewFields.add(ReviewField.DISTANCE)
                    confidence[ReviewField.DISTANCE] = FieldConfidence.LOW
                    warnings.add("Somente distância até o embarque reconhecida; informe a distância da viagem.")
                } else {
                    tripDistanceKm = round2(single.value)
                    totalDistanceKm = tripDistanceKm
                    confidence[ReviewField.DISTANCE] = if (single.role == MetricRole.TRIP || single.role == MetricRole.TOTAL) {
                        FieldConfidence.HIGH
                    } else {
                        FieldConfidence.MEDIUM
                    }
                }
            }
            else -> {
                val pickupTagged = distances.firstOrNull { it.role == MetricRole.PICKUP }
                val tripTagged = distances.firstOrNull { it.role == MetricRole.TRIP }
                val totalTagged = distances.firstOrNull { it.role == MetricRole.TOTAL }

                if (pickupTagged != null && tripTagged != null && pickupTagged != tripTagged) {
                    pickupDistanceKm = round2(pickupTagged.value)
                    tripDistanceKm = round2(tripTagged.value)
                    totalDistanceKm = round2(pickupDistanceKm + tripDistanceKm)
                    confidence[ReviewField.DISTANCE] = FieldConfidence.HIGH
                } else if (pickupTagged != null && totalTagged != null && totalTagged.value > pickupTagged.value) {
                    // Nunca mistura distância total com distância da viagem: deriva viagem = total - embarque
                    pickupDistanceKm = round2(pickupTagged.value)
                    totalDistanceKm = round2(totalTagged.value)
                    tripDistanceKm = round2(totalDistanceKm - pickupDistanceKm)
                    confidence[ReviewField.DISTANCE] = FieldConfidence.HIGH
                } else if (distances.size == 2) {
                    if (distances[0].role == MetricRole.TRIP && distances[1].role != MetricRole.TRIP) {
                        tripDistanceKm = round2(distances[0].value)
                        pickupDistanceKm = round2(distances[1].value)
                    } else {
                        pickupDistanceKm = round2(distances[0].value)
                        tripDistanceKm = round2(distances[1].value)
                    }
                    totalDistanceKm = round2((pickupDistanceKm ?: 0.0) + (tripDistanceKm ?: 0.0))
                    confidence[ReviewField.DISTANCE] = if (pickupTagged != null || tripTagged != null) {
                        FieldConfidence.HIGH
                    } else {
                        FieldConfidence.MEDIUM
                    }
                } else {
                    pickupDistanceKm = round2(distances[0].value)
                    tripDistanceKm = round2(distances[1].value)
                    totalDistanceKm = round2(pickupDistanceKm + tripDistanceKm)
                    reviewFields.add(ReviewField.DISTANCE)
                    confidence[ReviewField.DISTANCE] = FieldConfidence.LOW
                    warnings.add("Múltiplas distâncias reconhecidas; confira embarque e viagem.")
                }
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
            totalDistanceKm = totalDistanceKm,
            pickupTimeMin = pickupTimeMin,
            tripTimeMin = tripTimeMin,
            isLikelyOffer = isLikelyOffer,
            fieldsNeedingReview = reviewFields.toSet(),
            fieldConfidence = confidence.toMap(),
            warnings = warnings.distinct(),
            additionalHints = hints.distinct().take(3),
            fingerprint = fingerprint,
            capturedAtMs = capturedAtMs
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
            val ctxBeforeSameLine = stripAccents(text.substring(safeCtxStart, ctxEnd))
            val tailLower = stripAccents(tailSameLine)
            val isSurgeAddon = prefixSign == "+" ||
                ctxBeforeSameLine.contains("adicional") ||
                ctxBeforeSameLine.contains("bonus") ||
                ctxBeforeSameLine.contains("dinam") ||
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
                val ctx = sameLineContext(text, m.range)
                matches.add(MetricMatch(totalMin.toDouble(), ctx, classifyRole(ctx), m.range.first))
                occupiedRanges.add(m.range)
            } else {
                warnings.add("Tempo fora da faixa esperada ignorado.")
            }
        }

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
            val ctx = sameLineContext(textWithoutCompound, m.range)
            matches.add(MetricMatch(parsed, ctx, classifyRole(ctx), m.range.first))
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
            val ctx = sameLineContext(text, m.range)
            matches.add(MetricMatch(km, ctx, classifyRole(ctx), m.range.first))
        }
        return matches
    }

    private fun classifyRole(normalizedContext: String): MetricRole {
        return when {
            totalRoleRegex.containsMatchIn(normalizedContext) -> MetricRole.TOTAL
            pickupRoleRegex.containsMatchIn(normalizedContext) -> MetricRole.PICKUP
            tripRoleRegex.containsMatchIn(normalizedContext) -> MetricRole.TRIP
            else -> MetricRole.UNKNOWN
        }
    }

    private fun detectPlatform(text: String): Pair<String?, String?> {
        val hits = linkedSetOf<String>()
        if (Regex("""\buber\b|uber\s*x|uber\s*moto|uber\s*flash|uber\s*bag|\bcomfort\b""", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            hits.add("Uber")
        }
        if (Regex("""\b99\b|99\s*pop|99\s*plus|99\s*moto|99\s*entrega""", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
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

    internal fun parseFlexibleNumber(raw: String): Double? {
        val clean = raw.trim().replace(" ", "")
        if (clean.isEmpty()) return null

        val hasComma = clean.contains(',')
        val hasDot = clean.contains('.')

        val normalized = when {
            hasComma && hasDot -> {
                if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
                    clean.replace(".", "").replace(",", ".")
                } else {
                    clean.replace(",", "")
                }
            }
            hasComma -> clean.replace(",", ".")
            else -> {
                if (Regex("""^\d{1,3}(?:\.\d{3})+$""").matches(clean)) {
                    clean.replace(".", "")
                } else {
                    clean
                }
            }
        }
        return normalized.toDoubleOrNull()?.takeIf { it.isFinite() }
    }

    private fun stripAccents(input: String): String {
        val norm = Normalizer.normalize(input, Normalizer.Form.NFD)
        return diacriticsRegex.replace(norm, "").lowercase(Locale.ROOT)
    }

    /**
     * Extrai o contexto da mesma linha do token (evitando que rótulo da linha vizinha
     * contamine o papel semântico de embarque vs viagem).
     */
    private fun sameLineContext(text: String, range: IntRange): String {
        val lineStart = if (range.first <= 0) 0 else text.lastIndexOf('\n', range.first - 1).let { if (it < 0) 0 else it + 1 }
        val lineEnd = text.indexOf('\n', range.last + 1).let { if (it < 0) text.length else it }
        val start = maxOf(lineStart, range.first - 32)
        val end = minOf(lineEnd, range.last + 32)
        return stripAccents(text.substring(start, end))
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

    private fun emptyOffer(capturedAtMs: Long): ParsedOffer = ParsedOffer(
        platform = null,
        fareBrl = null,
        pickupDistanceKm = null,
        tripDistanceKm = null,
        totalDistanceKm = null,
        pickupTimeMin = null,
        tripTimeMin = null,
        isLikelyOffer = false,
        fieldsNeedingReview = setOf(ReviewField.FARE, ReviewField.DISTANCE, ReviewField.TIME, ReviewField.PLATFORM),
        fieldConfidence = mapOf(
            ReviewField.FARE to FieldConfidence.MISSING,
            ReviewField.DISTANCE to FieldConfidence.MISSING,
            ReviewField.TIME to FieldConfidence.MISSING,
            ReviewField.PLATFORM to FieldConfidence.MISSING
        ),
        warnings = emptyList(),
        additionalHints = emptyList(),
        fingerprint = "-|-|-|-|-|-",
        capturedAtMs = capturedAtMs
    )
}
