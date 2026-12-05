package com.compensarodar.companion.capture

import com.compensarodar.companion.model.CaptureHistoryStatus
import com.compensarodar.companion.parser.OfferTextParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class CaptureSessionRepositoryTest {

    @Before
    fun setUp() {
        CaptureSessionRepository.resetForTest()
    }

    @Test
    fun recordsHistoryUpdatesStatusesAndReopensPreviousCapture() {
        val offer1 = OfferTextParser.parse("UberX\nR$ 25,00\n2 km • 5 min\n7 km • 15 min")
        val offer2 = OfferTextParser.parse("99Pop\nR$ 19,80\n850 m • 3 min\n5 km • 12 min")

        assertTrue(CaptureSessionRepository.onOfferRecognized(offer1, nowMs = 1_000L))
        assertEquals(1, CaptureSessionRepository.state.value.captureHistory.size)
        assertEquals(CaptureHistoryStatus.DETECTED, CaptureSessionRepository.state.value.captureHistory.first().status)

        CaptureSessionRepository.clearCurrentOfferAfterHandoff()
        assertNull(CaptureSessionRepository.state.value.currentOffer)
        assertEquals(CaptureHistoryStatus.SENT_TO_PWA, CaptureSessionRepository.state.value.captureHistory.first().status)

        assertTrue(CaptureSessionRepository.onOfferRecognized(offer2, nowMs = 5_000L))
        CaptureSessionRepository.ignoreCurrentOffer()
        assertEquals(CaptureHistoryStatus.IGNORED, CaptureSessionRepository.state.value.captureHistory.first().status)

        // Reabrir oferta anterior do histórico da sessão
        val idPrimeira = CaptureSessionRepository.state.value.captureHistory.last().id
        assertTrue(CaptureSessionRepository.reopenHistoryItem(idPrimeira))
        assertNotNull(CaptureSessionRepository.state.value.currentOffer)
        assertEquals("Uber", CaptureSessionRepository.state.value.currentOffer?.platform)
    }

    @Test
    fun recordsAndClearsSanitizedCaptureError() {
        CaptureSessionRepository.onCaptureError("Permissão MediaProjection expirada.")
        assertEquals("Permissão MediaProjection expirada.", CaptureSessionRepository.state.value.lastError)

        CaptureSessionRepository.clearError()
        assertNull(CaptureSessionRepository.state.value.lastError)
        assertFalse(CaptureSessionRepository.state.value.isCapturing)
    }
}
