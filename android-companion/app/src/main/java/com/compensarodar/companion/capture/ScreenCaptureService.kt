package com.compensarodar.companion.capture

import android.app.Activity
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.IntentCompat
import com.compensarodar.companion.R
import com.compensarodar.companion.link.PwaDeepLinkBuilder
import com.compensarodar.companion.model.ConfirmedOffer
import com.compensarodar.companion.model.ParsedOffer
import com.compensarodar.companion.ocr.LocalOcrEngine
import com.compensarodar.companion.ui.MainActivity
import java.util.Locale
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Foreground Service responsável pela captura contínua autorizada via MediaProjection
 * e OCR local (ML Kit on-device):
 * - Drena fila do ImageReader (descarta frames antigos acumulados)
 * - Nunca sobrepõe tarefas OCR (controlado por ContinuousCaptureProcessor)
 * - Ignora frames inalterados para economizar bateria
 * - Trata FLAG_SECURE, bloqueio de tela, rotação, redimensionamento (Android 14+) e revogação
 */
class ScreenCaptureService : Service() {

    companion object {
        const val ACTION_START = "com.compensarodar.companion.action.START_CAPTURE"
        const val ACTION_STOP = "com.compensarodar.companion.action.STOP_CAPTURE"
        const val ACTION_UPDATE_INTERVAL = "com.compensarodar.companion.action.UPDATE_INTERVAL"
        const val EXTRA_RESULT_CODE = "extra_result_code"
        const val EXTRA_RESULT_DATA = "extra_result_data"
        const val EXTRA_INTERVAL_MS = "extra_interval_ms"

        private const val CHANNEL_ID = "compensa_rodar_capture_channel"
        private const val NOTIFICATION_ID = 3042
        private const val MAX_CAPTURE_DIMENSION_PX = 1080
    }

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var safetyPollJob: Job? = null
    private var readerThread: HandlerThread? = null
    private var readerHandler: Handler? = null

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var ocrEngine: LocalOcrEngine? = null

    private val frameChangeDetector = FrameChangeDetector()
    private val captureProcessor = ContinuousCaptureProcessor(frameChangeDetector = frameChangeDetector)

    @Volatile
    private var intervalMs: Long = 2000L

    @Volatile
    private var isContentVisible: Boolean = true

    @Volatile
    private var captureWidth: Int = 720

    @Volatile
    private var captureHeight: Int = 1280

