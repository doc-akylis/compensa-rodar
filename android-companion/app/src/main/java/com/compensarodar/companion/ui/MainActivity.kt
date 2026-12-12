package com.compensarodar.companion.ui

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.compensarodar.companion.R
import com.compensarodar.companion.capture.CaptureSessionRepository
import com.compensarodar.companion.capture.ScreenCaptureService
import com.compensarodar.companion.databinding.ActivityMainBinding
import com.compensarodar.companion.link.PwaDeepLinkBuilder
import com.compensarodar.companion.model.CaptureHistoryStatus
import com.compensarodar.companion.model.CaptureStatus
import com.compensarodar.companion.model.ConfirmedOffer
import com.compensarodar.companion.model.FieldConfidence
import com.compensarodar.companion.model.ParsedOffer
import com.compensarodar.companion.model.ReviewField
import com.compensarodar.companion.parser.OfferTextParser
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.launch

/**
 * Interface principal do Compensa Rodar? Leitor (Android Companion).
 * Gerencia autorização oficial MediaProjection, captura contínua local com 7 estados visíveis,
 * conferência com nível de confiança por campo e encaminhamento ao simulador oficial do PWA.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private var renderedFingerprint: String? = null
    private var currentParsedOffer: ParsedOffer? = null

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {
            requestScreenCaptureConsent()
        }

    private val mediaProjectionLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            CaptureSessionRepository.setPermissionPending(false)
            if (result.resultCode == Activity.RESULT_OK && result.data != null) {
                val intervalMs = selectedIntervalMs()
                val startIntent = Intent(this, ScreenCaptureService::class.java).apply {
                    action = ScreenCaptureService.ACTION_START
                    putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, result.resultCode)
                    putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, result.data)
                    putExtra(ScreenCaptureService.EXTRA_INTERVAL_MS, intervalMs)
                }
                ContextCompat.startForegroundService(this, startIntent)
            } else {
                CaptureSessionRepository.onSessionStopped(
                    "Autorização de captura cancelada pelo usuário. Nenhuma tela foi lida."
                )
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        setupListeners()
        observeSessionState()
    }

    private fun setupListeners() {
        binding.btnStartCapture.setOnClickListener {
            startCaptureWithConsent()
        }

        binding.btnStopCapture.setOnClickListener {
            val stopIntent = Intent(this, ScreenCaptureService::class.java).apply {
                action = ScreenCaptureService.ACTION_STOP
            }
            startService(stopIntent)
        }

        binding.rgScanInterval.setOnCheckedChangeListener { _, _ ->
            val interval = selectedIntervalMs()
            CaptureSessionRepository.setScanIntervalMs(interval)
            if (CaptureSessionRepository.state.value.isCapturing) {
                val updateIntent = Intent(this, ScreenCaptureService::class.java).apply {
                    action = ScreenCaptureService.ACTION_UPDATE_INTERVAL
                    putExtra(ScreenCaptureService.EXTRA_INTERVAL_MS, interval)
                }
                startService(updateIntent)
            }
        }

        binding.btnSendToPwa.setOnClickListener {
            confirmAndOpenPwa()
        }

        binding.btnIgnoreOffer.setOnClickListener {
            renderedFingerprint = null
            currentParsedOffer = null
            CaptureSessionRepository.ignoreCurrentOffer()
        }

        binding.btnSimulateOfferDemo.setOnClickListener {
            val sampleOcrText = """
                UberX • Viagem
                R$ 28,50
                Dinâmico + R$ 4,00
                2 min (1,5 km) de distância
                Viagem: 20 min (8,5 km)
                ★ 4,94
            """.trimIndent()
            val parsed = OfferTextParser.parse(sampleOcrText)
            CaptureSessionRepository.submitSimulatedOfferForDemo(parsed)
        }

        binding.btnReopenLastCapture.setOnClickListener {
            val latest = CaptureSessionRepository.state.value.captureHistory.firstOrNull()
            if (latest != null) {
                renderedFingerprint = null
                CaptureSessionRepository.reopenHistoryItem(latest.id)
            }
        }

        binding.btnClearHistory.setOnClickListener {
            CaptureSessionRepository.clearHistory()
        }
    }

    private fun startCaptureWithConsent() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                return
            }
        }
        requestScreenCaptureConsent()
    }

    private fun requestScreenCaptureConsent() {
        CaptureSessionRepository.setPermissionPending(true)
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        mediaProjectionLauncher.launch(manager.createScreenCaptureIntent())
    }

    private fun selectedIntervalMs(): Long = when (binding.rgScanInterval.checkedRadioButtonId) {
        R.id.rbIntervalFast -> 1500L
        R.id.rbIntervalEco -> 4000L
        else -> 2000L
    }

    private fun observeSessionState() {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                CaptureSessionRepository.state.collect { state ->
                    binding.tvStatusTitle.text = state.captureStatus.label
                    binding.tvStatusBadge.text = when (state.captureStatus) {
                        CaptureStatus.AWAITING_AUTHORIZATION -> "AGUARDANDO"
                        CaptureStatus.ACTIVE -> "ATIVA"
                        CaptureStatus.OFFER_IDENTIFIED -> "OFERTA"
                        CaptureStatus.OFFER_REPEATED -> "REPETIDA"
                        CaptureStatus.INCOMPLETE_DATA -> "REVISAR"
                        CaptureStatus.READ_ERROR -> "AVISO"
                        CaptureStatus.STOPPED -> "PARADA"
                    }
                    binding.tvStatusBadge.setBackgroundResource(
                        if (state.isCapturing) R.drawable.bg_badge_active else R.drawable.bg_badge_inactive
                    )
                    binding.tvStatusDescription.text = state.statusMessage

                    if (state.isCapturing || state.framesAnalyzed > 0 || state.framesSkippedUnchanged > 0) {
                        binding.tvCaptureMetrics.visibility = View.VISIBLE
                        binding.tvCaptureMetrics.text =
                            "Leituras OCR: ${state.framesAnalyzed} • Pulados (tela igual): ${state.framesSkippedUnchanged} • Descartados: ${state.framesDroppedBusy} • Repetidas: ${state.offersRepeatedCount}"
                    } else {
                        binding.tvCaptureMetrics.visibility = View.GONE
                    }

                    if (state.lastError.isNullOrBlank()) {
                        binding.tvCaptureError.visibility = View.GONE
                    } else {
                        binding.tvCaptureError.visibility = View.VISIBLE
                        binding.tvCaptureError.text = state.lastError
                    }

                    if (state.captureHistory.isEmpty()) {
                        binding.cardCaptureHistory.visibility = View.GONE
                    } else {
                        binding.cardCaptureHistory.visibility = View.VISIBLE
                        val timeFmt = SimpleDateFormat("HH:mm:ss", Locale("pt", "BR"))
                        val lines = state.captureHistory.take(5).map { item ->
                            val hora = timeFmt.format(Date(item.detectedAtMs))
                            val plat = item.offer.platform ?: "App"
                            val fare = item.offer.fareBrl?.let { "R$ ${formatDecimalBr(it)}" } ?: "—"
                            val st = when (item.status) {
                                CaptureHistoryStatus.DETECTED -> "Aguardando"
                                CaptureHistoryStatus.SENT_TO_PWA -> "Enviada"
                                CaptureHistoryStatus.IGNORED -> "Ignorada"
                            }
                            "• [$hora] $plat • $fare • $st"
                        }
                        binding.tvCaptureHistoryList.text = lines.joinToString("\n")
                    }

                    binding.btnStartCapture.isEnabled = !state.isCapturing && !state.permissionPending
                    binding.btnStopCapture.isEnabled = state.isCapturing

                    val offer = state.currentOffer
                    currentParsedOffer = offer
                    if (offer == null) {
                        binding.cardReviewOffer.visibility = View.GONE
                        renderedFingerprint = null
                    } else {
                        binding.cardReviewOffer.visibility = View.VISIBLE
                        val key = "${offer.fingerprint}@${offer.capturedAtMs}"
                        if (renderedFingerprint != key) {
                            renderedFingerprint = key
                            populateReviewCard(offer)
                        }
                    }
                }
            }
        }
    }

    private fun populateReviewCard(offer: ParsedOffer) {
        when (offer.platform) {
            "99" -> binding.rgPlatform.check(R.id.rbPlat99)
            "InDrive" -> binding.rgPlatform.check(R.id.rbPlatInDrive)
            "Particular" -> binding.rgPlatform.check(R.id.rbPlatParticular)
            else -> binding.rgPlatform.check(R.id.rbPlatUber)
        }

        binding.etFareBrl.setText(offer.fareBrl?.let { formatDecimalBr(it) } ?: "")
        binding.etPickupKm.setText(offer.pickupDistanceKm?.let { formatDecimalBr(it) } ?: "")
        binding.etTripKm.setText(offer.tripDistanceKm?.let { formatDecimalBr(it) } ?: "")
        binding.etPickupMin.setText(offer.pickupTimeMin?.toString() ?: "")
        binding.etTripMin.setText(offer.tripTimeMin?.toString() ?: "")

        val hora = SimpleDateFormat("HH:mm:ss", Locale("pt", "BR")).format(Date(offer.capturedAtMs))
        val confResumo = listOf(
            "Valor: ${confidenceLabel(offer.fieldConfidence[ReviewField.FARE])}",
            "Distância: ${confidenceLabel(offer.fieldConfidence[ReviewField.DISTANCE])}",
            "Tempo: ${confidenceLabel(offer.fieldConfidence[ReviewField.TIME])}"
        ).joinToString(" • ")
        binding.tvOfferMeta.text = "Capturada às $hora • Confiança: $confResumo"

        val alerts = mutableListOf<String>()
        if (offer.fieldsNeedingReview.isNotEmpty()) {
            val labels = offer.fieldsNeedingReview.map { field ->
                when (field) {
                    ReviewField.FARE -> "Valor"
                    ReviewField.DISTANCE -> "Distância"
                    ReviewField.TIME -> "Tempo"
                    ReviewField.PLATFORM -> "Plataforma"
                }
            }
            alerts.add("Campos para conferir: ${labels.joinToString(", ")}.")
        }
        alerts.addAll(offer.warnings)

        if (alerts.isNotEmpty()) {
            binding.tvReviewAlerts.visibility = View.VISIBLE
            binding.tvReviewAlerts.text = alerts.joinToString("\n• ", prefix = "• ")
        } else {
            binding.tvReviewAlerts.visibility = View.GONE
            binding.tvReviewAlerts.text = ""
        }

        if (offer.additionalHints.isNotEmpty()) {
            binding.tvAdditionalHints.visibility = View.VISIBLE
            binding.tvAdditionalHints.text = "Observações: ${offer.additionalHints.joinToString(" • ")}"
        } else {
            binding.tvAdditionalHints.visibility = View.GONE
            binding.tvAdditionalHints.text = ""
        }
    }

    private fun confidenceLabel(conf: FieldConfidence?): String = when (conf) {
        FieldConfidence.HIGH -> "Alta"
        FieldConfidence.MEDIUM -> "Média"
        FieldConfidence.LOW -> "Baixa (revisar)"
        FieldConfidence.MISSING, null -> "Ausente"
    }

    private fun confirmAndOpenPwa() {
        val platform = when (binding.rgPlatform.checkedRadioButtonId) {
            R.id.rbPlat99 -> "99"
            R.id.rbPlatInDrive -> "InDrive"
            R.id.rbPlatParticular -> "Particular"
            else -> "Uber"
        }

        val fare = OfferTextParser.parseFlexibleNumber(binding.etFareBrl.text?.toString().orEmpty())
        if (fare == null || fare <= 0.0) {
            binding.etFareBrl.error = "Informe um valor válido (> 0)"
            Toast.makeText(this, "Confira o valor da corrida antes de enviar.", Toast.LENGTH_SHORT).show()
            return
        }

        val pickupKmText = binding.etPickupKm.text?.toString().orEmpty().trim()
        val tripKmText = binding.etTripKm.text?.toString().orEmpty().trim()
        val pickupMinText = binding.etPickupMin.text?.toString().orEmpty().trim()
        val tripMinText = binding.etTripMin.text?.toString().orEmpty().trim()

        val pickupKm = if (pickupKmText.isEmpty()) null else OfferTextParser.parseFlexibleNumber(pickupKmText)
        val tripKm = if (tripKmText.isEmpty()) null else OfferTextParser.parseFlexibleNumber(tripKmText)
        val pickupMin = if (pickupMinText.isEmpty()) null else OfferTextParser.parseFlexibleNumber(pickupMinText)?.toInt()
        val tripMin = if (tripMinText.isEmpty()) null else OfferTextParser.parseFlexibleNumber(tripMinText)?.toInt()

        if ((pickupKmText.isNotEmpty() && (pickupKm == null || pickupKm < 0.0)) ||
            (tripKmText.isNotEmpty() && (tripKm == null || tripKm < 0.0)) ||
            (pickupMinText.isNotEmpty() && (pickupMin == null || pickupMin < 0)) ||
            (tripMinText.isNotEmpty() && (tripMin == null || tripMin < 0))
        ) {
            Toast.makeText(this, "Há distância ou tempo inválido na conferência.", Toast.LENGTH_SHORT).show()
            return
        }

        val pending = mutableSetOf<ReviewField>()
        if (pickupKm == null && tripKm == null) pending.add(ReviewField.DISTANCE)
        if (pickupMin == null && tripMin == null) pending.add(ReviewField.TIME)

        val confirmed = ConfirmedOffer(
            platform = platform,
            fareBrl = fare,
            pickupDistanceKm = pickupKm,
            tripDistanceKm = tripKm,
            pickupTimeMin = pickupMin,
            tripTimeMin = tripMin,
            pendingFields = pending,
            hints = currentParsedOffer?.additionalHints.orEmpty(),
            capturedAtMs = currentParsedOffer?.capturedAtMs ?: System.currentTimeMillis()
        )

        val linkResult = PwaDeepLinkBuilder.buildOfferUrl(confirmed)
        linkResult.onSuccess { url ->
            try {
                val viewIntent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                startActivity(viewIntent)
                renderedFingerprint = null
                currentParsedOffer = null
                CaptureSessionRepository.clearCurrentOfferAfterHandoff()
            } catch (_: ActivityNotFoundException) {
                Toast.makeText(
                    this,
                    "Nenhum navegador instalado para abrir o Compensa Rodar?.",
                    Toast.LENGTH_LONG
                ).show()
            }
        }.onFailure { err ->
            Toast.makeText(this, err.message ?: "Dados inválidos para envio.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun formatDecimalBr(value: Double): String =
        String.format(Locale.US, "%.2f", value)
            .trimEnd('0')
            .trimEnd('.')
            .replace('.', ',')
}
