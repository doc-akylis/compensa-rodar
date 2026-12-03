package com.compensarodar.companion.parser

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfferDeduplicatorTest {

    @Test
    fun suppressesSameOfferWithinCooldownAndEmitsDifferentOffer() {
        var now = 1_000L
        val deduplicator = OfferDeduplicator(
            duplicateCooldownMs = 25_000L,
            ignoreCooldownMs = 60_000L,
            nowMs = { now }
        )

        val offerA = OfferTextParser.parse("Uber\nR$ 25,00\n8 km\n18 min")
        val offerB = OfferTextParser.parse("Uber\nR$ 34,00\n12 km\n26 min")

        assertTrue(deduplicator.shouldEmit(offerA))
        now += 3_000L
        assertFalse(deduplicator.shouldEmit(offerA)) // mesma oferta no cooldown

        now += 2_000L
        assertTrue(deduplicator.shouldEmit(offerB)) // nova oferta passa imediatamente
    }

    @Test
    fun respectsDriverIgnoreAndExpiresAfterCooldown() {
        var now = 1_000L
        val deduplicator = OfferDeduplicator(
            duplicateCooldownMs = 25_000L,
            ignoreCooldownMs = 60_000L,
            nowMs = { now }
        )

        val offerA = OfferTextParser.parse("99\nR$ 19,50\n5 km\n12 min")
        assertTrue(deduplicator.shouldEmit(offerA))

        deduplicator.markIgnored(offerA.fingerprint)
        now += 10_000L
        assertFalse(deduplicator.shouldEmit(offerA))

        now += 55_000L
        assertTrue(deduplicator.shouldEmit(offerA))
    }
}
