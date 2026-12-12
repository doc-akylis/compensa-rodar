package com.compensarodar.companion.parser

import com.compensarodar.companion.model.ReviewField
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OfferTextParserTest {

    @Test
    fun parsesOfferWithCommaDecimalAndTwoLegs() {
        val text = """
            UberX
            R$ 28,50
            2 min (1,5 km) de distância
            Viagem: 20 min (8,5 km)
            ★ 4,95
        """.trimIndent()

        val result = OfferTextParser.parse(text)
        assertTrue(result.isLikelyOffer)
        assertEquals("Uber", result.platform)
        assertEquals(28.50, result.fareBrl!!, 0.001)
        assertEquals(1.5, result.pickupDistanceKm!!, 0.001)
        assertEquals(8.5, result.tripDistanceKm!!, 0.001)
        assertEquals(2, result.pickupTimeMin)
        assertEquals(20, result.tripTimeMin)
        assertTrue(result.fieldsNeedingReview.isEmpty())
        assertTrue(result.additionalHints.any { it.contains("4,95") })
    }

    @Test
    fun parsesOfferWithDotDecimalAndMetersConvertedToKm() {
        val text = """
            99Pop
            R$ 19.80
            450 m • 3 min
            4.2 km • 14 min
        """.trimIndent()

        val result = OfferTextParser.parse(text)
        assertTrue(result.isLikelyOffer)
        assertEquals("99", result.platform)
        assertEquals(19.80, result.fareBrl!!, 0.001)
        assertEquals(0.45, result.pickupDistanceKm!!, 0.001)
        assertEquals(4.2, result.tripDistanceKm!!, 0.001)
        assertEquals(3, result.pickupTimeMin)
        assertEquals(14, result.tripTimeMin)
    }

    @Test
    fun convertsHoursAndMinutesWithoutMisreadingAsMeters() {
        val text = """
            InDrive
            R$ 145,00
            Viagem longa 42 km • 1 h 15 min
        """.trimIndent()

        val result = OfferTextParser.parse(text)
        assertTrue(result.isLikelyOffer)
        assertEquals("InDrive", result.platform)
        assertEquals(145.0, result.fareBrl!!, 0.001)
        assertNull(result.pickupDistanceKm)
        assertEquals(42.0, result.tripDistanceKm!!, 0.001)
        assertEquals(75, result.tripTimeMin)
    }

    @Test
    fun doesNotInventMissingDistanceOrTimeAndFlagsForReview() {
        val text = """
            Uber Comfort
            R$ 32,00
            Aceitar corrida
        """.trimIndent()

        val result = OfferTextParser.parse(text)
        assertTrue(result.isLikelyOffer)
        assertEquals(32.0, result.fareBrl!!, 0.001)
        assertNull(result.pickupDistanceKm)
        assertNull(result.tripDistanceKm)
        assertNull(result.pickupTimeMin)
        assertNull(result.tripTimeMin)
        assertTrue(result.fieldsNeedingReview.contains(ReviewField.DISTANCE))
        assertTrue(result.fieldsNeedingReview.contains(ReviewField.TIME))
    }

    @Test
    fun rejectsNonOfferScreenOrInvalidNegativeFare() {
        val randomScreen = OfferTextParser.parse("Configurações de conta\nVersão 2.1\nAtualizar agora")
        assertFalse(randomScreen.isLikelyOffer)
        assertNull(randomScreen.fareBrl)

        val negativeFare = OfferTextParser.parse("Uber\nR$ -18,00\n5 km • 12 min")
        assertFalse(negativeFare.isLikelyOffer)
        assertNull(negativeFare.fareBrl)
        assertTrue(negativeFare.warnings.isNotEmpty())
    }

    @Test
    fun handlesMultipleCompetingValuesAndUnitRatesCorrectly() {
        val text = """
            UberX
            R$ 24,00
            R$ 2,40/km • + R$ 4,00 dinâmico
            Oferta anterior R$ 18,00
            10 km • 25 min
        """.trimIndent()

        val result = OfferTextParser.parse(text)
        assertTrue(result.isLikelyOffer)
        assertEquals(24.0, result.fareBrl!!, 0.001)
        assertTrue(result.fieldsNeedingReview.contains(ReviewField.FARE))
        assertTrue(result.warnings.any { it.contains("Múltiplos valores") })
        assertTrue(result.additionalHints.any { it.contains("4,00") })
    }

    @Test
    fun flagsAmbiguousPlatformsWhenMoreThanOneAppears() {
        val text = """
            Uber ou 99
            R$ 21,50
            6,5 km • 15 min
        """.trimIndent()

        val result = OfferTextParser.parse(text)
        assertTrue(result.isLikelyOffer)
        assertNotNull(result.platform)
        assertTrue(result.fieldsNeedingReview.contains(ReviewField.PLATFORM))
    }

    @Test
    fun demoPitchFlowParsesSimulacaoConfirmsEditAndBuildsDeepLink() {
        val demoPitchText = """
            UberX • Viagem
            R$ 28,50
            Dinâmico + R$ 4,00
            2 min (1,5 km) de distância
            Viagem: 20 min (8,5 km)
            ★ 4,94
        """.trimIndent()

        val parsed = OfferTextParser.parse(demoPitchText)
        assertTrue(parsed.isLikelyOffer)
        assertEquals("Uber", parsed.platform)
        assertEquals(28.50, parsed.fareBrl!!, 0.001)
        assertEquals(1.5, parsed.pickupDistanceKm!!, 0.001)
        assertEquals(8.5, parsed.tripDistanceKm!!, 0.001)
        assertEquals(2, parsed.pickupTimeMin)
        assertEquals(20, parsed.tripTimeMin)

        val deduplicator = OfferDeduplicator(nowMs = { 10_000L })
        assertTrue(deduplicator.shouldEmit(parsed))
        assertFalse(deduplicator.shouldEmit(parsed))

        // Simula edição manual pelo motorista na conferência (ex.: ajustando embarque para 4 min)
        val confirmed = com.compensarodar.companion.model.ConfirmedOffer(
            platform = parsed.platform ?: "Uber",
            fareBrl = parsed.fareBrl!!,
            pickupDistanceKm = parsed.pickupDistanceKm,
            tripDistanceKm = parsed.tripDistanceKm,
            pickupTimeMin = 4,
            tripTimeMin = parsed.tripTimeMin,
            pendingFields = emptySet(),
            hints = parsed.additionalHints
        )
        val urlResult = com.compensarodar.companion.link.PwaDeepLinkBuilder.buildOfferUrl(confirmed)
        assertTrue(urlResult.isSuccess)
        val decoded = java.net.URLDecoder.decode(
            urlResult.getOrThrow().substringAfter("?oferta="),
            java.nio.charset.StandardCharsets.UTF_8.name()
        )
        assertTrue(decoded.contains("\"valor\":28.5"))
        assertTrue(decoded.contains("\"tempoEmbarqueMin\":4"))
        assertTrue(decoded.contains("\"conferido\":true"))
    }

    @Test
    fun toleratesOcrTypoRsThousandsAndVerboseMeters() {
        val text = """
            Particular
            RS 1.250,50
            750 metros até embarque • 5 minutos
            120 km • 1h20
        """.trimIndent()

        val result = OfferTextParser.parse(text)
        assertTrue(result.isLikelyOffer)
        assertEquals("Particular", result.platform)
        assertEquals(1250.50, result.fareBrl!!, 0.001)
        assertEquals(0.75, result.pickupDistanceKm!!, 0.001)
        assertEquals(120.0, result.tripDistanceKm!!, 0.001)
        assertEquals(5, result.pickupTimeMin)
        assertEquals(80, result.tripTimeMin)
    }

    @Test
    fun rejectsIsolatedPriceWithoutRideContextAndZeroValues() {
        val isolated = OfferTextParser.parse("Plano mensal\nR$ 49,90\nRenovação automática")
        assertFalse(isolated.isLikelyOffer)

        val zeroFare = OfferTextParser.parse("Uber\nR$ 0,00\n4 km • 10 min")
        assertFalse(zeroFare.isLikelyOffer)
    }

    @Test
    fun separatesTotalDistanceFromPickupDistanceWithoutDoubleCounting() {
        val text = """
            UberX
            R$ 34,00
            Até você: 2,0 km (5 min)
            Distância total: 12,0 km • Tempo total: 25 min
        """.trimIndent()

        val result = OfferTextParser.parse(text, capturedAtMs = 1_700_000_000_000L)
        assertTrue(result.isLikelyOffer)
        assertEquals(2.0, result.pickupDistanceKm!!, 0.001)
        assertEquals(10.0, result.tripDistanceKm!!, 0.001)
        assertEquals(12.0, result.totalDistanceKm!!, 0.001)
        assertEquals(5, result.pickupTimeMin)
        assertEquals(20, result.tripTimeMin)
        assertEquals(1_700_000_000_000L, result.capturedAtMs)
        assertEquals(
            com.compensarodar.companion.model.FieldConfidence.HIGH,
            result.fieldConfidence[ReviewField.DISTANCE]
        )
    }

    @Test
    fun respectsSemanticLabelsWhenTripAppearsBeforePickupAndFlagsPickupOnly() {
        val reversed = """
            99Pop
            R$ 27,00
            Viagem: 9,0 km • 18 min
            Embarque até você: 1,5 km • 4 min
        """.trimIndent()

        val revResult = OfferTextParser.parse(reversed)
        assertEquals(1.5, revResult.pickupDistanceKm!!, 0.001)
        assertEquals(9.0, revResult.tripDistanceKm!!, 0.001)
        assertEquals(4, revResult.pickupTimeMin)
        assertEquals(18, revResult.tripTimeMin)

        // Somente distância/tempo "até você" -> NÃO inventa viagem e marca revisão
        val pickupOnly = """
            UberX
            R$ 19,00
            Até você: 1,2 km • 4 min
        """.trimIndent()
        val onlyResult = OfferTextParser.parse(pickupOnly)
        assertTrue(onlyResult.isLikelyOffer)
        assertEquals(1.2, onlyResult.pickupDistanceKm!!, 0.001)
        assertNull(onlyResult.tripDistanceKm)
        assertEquals(4, onlyResult.pickupTimeMin)
        assertNull(onlyResult.tripTimeMin)
        assertTrue(onlyResult.fieldsNeedingReview.contains(ReviewField.DISTANCE))
        assertTrue(onlyResult.fieldsNeedingReview.contains(ReviewField.TIME))
    }
}
