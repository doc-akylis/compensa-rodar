package com.compensarodar.companion.capture

import com.compensarodar.companion.model.ParsedOffer
import com.compensarodar.companion.parser.OfferTextParser
import java.util.concurrent.atomic.AtomicBoolean

enum class FrameProcessOutcome {
    DROPPED_BUSY,
    THROTTLED_INTERVAL,
    PROTECTED_BLACK_FRAME,
    SKIPPED_UNCHANGED,
    NO_OFFER_ON_SCREEN,
    OFFER_DETECTED,
    OFFER_INCOMPLETE,
    OFFER_REPEATED,
    OCR_ERROR
}

data class FrameProcessResult(
    val outcome: FrameProcessOutcome,
    val offer: ParsedOffer? = null,
    val errorMessage: String? = null
)

/**
 * Motor puro e determinístico do pipeline de captura contínua:
 * - Impede sobreposição de tarefas OCR via AtomicBoolean (descarta frames quando ocupado)
 * - Controla intervalo mínimo entre leituras para preservar bateria
 * - Ignora frames idênticos via FrameChangeDetector
 * - Detecta telas protegidas (FLAG_SECURE / frame preto) sem falhas fatais
 * - Classifica ofertas novas, incompletas e repetidas
 */
class ContinuousCaptureProcessor(
    private val frameChangeDetector: FrameChangeDetector = FrameChangeDetector(),
    private val nowMs: () -> Long = { System.currentTimeMillis() },
    @Volatile var minIntervalMs: Long = 2000L
) {
    private val ocrInFlight = AtomicBoolean(false)

    @Volatile
    private var lastProcessedAtMs: Long = 0L

    fun isBusy(): Boolean = ocrInFlight.get()

    fun reset() {
        ocrInFlight.set(false)
        lastProcessedAtMs = 0L
        frameChangeDetector.reset()
    }

    /**
     * Executa o ciclo completo sobre um quadro recém-capturado sem permitir paralelismo de OCR.
     *
     * @param signature Grade 16x16 de luminância do frame atual
     * @param recognizeText Callback assíncrono do motor OCR local (ML Kit on-device)
     * @param tryEmitOffer Callback de deduplicação/emissão (retorna true se nova, false se repetida)
     */
    suspend fun processFrame(
        signature: IntArray,
        recognizeText: suspend () -> String,
        tryEmitOffer: (ParsedOffer) -> Boolean
    ): FrameProcessResult {
        if (!ocrInFlight.compareAndSet(false, true)) {
            return FrameProcessResult(FrameProcessOutcome.DROPPED_BUSY)
        }

        try {
            val now = nowMs()
            val minGap = minIntervalMs.coerceIn(1000L, 10_000L)
            if (lastProcessedAtMs > 0L && (now - lastProcessedAtMs) < minGap) {
                return FrameProcessResult(FrameProcessOutcome.THROTTLED_INTERVAL)
            }

            if (frameChangeDetector.isLikelyProtectedBlackFrame(signature)) {
                lastProcessedAtMs = now
                return FrameProcessResult(
                    outcome = FrameProcessOutcome.PROTECTED_BLACK_FRAME,
                    errorMessage = "Tela protegida (FLAG_SECURE) ou bloqueada detectada. Aguardando tela legível."
                )
            }

            if (!frameChangeDetector.hasRelevantChange(signature)) {
                lastProcessedAtMs = now
                return FrameProcessResult(FrameProcessOutcome.SKIPPED_UNCHANGED)
            }

            lastProcessedAtMs = now
            val recognizedText = try {
                recognizeText()
            } catch (_: Throwable) {
                return FrameProcessResult(
                    outcome = FrameProcessOutcome.OCR_ERROR,
                    errorMessage = "Falha pontual no OCR local. A captura continuará no próximo ciclo."
                )
            }

            if (recognizedText.isBlank()) {
                return FrameProcessResult(FrameProcessOutcome.NO_OFFER_ON_SCREEN)
            }

            val parsed = OfferTextParser.parse(recognizedText, capturedAtMs = now)
            if (!parsed.isLikelyOffer) {
                return FrameProcessResult(FrameProcessOutcome.NO_OFFER_ON_SCREEN)
            }

            val emitted = tryEmitOffer(parsed)
            if (!emitted) {
                return FrameProcessResult(FrameProcessOutcome.OFFER_REPEATED, offer = parsed)
            }

            return if (parsed.hasIncompleteCriticalData) {
                FrameProcessResult(FrameProcessOutcome.OFFER_INCOMPLETE, offer = parsed)
            } else {
                FrameProcessResult(FrameProcessOutcome.OFFER_DETECTED, offer = parsed)
            }
        } finally {
            ocrInFlight.set(false)
        }
    }
}
