package com.compensarodar.companion.capture

import com.compensarodar.companion.model.CaptureStatus
import com.compensarodar.companion.parser.OfferDeduplicator
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class ContinuousCaptureProcessorTest {

    private var clockMs: Long = 10_000L

    @Before
    fun setUp() {
        clockMs = 10_000L
        CaptureSessionRepository.resetForTest()
    }

    private fun solidSignature(luma: Int): IntArray = IntArray(256) { luma }

    @Test
    fun skipsIdenticalFramesWithoutRunningOcrAgain() = runBlocking {
        val processor = ContinuousCaptureProcessor(nowMs = { clockMs }, minIntervalMs = 1500L)
        val deduplicator = OfferDeduplicator(nowMs = { clockMs })
        var ocrCalls = 0

        val frameA = solidSignature(120)
        val r1 = processor.processFrame(
            signature = frameA,
            recognizeText = {
                ocrCalls++
                "UberX\nR$ 26,00\n2 min (1,2 km) embarque\nViagem: 18 min (8,0 km)"
            },
            tryEmitOffer = { deduplicator.shouldEmit(it) }
        )
        assertEquals(FrameProcessOutcome.OFFER_DETECTED, r1.outcome)
        assertEquals(1, ocrCalls)

        // Avança além do intervalo mínimo, mas o frame é idêntico -> pula OCR para economizar bateria
        clockMs += 3000L
        val r2 = processor.processFrame(
            signature = frameA,
            recognizeText = {
                ocrCalls++
                "UberX\nR$ 26,00\n2 min (1,2 km) embarque\nViagem: 18 min (8,0 km)"
            },
            tryEmitOffer = { deduplicator.shouldEmit(it) }
        )
        assertEquals(FrameProcessOutcome.SKIPPED_UNCHANGED, r2.outcome)
        assertEquals(1, ocrCalls)
    }

    @Test
    fun dropsIncomingFramesWhileOcrIsBusyWithoutOverlapping() = runBlocking {
        val processor = ContinuousCaptureProcessor(nowMs = { clockMs }, minIntervalMs = 1000L)
        val gate = CompletableDeferred<String>()
        var ocrCalls = 0

        val firstJob = async(Dispatchers.Default) {
            processor.processFrame(
                signature = solidSignature(150),
                recognizeText = {
                    ocrCalls++
                    gate.await()
                },
                tryEmitOffer = { true }
            )
        }

        // Aguarda primeira tarefa entrar em execução sem bloquear a thread do dispatcher
        while (!processor.isBusy()) {
            yield()
        }

        // Novo frame chega enquanto OCR anterior está rodando -> descartado imediatamente
        val dropped = processor.processFrame(
            signature = solidSignature(200),
            recognizeText = {
                ocrCalls++
                "Não deveria rodar"
            },
            tryEmitOffer = { true }
        )
        assertEquals(FrameProcessOutcome.DROPPED_BUSY, dropped.outcome)
        assertEquals(1, ocrCalls)

        gate.complete("99Pop\nR$ 19,50\nViagem: 12 min (5,0 km)")
        val firstResult = firstJob.await()
        assertEquals(FrameProcessOutcome.OFFER_DETECTED, firstResult.outcome)
        assertFalse(processor.isBusy())
    }

    @Test
    fun throttlesFramesInsideMinimumIntervalAndDetectsProtectedBlackFrame() = runBlocking {
        val processor = ContinuousCaptureProcessor(nowMs = { clockMs }, minIntervalMs = 2000L)

        // Frame totalmente preto (FLAG_SECURE) não executa OCR
        var ocrCalls = 0
        val protectedRes = processor.processFrame(
            signature = solidSignature(0),
            recognizeText = {
                ocrCalls++
                "Qualquer texto"
            },
            tryEmitOffer = { true }
        )
        assertEquals(FrameProcessOutcome.PROTECTED_BLACK_FRAME, protectedRes.outcome)
        assertNotNull(protectedRes.errorMessage)
        assertEquals(0, ocrCalls)

        // Frame dentro do intervalo mínimo de 2s -> throttled
        clockMs += 500L
        val throttled = processor.processFrame(
            signature = solidSignature(140),
            recognizeText = {
                ocrCalls++
                "UberX\nR$ 30,00\nViagem 10 km • 20 min"
            },
            tryEmitOffer = { true }
        )
        assertEquals(FrameProcessOutcome.THROTTLED_INTERVAL, throttled.outcome)
        assertEquals(0, ocrCalls)
    }

    @Test
    fun classifiesRepeatedIncompleteAndOcrErrorStatesCleanly() = runBlocking {
        val processor = ContinuousCaptureProcessor(nowMs = { clockMs }, minIntervalMs = 1000L)
        val deduplicator = OfferDeduplicator(nowMs = { clockMs })

        // 1. Oferta incompleta (sem distância/tempo)
        val incomplete = processor.processFrame(
            signature = solidSignature(80),
            recognizeText = { "Uber Comfort\nR$ 32,00\nAceitar corrida" },
            tryEmitOffer = { deduplicator.shouldEmit(it) }
        )
        assertEquals(FrameProcessOutcome.OFFER_INCOMPLETE, incomplete.outcome)

        // 2. Tela muda visualmente (ex.: relógio/mapa mexeu), mas mesma oferta no OCR -> OFFER_REPEATED
        clockMs += 2000L
        val repeated = processor.processFrame(
            signature = solidSignature(140),
            recognizeText = { "Uber Comfort\nR$ 32,00\nAceitar corrida" },
            tryEmitOffer = { deduplicator.shouldEmit(it) }
        )
        assertEquals(FrameProcessOutcome.OFFER_REPEATED, repeated.outcome)

        // 3. Falha transitória do OCR -> OCR_ERROR sem derrubar o pipeline
        clockMs += 2000L
        val err = processor.processFrame(
            signature = solidSignature(210),
            recognizeText = { throw IllegalStateException("Falha simulada ML Kit") },
            tryEmitOffer = { true }
        )
        assertEquals(FrameProcessOutcome.OCR_ERROR, err.outcome)
        assertNotNull(err.errorMessage)
    }

    @Test
    fun repositoryTracksAllSevenVisibleLifecycleStates() {
        CaptureSessionRepository.setPermissionPending(true)
        assertEquals(CaptureStatus.AWAITING_AUTHORIZATION, CaptureSessionRepository.state.value.captureStatus)

        CaptureSessionRepository.onSessionStarted(2000L)
        assertEquals(CaptureStatus.ACTIVE, CaptureSessionRepository.state.value.captureStatus)
        assertTrue(CaptureSessionRepository.state.value.isCapturing)

        val completeOffer = com.compensarodar.companion.parser.OfferTextParser.parse(
            "UberX\nR$ 28,50\nEmbarque: 2 min (1,5 km)\nViagem: 20 min (8,5 km)",
            capturedAtMs = 50_000L
        )
        assertTrue(CaptureSessionRepository.onOfferRecognized(completeOffer))
        assertEquals(CaptureStatus.OFFER_IDENTIFIED, CaptureSessionRepository.state.value.captureStatus)

        // Oferta repetida
        assertFalse(CaptureSessionRepository.onOfferRecognized(completeOffer))
        assertEquals(CaptureStatus.OFFER_REPEATED, CaptureSessionRepository.state.value.captureStatus)
        assertEquals(1, CaptureSessionRepository.state.value.offersRepeatedCount)

        // Oferta incompleta
        val incompleteOffer = com.compensarodar.companion.parser.OfferTextParser.parse(
            "99Pop\nR$ 22,00\nAceitar",
            capturedAtMs = 55_000L
        )
        assertTrue(CaptureSessionRepository.onOfferRecognized(incompleteOffer))
        assertEquals(CaptureStatus.INCOMPLETE_DATA, CaptureSessionRepository.state.value.captureStatus)

        // Erro de leitura
        CaptureSessionRepository.onCaptureError("Tela protegida (FLAG_SECURE)")
        assertEquals(CaptureStatus.READ_ERROR, CaptureSessionRepository.state.value.captureStatus)

        // Interrupção pelo sistema
        CaptureSessionRepository.onSessionStopped("Autorização revogada pelo sistema.")
        assertEquals(CaptureStatus.STOPPED, CaptureSessionRepository.state.value.captureStatus)
        assertFalse(CaptureSessionRepository.state.value.isCapturing)
    }
}
