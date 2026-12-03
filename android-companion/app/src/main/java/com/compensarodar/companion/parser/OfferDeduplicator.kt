package com.compensarodar.companion.parser

import com.compensarodar.companion.model.ParsedOffer

/**
 * Evita disparar notificações ou atualizar repetidamente a conferência para a mesma oferta
 * durante o intervalo de permanência na tela ou após recusa explícita do motorista.
 */
class OfferDeduplicator(
    private val duplicateCooldownMs: Long = 25_000L,
    private val ignoreCooldownMs: Long = 60_000L,
    private val nowMs: () -> Long = { System.currentTimeMillis() }
) {
    private var lastFingerprint: String? = null
    private var lastEmittedAtMs: Long = 0L
    private val ignoredFingerprints = mutableMapOf<String, Long>()

    fun shouldEmit(offer: ParsedOffer): Boolean {
        if (!offer.isLikelyOffer) return false

        val now = nowMs()
        val fp = offer.fingerprint

        val ignoredAt = ignoredFingerprints[fp]
        if (ignoredAt != null) {
            if (now - ignoredAt < ignoreCooldownMs) {
                return false
            }
            ignoredFingerprints.remove(fp)
        }

        if (lastFingerprint == fp && (now - lastEmittedAtMs) < duplicateCooldownMs) {
            return false
        }

        lastFingerprint = fp
        lastEmittedAtMs = now
        return true
    }

    fun markIgnored(fingerprint: String) {
        if (fingerprint.isBlank()) return
        ignoredFingerprints[fingerprint] = nowMs()
        if (lastFingerprint == fingerprint) {
            lastFingerprint = null
            lastEmittedAtMs = 0L
        }
    }

    fun reset() {
        lastFingerprint = null
        lastEmittedAtMs = 0L
        ignoredFingerprints.clear()
    }
}
