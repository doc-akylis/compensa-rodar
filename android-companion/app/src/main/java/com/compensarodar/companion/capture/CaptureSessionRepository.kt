package com.compensarodar.companion.capture

import com.compensarodar.companion.model.CaptureUiState
import com.compensarodar.companion.model.ParsedOffer
import com.compensarodar.companion.parser.OfferDeduplicator
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Estado em memória da sessão de captura e da última oferta aguardando conferência.
 * Não persiste histórico de capturas em disco.
 */
object CaptureSessionRepository {

    private val deduplicator = OfferDeduplicator()
    private val _state = MutableStateFlow(CaptureUiState())
    val state: StateFlow<CaptureUiState> = _state.asStateFlow()

    fun setPermissionPending(pending: Boolean) {
        _state.update { it.copy(permissionPending = pending) }
    }

    fun setScanIntervalMs(intervalMs: Long) {
        val clamped = intervalMs.coerceIn(1000L, 10_000L)
        _state.update { it.copy(scanIntervalMs = clamped) }
    }

    fun onSessionStarted(intervalMs: Long) {
        deduplicator.reset()
        _state.update {
            it.copy(
                isCapturing = true,
                permissionPending = false,
                scanIntervalMs = intervalMs.coerceIn(1000L, 10_000L),
                statusMessage = "Captura ativa. Alterne para o app de corridas quando aparecer uma oferta."
            )
        }
    }

    fun onSessionStopped(reason: String) {
        _state.update {
            it.copy(
                isCapturing = false,
                permissionPending = false,
                statusMessage = reason
            )
        }
    }

    fun onStatusUpdate(message: String) {
        _state.update { it.copy(statusMessage = message) }
    }

    fun onOfferRecognized(offer: ParsedOffer): Boolean {
        if (!deduplicator.shouldEmit(offer)) {
            return false
        }
        _state.update {
            it.copy(
                currentOffer = offer,
                lastDetectedAtMs = System.currentTimeMillis(),
                statusMessage = "Nova oferta identificada. Confira os campos antes de calcular no Compensa Rodar?."
            )
        }
        return true
    }

    fun submitSimulatedOfferForDemo(offer: ParsedOffer): Boolean {
        // Demonstração usa o mesmo fluxo real do parser + deduplicador, sem atalhos no cálculo
        deduplicator.reset()
        return onOfferRecognized(offer)
    }

    fun ignoreCurrentOffer() {
        val current = _state.value.currentOffer
        if (current != null) {
            deduplicator.markIgnored(current.fingerprint)
        }
        _state.update {
            it.copy(
                currentOffer = null,
                statusMessage = if (it.isCapturing) {
                    "Oferta ignorada. Aguardando a próxima oferta na tela."
                } else {
                    "Oferta descartada."
                }
            )
        }
    }

    fun clearCurrentOfferAfterHandoff() {
        _state.update {
            it.copy(
                currentOffer = null,
                statusMessage = if (it.isCapturing) {
                    "Oferta enviada ao simulador. Captura continua ativa até você parar."
                } else {
                    "Oferta encaminhada ao simulador Compensa Rodar?."
                }
            )
        }
    }
}
