package com.compensarodar.companion.model

enum class ReviewField {
    FARE,
    DISTANCE,
    TIME,
    PLATFORM
}

enum class FieldConfidence {
    HIGH,
    MEDIUM,
    LOW,
    MISSING
}

/**
 * Estados visíveis oficiais da sessão contínua de captura de tela.
 */
enum class CaptureStatus(val label: String) {
    AWAITING_AUTHORIZATION("Aguardando autorização"),
    ACTIVE("Captura ativa"),
    OFFER_IDENTIFIED("Oferta identificada"),
    OFFER_REPEATED("Oferta repetida"),
    INCOMPLETE_DATA("Dados incompletos"),
    READ_ERROR("Erro de leitura"),
    STOPPED("Captura interrompida")
}

enum class CaptureHistoryStatus {
    DETECTED,
    SENT_TO_PWA,
    IGNORED
}

data class ParsedOffer(
    val platform: String?,
    val fareBrl: Double?,
    val pickupDistanceKm: Double?,
    val tripDistanceKm: Double?,
    val totalDistanceKm: Double? = null,
    val pickupTimeMin: Int?,
    val tripTimeMin: Int?,
    val isLikelyOffer: Boolean,
    val fieldsNeedingReview: Set<ReviewField>,
    val fieldConfidence: Map<ReviewField, FieldConfidence> = emptyMap(),
    val warnings: List<String>,
    val additionalHints: List<String>,
    val fingerprint: String,
    val capturedAtMs: Long = System.currentTimeMillis()
) {
    val hasIncompleteCriticalData: Boolean
        get() = fareBrl == null ||
            (pickupDistanceKm == null && tripDistanceKm == null) ||
            (pickupTimeMin == null && tripTimeMin == null) ||
            fieldsNeedingReview.isNotEmpty()
}

data class CaptureHistoryItem(
    val id: String,
    val detectedAtMs: Long,
    val offer: ParsedOffer,
    val status: CaptureHistoryStatus
)

data class ConfirmedOffer(
    val platform: String,
    val fareBrl: Double,
    val pickupDistanceKm: Double?,
    val tripDistanceKm: Double?,
    val pickupTimeMin: Int?,
    val tripTimeMin: Int?,
    val pendingFields: Set<ReviewField> = emptySet(),
    val hints: List<String> = emptyList(),
    val capturedAtMs: Long = System.currentTimeMillis()
)

data class CaptureUiState(
    val isCapturing: Boolean = false,
    val permissionPending: Boolean = false,
    val captureStatus: CaptureStatus = CaptureStatus.STOPPED,
    val scanIntervalMs: Long = 2000L,
    val statusMessage: String = "Captura parada. Inicie quando abrir Uber, 99 ou outro app compatível.",
    val lastError: String? = null,
    val currentOffer: ParsedOffer? = null,
    val lastDetectedAtMs: Long? = null,
    val framesAnalyzed: Int = 0,
    val framesSkippedUnchanged: Int = 0,
    val framesDroppedBusy: Int = 0,
    val offersDetectedCount: Int = 0,
    val offersRepeatedCount: Int = 0,
    val captureHistory: List<CaptureHistoryItem> = emptyList()
)
