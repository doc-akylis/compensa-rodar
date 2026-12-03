package com.compensarodar.companion.link

import com.compensarodar.companion.model.ConfirmedOffer
import com.compensarodar.companion.model.ReviewField
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import org.junit.Assert.assertTrue
import org.junit.Test

class PwaDeepLinkBuilderTest {

    @Test
    fun buildsValidEncodedDeepLinkWithConfirmedCorrections() {
        val offer = ConfirmedOffer(
            platform = "99",
            fareBrl = 31.75,
            pickupDistanceKm = 1.2,
            tripDistanceKm = 9.4,
            pickupTimeMin = 4,
            tripTimeMin = 22,
            pendingFields = setOf(ReviewField.TIME),
            hints = listOf("Dinâmico + R$ 3,00")
        )

        val result = PwaDeepLinkBuilder.buildOfferUrl(offer)
        assertTrue(result.isSuccess)

        val url = result.getOrThrow()
        assertTrue(url.startsWith("https://doc-akylis.github.io/compensa-rodar/?oferta="))

        val encodedJson = url.substringAfter("?oferta=")
        val decodedJson = URLDecoder.decode(encodedJson, StandardCharsets.UTF_8.name())
        assertTrue(decodedJson.contains("\"plataforma\":\"99\""))
        assertTrue(decodedJson.contains("\"valor\":31.75"))
        assertTrue(decodedJson.contains("\"kmEmbarque\":1.2"))
        assertTrue(decodedJson.contains("\"kmViagem\":9.4"))
        assertTrue(decodedJson.contains("\"tempoEmbarqueMin\":4"))
        assertTrue(decodedJson.contains("\"tempoViagemMin\":22"))
        assertTrue(decodedJson.contains("\"conferido\":true"))
    }

    @Test
    fun rejectsZeroOrNegativeFareAndNegativeDistances() {
        val zeroFare = ConfirmedOffer(
            platform = "Uber",
            fareBrl = 0.0,
            pickupDistanceKm = null,
            tripDistanceKm = 5.0,
            pickupTimeMin = null,
            tripTimeMin = 12
        )
        assertTrue(PwaDeepLinkBuilder.buildOfferUrl(zeroFare).isFailure)

        val negativeKm = ConfirmedOffer(
            platform = "Uber",
            fareBrl = 20.0,
            pickupDistanceKm = -1.0,
            tripDistanceKm = 5.0,
            pickupTimeMin = null,
            tripTimeMin = 12
        )
        assertTrue(PwaDeepLinkBuilder.buildOfferUrl(negativeKm).isFailure)
    }
}
