package com.compensarodar.companion.capture

import com.compensarodar.companion.model.CaptureHistoryItem
import com.compensarodar.companion.model.CaptureHistoryStatus
import com.compensarodar.companion.model.CaptureStatus
import com.compensarodar.companion.model.CaptureUiState
import com.compensarodar.companion.model.ParsedOffer
import com.compensarodar.companion.parser.OfferDeduplicator
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Estado em memória da sessão contínua de captura, telemetria de economia de bateria,
 * erros sanitizados e histórico recente de ofertas (sem persistir screenshots nem texto bruto).
 */
object CaptureSessionRepository {

    private const val MAX_HISTORY_ITEMS = 15
    private val deduplicator = OfferDeduplicator()
    private val _state = MutableStateFlow(CaptureUiState())
    val state: StateFlow<CaptureUiState> = _state.asStateFlow()

    fun setPermissionPending(pending: Boolean) {
        _state.update {
            it.copy(
                permissionPending = pending,
                captureStatus = if (pending) CaptureStatus.AWAITING_AUTHORIZATION else if (it.isCapturing) CaptureStatus.ACTIVE else CaptureStatus.STOPPED,
                statusMessage = if (pending) "Aguardando sua autorização oficial de captura de tela no Android..." else it.statusMessage,
                lastError = null
            )
        }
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
                captureStatus = CaptureStatus.ACTIVE,
                lastError = null,
                scanIntervalMs = intervalMs.coerceIn(1000L, 10_000L),
                framesAnalyzed = 0,
                framesSkippedUnchanged = 0,
                framesDroppedBusy = 0,
                offersDetectedCount = 0,
                offersRepeatedCount = 0,
                statusMessage = "Captura ativa. Abra Uber, 99 ou InDrive — ofertas novas serão lidas automaticamente."
            )
        }
    }

    fun onSessionStopped(reason: String) {
        _state.update {
            it.copy(
                isCapturing = false,
                permissionPending = false,
                captureStatus = CaptureStatus.STOPPED,
                statusMessage = reason
            )
        }
    }

    fun onStatusUpdate(message: String) {
        _state.update { it.copy(statusMessage = message) }
    }

    fun onFrameSkippedUnchanged() {
        _state.update { it.copy(framesSkippedUnchanged = it.framesSkippedUnchanged + 1) }
    }

    fun onFrameDroppedBusy() {
        _state.update { it.copy(framesDroppedBusy = it.framesDroppedBusy + 1) }
    }

    fun onFrameAnalyzed() {
        _state.update { it.copy(framesAnalyzed = it.framesAnalyzed + 1) }
    }

    fun onRepeatedOfferIgnored() {
        _state.update {
            it.copy(
                captureStatus = CaptureStatus.OFFER_REPEATED,
                offersRepeatedCount = it.offersRepeatedCount + 1,
                statusMessage = "Mesma oferta na tela (duplicidade ignorada automaticamente)."
            )
        }
    }

    fun onCaptureError(sanitizedMessage: String) {
        _state.update {
            it.copy(
                captureStatus = CaptureStatus.READ_ERROR,
                lastError = sanitizedMessage.take(160),
                statusMessage = "Erro ou restrição de leitura: confira o aviso abaixo."
            )
        }
    }

    fun clearError() {
        _state.update {
            it.copy(
                lastError = null,
                captureStatus = if (it.isCapturing) CaptureStatus.ACTIVE else CaptureStatus.STOPPED
            )
        }
    }

    fun onOfferRecognized(offer: ParsedOffer, nowMs: Long = offer.capturedAtMs): Boolean {
        if (!deduplicator.shouldEmit(offer)) {
            onRepeatedOfferIgnored()
            return false
        }
        val historyItem = CaptureHistoryItem(
            id = "cap_${nowMs}_${offer.fingerprint.hashCode()}",
            detectedAtMs = nowMs,
            offer = offer,
            status = CaptureHistoryStatus.DETECTED
        )
        val statusOferta = if (offer.hasIncompleteCriticalData) {
            CaptureStatus.INCOMPLETE_DATA
        } else {
            CaptureStatus.OFFER_IDENTIFIED
        }
        val msgOferta = if (offer.hasIncompleteCriticalData) {
            "Oferta detectada com dados incompletos. Revise os campos destacados antes de calcular."
        } else {
            "Oferta identificada! Confira rapidamente e toque em Calcular no Compensa Rodar?."
        }
        _state.update { current ->
            val updatedHistory = (listOf(historyItem) + current.captureHistory).take(MAX_HISTORY_ITEMS)
            current.copy(
                captureStatus = statusOferta,
                currentOffer = offer,
                lastDetectedAtMs = nowMs,
                lastError = null,
                offersDetectedCount = current.offersDetectedCount + 1,
                captureHistory = updatedHistory,
                statusMessage = msgOferta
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
                captureStatus = if (found.offer.hasIncompleteCriticalData) {
                    CaptureStatus.INCOMPLETE_DATA
                } else {
                    CaptureStatus.OFFER_IDENTIFIED
                },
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
                captureStatus = if (stateNow.isCapturing) CaptureStatus.ACTIVE else CaptureStatus.STOPPED,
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
                captureStatus = if (stateNow.isCapturing) CaptureStatus.ACTIVE else CaptureStatus.STOPPED,
                currentOffer = null,
                captureHistory = updatedHistory,
                statusMessage = if (stateNow.isCapturing) {
                    "Oferta enviada ao simulador. Captura contínua segue ativa até você parar."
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
