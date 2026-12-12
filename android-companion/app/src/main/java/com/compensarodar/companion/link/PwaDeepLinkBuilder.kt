package com.compensarodar.companion.link

import com.compensarodar.companion.model.ConfirmedOffer
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.util.Locale

/**
 * Constrói e valida o deep link seguro para encaminhar ofertas conferidas ao PWA existente.
 * Não executa cálculos financeiros paralelos.
 */
object PwaDeepLinkBuilder {

    const val DEFAULT_BASE_URL = "https://doc-akylis.github.io/compensa-rodar/"
    val SUPPORTED_PLATFORMS = setOf("Uber", "99", "InDrive", "Particular")

    fun buildOfferUrl(
        offer: ConfirmedOffer,
        baseUrl: String = DEFAULT_BASE_URL
    ): Result<String> {
        if (!offer.fareBrl.isFinite() || offer.fareBrl <= 0.0 || offer.fareBrl > 100_000.0) {
            return Result.failure(IllegalArgumentException("Informe um valor de corrida válido maior que zero."))
        }
        val fieldsToValidate = listOfNotNull(
            offer.pickupDistanceKm,
            offer.tripDistanceKm,
            offer.pickupTimeMin?.toDouble(),
            offer.tripTimeMin?.toDouble()
        )
        if (fieldsToValidate.any { !it.isFinite() || it < 0.0 || it > 10_000.0 }) {
            return Result.failure(IllegalArgumentException("Distância e tempo não podem ser negativos ou inválidos."))
        }

        val platform = SUPPORTED_PLATFORMS.firstOrNull {
            it.equals(offer.platform.trim(), ignoreCase = true)
        } ?: "Uber"

        val jsonPayload = serializePayload(offer, platform)
        val encoded = URLEncoder.encode(jsonPayload, StandardCharsets.UTF_8.name())
        val separator = if (baseUrl.contains("?")) "&" else "?"
        return Result.success("$baseUrl${separator}oferta=$encoded")
    }

    private fun serializePayload(offer: ConfirmedOffer, platform: String): String {
        val parts = mutableListOf(
            "\"origem\":\"android_ocr\"",
            "\"conferido\":true",
            "\"plataforma\":\"${escapeJson(platform)}\"",
            "\"valor\":${formatNum(offer.fareBrl)}"
        )

        offer.pickupDistanceKm?.let { parts.add("\"kmEmbarque\":${formatNum(it)}") }
        offer.tripDistanceKm?.let { parts.add("\"kmViagem\":${formatNum(it)}") }
        offer.pickupTimeMin?.let { parts.add("\"tempoEmbarqueMin\":$it") }
        offer.tripTimeMin?.let { parts.add("\"tempoViagemMin\":$it") }
        parts.add("\"capturadoEmMs\":${offer.capturedAtMs}")

        if (offer.pendingFields.isNotEmpty()) {
            val mapped = offer.pendingFields.map { field ->
                when (field) {
                    com.compensarodar.companion.model.ReviewField.FARE -> "\"valor\""
                    com.compensarodar.companion.model.ReviewField.DISTANCE -> "\"distancia\""
                    com.compensarodar.companion.model.ReviewField.TIME -> "\"tempo\""
                    com.compensarodar.companion.model.ReviewField.PLATFORM -> "\"plataforma\""
                }
            }
            parts.add("\"pendencias\":[${mapped.joinToString(",")}]")
        }

        if (offer.hints.isNotEmpty()) {
            val sanitizedHints = offer.hints
                .take(3)
                .map { "\"${escapeJson(it.take(60))}\"" }
            parts.add("\"observacoes\":[${sanitizedHints.joinToString(",")}]")
        }

        return "{${parts.joinToString(",")}}"
    }

    private fun formatNum(value: Double): String =
        String.format(Locale.US, "%.2f", value).trimEnd('0').trimEnd('.')

    private fun escapeJson(text: String): String =
        text.replace("\\", "\\\\")
            .replace("\"", "\\\"")
            .replace("\n", " ")
            .replace("\r", " ")
}
