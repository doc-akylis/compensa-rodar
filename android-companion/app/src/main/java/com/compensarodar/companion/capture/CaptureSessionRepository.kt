package com.compensarodar.companion.capture

import com.compensarodar.companion.model.CaptureHistoryItem
import com.compensarodar.companion.model.CaptureHistoryStatus
import com.compensarodar.companion.model.CaptureUiState
import com.compensarodar.companion.model.ParsedOffer
import com.compensarodar.companion.parser.OfferDeduplicator
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Estado em memória da sessão de captura, erros sanitizados e histórico recente
 * de ofertas detectadas (sem persistir screenshots nem textos brutos de tela).
 */
object CaptureSessionRepository {

    private const val MAX_HISTORY_ITEMS = 15
    private val deduplicator = OfferDeduplicator()
    private val _state = MutableStateFlow(CaptureUiState())
    val state: StateFlow<CaptureUiState> = _state.asStateFlow()

    fun setPermissionPending(pending: Boolean) {
        _state.update { it.copy(permissionPending = pending, lastError = null) }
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
                lastError = null,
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

    fun onCaptureError(sanitizedMessage: String) {
        _state.update {
            it.copy(
                lastError = sanitizedMessage.take(140),
                statusMessage = "Atenção na captura: verifique o aviso abaixo."
            )
        }
    }

    fun clearError() {
        _state.update { it.copy(lastError = null) }
    }

    fun onOfferRecognized(offer: ParsedOffer, nowMs: Long = System.currentTimeMillis()): Boolean {
        if (!deduplicator.shouldEmit(offer)) {
            return false
        }
        val historyItem = CaptureHistoryItem(
            id = "cap_${nowMs}_${offer.fingerprint.hashCode()}",
            detectedAtMs = nowMs,
            offer = offer,
            status = CaptureHistoryStatus.DETECTED
        )
        _state.update { current ->
            val updatedHistory = (listOf(historyItem) + current.captureHistory).take(MAX_HISTORY_ITEMS)
            current.copy(
                currentOffer = offer,
                lastDetectedAtMs = nowMs,
                lastError = null,
                captureHistory = updatedHistory,
                statusMessage = "Nova oferta identificada. Confira os campos antes de calcular no Compensa Rodar?."
            )
        }
        return true
    }

    fun submitSimulatedOfferForDemo(offer: ParsedOffer): Boolean {
        deduplicator.reset()
        return onOfferRecognized(offer)
    }

    fun reopenHistoryItem(itemId: String): Boolean {
        val found = _state.value.captureHistory.firstOrNull { it.id == itemId } ?: return false
        _state.update {
            it.copy(
                currentOffer = found.offer,
                lastError = null,
                statusMessage = "Oferta reaberta do histórico da sessão para conferência."
            )
        }
        return true
    }

    fun clearHistory() {
        _state.update { it.copy(captureHistory = emptyList()) }
    }

    fun ignoreCurrentOffer() {
        val current = _state.value.currentOffer
        if (current != null) {
            deduplicator.markIgnored(current.fingerprint)
        }
        _state.update { stateNow ->
            val updatedHistory = if (current != null) {
                markLatestHistoryStatus(stateNow.captureHistory, current.fingerprint, CaptureHistoryStatus.IGNORED)
            } else {
                stateNow.captureHistory
            }
            stateNow.copy(
                currentOffer = null,
                captureHistory = updatedHistory,
                statusMessage = if (stateNow.isCapturing) {
                    "Oferta ignorada. Aguardando a próxima oferta na tela."
                } else {
                    "Oferta descartada."
                }
            )
        }
    }

    fun clearCurrentOfferAfterHandoff() {
        val current = _state.value.currentOffer
        _state.update { stateNow ->
            val updatedHistory = if (current != null) {
                markLatestHistoryStatus(stateNow.captureHistory, current.fingerprint, CaptureHistoryStatus.SENT_TO_PWA)
            } else {
                stateNow.captureHistory
            }
            stateNow.copy(
                currentOffer = null,
                captureHistory = updatedHistory,
                statusMessage = if (stateNow.isCapturing) {
                    "Oferta enviada ao simulador. Captura continua ativa até você parar."
                } else {
                    "Oferta encaminhada ao simulador Compensa Rodar?."
                }
            )
        }
    }

    fun resetForTest() {
        deduplicator.reset()
        _state.value = CaptureUiState()
    }

    private fun markLatestHistoryStatus(
        history: List<CaptureHistoryItem>,
        fingerprint: String,
        newStatus: CaptureHistoryStatus
    ): List<CaptureHistoryItem> {
        var updated = false
        return history.map { item ->
            if (!updated && item.offer.fingerprint == fingerprint) {
                updated = true
                item.copy(status = newStatus)
            } else {
                item
            }
        }
    }
}