    @Volatile
    private var captureDensityDpi: Int = 320

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            stopSessionAndService("Autorização de captura encerrada ou revogada pelo sistema.")
        }

        override fun onCapturedContentVisibilityChanged(isVisible: Boolean) {
            isContentVisible = isVisible
            if (!isVisible) {
                CaptureSessionRepository.onStatusUpdate("Conteúdo capturado oculto temporariamente.")
            }
        }

        override fun onCapturedContentResize(width: Int, height: Int) {
            if (width > 0 && height > 0 && mediaProjection != null) {
                recreateDisplaySurfaceIfActive(explicitWidth = width, explicitHeight = height)
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSessionAndService("Captura interrompida pelo motorista.")
                return START_NOT_STICKY
            }
            ACTION_UPDATE_INTERVAL -> {
                intervalMs = intent.getLongExtra(EXTRA_INTERVAL_MS, intervalMs).coerceIn(1000L, 10_000L)
                captureProcessor.minIntervalMs = intervalMs
                CaptureSessionRepository.setScanIntervalMs(intervalMs)
                return START_NOT_STICKY
            }
            ACTION_START -> {
                intervalMs = intent.getLongExtra(EXTRA_INTERVAL_MS, 2000L).coerceIn(1000L, 10_000L)
                captureProcessor.minIntervalMs = intervalMs
                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
                val resultData = IntentCompat.getParcelableExtra(intent, EXTRA_RESULT_DATA, Intent::class.java)

                // Android 14/15 exige startForeground ANTES de invocar getMediaProjection
                promoteToForeground(
                    contentText = "Leitura contínua local ativa — toque para conferir ou interromper.",
                    quickSimulatorUrl = null
                )

                if (resultCode != Activity.RESULT_OK || resultData == null) {
                    stopSessionAndService("Autorização de captura não concedida.")
                    return START_NOT_STICKY
                }

                startMediaProjection(resultCode, resultData)
                return START_NOT_STICKY
            }
            else -> return START_NOT_STICKY
        }
    }

    override fun onDestroy() {
        releaseResources()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        recreateDisplaySurfaceIfActive()
    }

    private fun startMediaProjection(resultCode: Int, data: Intent) {
        releaseCaptureObjectsOnly()
        captureProcessor.reset()

        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val projection = try {
            manager.getMediaProjection(resultCode, data)
        } catch (_: SecurityException) {
            stopSessionAndService("Permissão MediaProjection expirada. Inicie a captura novamente.")
            return
        }

        mediaProjection = projection
        projection.registerCallback(projectionCallback, Handler(Looper.getMainLooper()))

        if (ocrEngine == null) {
            ocrEngine = LocalOcrEngine()
        }

        val thread = HandlerThread("CompensaImageReader").apply { start() }
        readerThread = thread
        readerHandler = Handler(thread.looper)

        createVirtualDisplaySurface()
        CaptureSessionRepository.onSessionStarted(intervalMs)
        startSafetyPollingLoop()
    }

    private fun createVirtualDisplaySurface(explicitWidth: Int? = null, explicitHeight: Int? = null) {
        val projection = mediaProjection ?: return
        computeScaledMetrics(explicitWidth, explicitHeight)

        val reader = ImageReader.newInstance(
            captureWidth,
            captureHeight,
            PixelFormat.RGBA_8888,
            2
        )
        reader.setOnImageAvailableListener(
            { activeReader ->
                onImageAvailableFromSurface(activeReader)
            },
            readerHandler
        )
        imageReader = reader
        virtualDisplay = projection.createVirtualDisplay(
            "CompensaRodarCapture",
            captureWidth,
            captureHeight,
            captureDensityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            reader.surface,
            null,
            readerHandler
        )
    }

    private fun recreateDisplaySurfaceIfActive(explicitWidth: Int? = null, explicitHeight: Int? = null) {
        if (mediaProjection == null) return
        virtualDisplay?.release()
        virtualDisplay = null
        imageReader?.close()
        imageReader = null
        createVirtualDisplaySurface(explicitWidth, explicitHeight)
    }

    private fun computeScaledMetrics(explicitWidth: Int? = null, explicitHeight: Int? = null) {
        val metrics = resources.displayMetrics
        val rawW = explicitWidth?.coerceAtLeast(360) ?: if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val wm = getSystemService(WindowManager::class.java)
            wm.currentWindowMetrics.bounds.width().coerceAtLeast(360)
        } else {
            metrics.widthPixels.coerceAtLeast(360)
        }
        val rawH = explicitHeight?.coerceAtLeast(640) ?: if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val wm = getSystemService(WindowManager::class.java)
            wm.currentWindowMetrics.bounds.height().coerceAtLeast(640)
        } else {
            metrics.heightPixels.coerceAtLeast(640)
        }

        val maxRaw = maxOf(rawW, rawH)
        val scale = if (maxRaw > MAX_CAPTURE_DIMENSION_PX) {
            MAX_CAPTURE_DIMENSION_PX.toFloat() / maxRaw.toFloat()
        } else {
            1f
        }

        captureWidth = (rawW * scale).toInt().coerceAtLeast(240)
        captureHeight = (rawH * scale).toInt().coerceAtLeast(320)
        captureDensityDpi = metrics.densityDpi.coerceAtLeast(160)
    }

    /**
     * Listener reativo do ImageReader: sempre drena frames acumulados (acquireLatestImage)
     * e descarta imediatamente se o OCR estiver ocupado, evitando fila e gasto de bateria.
     */
    private fun onImageAvailableFromSurface(reader: ImageReader) {
        if (!shouldCaptureNow()) {
            drainStaleImage(reader)
            return
        }
        if (captureProcessor.isBusy()) {
            drainStaleImage(reader)
            CaptureSessionRepository.onFrameDroppedBusy()
            return
        }
        val bitmap = acquireCroppedBitmap(reader) ?: return
        dispatchBitmapToProcessor(bitmap)
    }

    /**
     * Loop de segurança periódico para telas que pararam de redesenhar depois que a oferta apareceu.
     */
    private fun startSafetyPollingLoop() {
        safetyPollJob?.cancel()
        safetyPollJob = serviceScope.launch {
            delay(800L)
            while (isActive && mediaProjection != null) {
                try {
                    val reader = imageReader
                    if (reader != null && shouldCaptureNow() && !captureProcessor.isBusy()) {
                        val bitmap = acquireCroppedBitmap(reader)
                        if (bitmap != null) {
                            dispatchBitmapToProcessor(bitmap)
                        }
                    }
                } catch (_: SecurityException) {
                    CaptureSessionRepository.onCaptureError(
                        "Tela protegida ou permissão revogada durante a leitura."
                    )
                } catch (_: OutOfMemoryError) {
                    CaptureSessionRepository.onCaptureError(
                        "Memória baixa ao processar frame; aguardando próximo ciclo."
                    )
                } catch (_: Throwable) {
                    // Evita derrubar o serviço em falhas pontuais
                }
                delay(intervalMs)
            }
        }
    }

    private fun dispatchBitmapToProcessor(bitmap: Bitmap) {
        val engine = ocrEngine
        if (engine == null) {
            if (!bitmap.isRecycled) bitmap.recycle()
            return
        }

        serviceScope.launch {
            try {
                val signature = frameChangeDetector.computeLumaSignature(bitmap)
                val result = captureProcessor.processFrame(
                    signature = signature,
                    recognizeText = { engine.recognizeText(bitmap) },
                    tryEmitOffer = { parsed -> CaptureSessionRepository.onOfferRecognized(parsed) }
                )
                handleFrameResult(result)
            } finally {
                if (!bitmap.isRecycled) {
                    bitmap.recycle()
                }
            }
        }
    }

    private fun handleFrameResult(result: FrameProcessResult) {
        when (result.outcome) {
            FrameProcessOutcome.DROPPED_BUSY -> CaptureSessionRepository.onFrameDroppedBusy()
            FrameProcessOutcome.THROTTLED_INTERVAL -> Unit
            FrameProcessOutcome.SKIPPED_UNCHANGED -> CaptureSessionRepository.onFrameSkippedUnchanged()
            FrameProcessOutcome.PROTECTED_BLACK_FRAME -> {
                CaptureSessionRepository.onCaptureError(
                    result.errorMessage ?: "Tela protegida (FLAG_SECURE) detectada."
                )
            }
            FrameProcessOutcome.OCR_ERROR -> {
                CaptureSessionRepository.onCaptureError(
                    result.errorMessage ?: "Erro pontual no OCR local."
                )
            }
            FrameProcessOutcome.NO_OFFER_ON_SCREEN -> CaptureSessionRepository.onFrameAnalyzed()
            FrameProcessOutcome.OFFER_REPEATED -> CaptureSessionRepository.onFrameAnalyzed()
            FrameProcessOutcome.OFFER_DETECTED,
            FrameProcessOutcome.OFFER_INCOMPLETE -> {
                CaptureSessionRepository.onFrameAnalyzed()
                val offer = result.offer ?: return
                val quickUrl = buildQuickSimulatorUrl(offer)
                val fareTxt = offer.fareBrl?.let { String.format(Locale("pt", "BR"), "R$ %.2f", it) } ?: "Nova oferta"
                val platTxt = offer.platform ?: "Corrida"
                val notifText = if (result.outcome == FrameProcessOutcome.OFFER_INCOMPLETE) {
                    "$platTxt • $fareTxt (conferir campos) — toque para revisar."
                } else {
                    "$platTxt • $fareTxt — toque para abrir no Simulador."
                }
                updateNotification(notifText, quickUrl)
            }
        }
    }

    private fun buildQuickSimulatorUrl(offer: ParsedOffer): String? {
        val fare = offer.fareBrl ?: return null
        if (fare <= 0.0) return null
        val confirmed = ConfirmedOffer(
            platform = offer.platform ?: "Uber",
            fareBrl = fare,
            pickupDistanceKm = offer.pickupDistanceKm,
            tripDistanceKm = offer.tripDistanceKm,
            pickupTimeMin = offer.pickupTimeMin,
            tripTimeMin = offer.tripTimeMin,
            pendingFields = offer.fieldsNeedingReview,
            hints = offer.additionalHints,
            capturedAtMs = offer.capturedAtMs
        )
        return PwaDeepLinkBuilder.buildOfferUrl(confirmed).getOrNull()
    }

    private fun shouldCaptureNow(): Boolean {
        if (!isContentVisible) return false
        val power = getSystemService(Context.POWER_SERVICE) as PowerManager
        if (!power.isInteractive) return false
        val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if (keyguard.isKeyguardLocked) return false
        return true
    }

    private fun drainStaleImage(reader: ImageReader) {
        try {
            reader.acquireLatestImage()?.close()
        } catch (_: Throwable) {
            // Ignora fila vazia ou reader encerrado
        }
    }

    private fun acquireCroppedBitmap(reader: ImageReader): Bitmap? {
        var image: Image? = null
        var rawBitmap: Bitmap? = null
        return try {
            image = reader.acquireLatestImage() ?: return null
            val planes = image.planes
            if (planes.isEmpty()) return null

            val plane = planes[0]
            val buffer = plane.buffer
            val pixelStride = plane.pixelStride
            val rowStride = plane.rowStride
            val rowPadding = rowStride - pixelStride * image.width
            val paddedWidth = image.width + (if (pixelStride > 0) rowPadding / pixelStride else 0)

            rawBitmap = Bitmap.createBitmap(paddedWidth, image.height, Bitmap.Config.ARGB_8888)
            rawBitmap.copyPixelsFromBuffer(buffer)

            if (paddedWidth == image.width) {
                rawBitmap.also { rawBitmap = null }
            } else {
                Bitmap.createBitmap(rawBitmap, 0, 0, image.width, image.height)
            }
        } catch (_: Throwable) {
            null
        } finally {
            rawBitmap?.let {
                if (!it.isRecycled) it.recycle()
            }
            image?.close()
        }
    }

    private fun stopSessionAndService(reason: String) {
        CaptureSessionRepository.onSessionStopped(reason)
        releaseResources()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun releaseCaptureObjectsOnly() {
        safetyPollJob?.cancel()
        safetyPollJob = null
        virtualDisplay?.release()
        virtualDisplay = null
        imageReader?.setOnImageAvailableListener(null, null)
        imageReader?.close()
        imageReader = null
        readerThread?.quitSafely()
        readerThread = null
        readerHandler = null
        mediaProjection?.unregisterCallback(projectionCallback)
        mediaProjection?.stop()
        mediaProjection = null
    }

    private fun releaseResources() {
        releaseCaptureObjectsOnly()
        ocrEngine?.close()
        ocrEngine = null
        captureProcessor.reset()
    }

    private fun promoteToForeground(contentText: String, quickSimulatorUrl: String?) {
        val notification = buildNotification(contentText, quickSimulatorUrl)
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        } else {
            0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
    }

    private fun updateNotification(contentText: String, quickSimulatorUrl: String?) {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, buildNotification(contentText, quickSimulatorUrl))
    }

    private fun buildNotification(contentText: String, quickSimulatorUrl: String?): Notification {
        val openAppIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPendingIntent = PendingIntent.getActivity(
            this,
            0,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, ScreenCaptureService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPendingIntent = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher_companion)
            .setContentTitle(getString(R.string.notification_title))
            .setContentText(contentText)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openPendingIntent)
            .addAction(0, getString(R.string.btn_stop_capture), stopPendingIntent)
            .setPriority(NotificationCompat.PRIORITY_LOW)

        if (!quickSimulatorUrl.isNullOrBlank()) {
            val simIntent = Intent(Intent.ACTION_VIEW, Uri.parse(quickSimulatorUrl)).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            val simPendingIntent = PendingIntent.getActivity(
                this,
                2,
                simIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            builder.addAction(0, getString(R.string.notification_action_simulator), simPendingIntent)
        }

        return builder.build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.notification_channel_desc)
            }
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }
    }
}
