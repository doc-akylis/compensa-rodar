package com.compensarodar.companion.model

enum class ReviewField {
    FARE,
    DISTANCE,
    TIME,
    PLATFORM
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
    val pickupTimeMin: Int?,
    val tripTimeMin: Int?,
    val isLikelyOffer: Boolean,
    val fieldsNeedingReview: Set<ReviewField>,
    val warnings: List<String>,
    val additionalHints: List<String>,
    val fingerprint: String
)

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
    val hints: List<String> = emptyList()
)

data class CaptureUiState(
    val isCapturing: Boolean = false,
    val permissionPending: Boolean = false,
    val scanIntervalMs: Long = 2500L,
    val statusMessage: String = "Captura parada. Inicie quando abrir seu app de corridas.",
    val lastError: String? = null,
    val currentOffer: ParsedOffer? = null,
    val lastDetectedAtMs: Long? = null,
    val captureHistory: List<CaptureHistoryItem> = emptyList()
)
