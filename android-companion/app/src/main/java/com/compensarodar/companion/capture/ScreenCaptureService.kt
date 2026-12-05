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
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.IntentCompat
import com.compensarodar.companion.R
import com.compensarodar.companion.ocr.LocalOcrEngine
import com.compensarodar.companion.parser.OfferTextParser
import com.compensarodar.companion.ui.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Foreground Service responsável pela sessão autorizada de captura via MediaProjection
 * e OCR local periódico, sempre com notificação persistente e parada imediata.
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
    private var captureJob: Job? = null

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var ocrEngine: LocalOcrEngine? = null
    private val frameChangeDetector = FrameChangeDetector()

    @Volatile
    private var intervalMs: Long = 2500L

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
                CaptureSessionRepository.setScanIntervalMs(intervalMs)
                return START_NOT_STICKY
            }
            ACTION_START -> {
                intervalMs = intent.getLongExtra(EXTRA_INTERVAL_MS, 2500L).coerceIn(1000L, 10_000L)
                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
                val resultData = IntentCompat.getParcelableExtra(intent, EXTRA_RESULT_DATA, Intent::class.java)

                // Chama startForeground antes de obter o MediaProjection (exigência Android 14/15)
                promoteToForeground(
                    "Leitura local de ofertas ativa — toque para conferir ou interromper."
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
        frameChangeDetector.reset()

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

        createVirtualDisplaySurface()
        CaptureSessionRepository.onSessionStarted(intervalMs)
        startAnalysisLoop()
    }

    private fun createVirtualDisplaySurface() {
        val projection = mediaProjection ?: return
        computeScaledMetrics()

        val reader = ImageReader.newInstance(
            captureWidth,
            captureHeight,
            PixelFormat.RGBA_8888,
            2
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
            null
        )
    }

    private fun recreateDisplaySurfaceIfActive() {
        if (mediaProjection == null) return
        virtualDisplay?.release()
        virtualDisplay = null
        imageReader?.close()
        imageReader = null
        createVirtualDisplaySurface()
    }

    private fun computeScaledMetrics() {
        val metrics = resources.displayMetrics
        val rawW = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val wm = getSystemService(WindowManager::class.java)
            wm.currentWindowMetrics.bounds.width().coerceAtLeast(360)
        } else {
            metrics.widthPixels.coerceAtLeast(360)
        }
        val rawH = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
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

    private fun startAnalysisLoop() {
        captureJob?.cancel()
        captureJob = serviceScope.launch {
            // Aguarda um curto período inicial para o motorista alternar de aplicativo
            delay(800L)
            while (isActive && mediaProjection != null) {
                try {
                    if (shouldCaptureNow()) {
                        processLatestFrame()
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
                    // Evita derrubar o serviço em falhas pontuais de frame ou OCR
                }
                delay(intervalMs)
            }
        }
    }

    private fun shouldCaptureNow(): Boolean {
        if (!isContentVisible) return false
        val power = getSystemService(Context.POWER_SERVICE) as PowerManager
        if (!power.isInteractive) return false
        val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if (keyguard.isKeyguardLocked) return false
        return true
    }

    private suspend fun processLatestFrame() {
        val reader = imageReader ?: return
        val engine = ocrEngine ?: return

        val bitmap = acquireCroppedBitmap(reader) ?: return
        try {
            if (!frameChangeDetector.hasRelevantChange(bitmap)) {
                return
            }
            val recognizedText = engine.recognizeText(bitmap)
            if (recognizedText.isBlank()) return

            val parsed = OfferTextParser.parse(recognizedText)
            if (parsed.isLikelyOffer) {
                val emitted = CaptureSessionRepository.onOfferRecognized(parsed)
                if (emitted) {
                    updateNotificationText("Nova oferta detectada — abra o Compensa Rodar? para conferir.")
                }
            }
        } finally {
            if (!bitmap.isRecycled) {
                bitmap.recycle()
            }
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
        captureJob?.cancel()
        captureJob = null
        virtualDisplay?.release()
        virtualDisplay = null
        imageReader?.close()
        imageReader = null
        mediaProjection?.unregisterCallback(projectionCallback)
        mediaProjection?.stop()
        mediaProjection = null
    }

    private fun releaseResources() {
        releaseCaptureObjectsOnly()
        ocrEngine?.close()
        ocrEngine = null
        frameChangeDetector.reset()
    }

    private fun promoteToForeground(contentText: String) {
        val notification = buildNotification(contentText)
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        } else {
            0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
    }

    private fun updateNotificationText(contentText: String) {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, buildNotification(contentText))
    }

    private fun buildNotification(contentText: String): Notification {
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

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher_companion)
            .setContentTitle(getString(R.string.notification_title))
            .setContentText(contentText)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openPendingIntent)
            .addAction(0, getString(R.string.btn_stop_capture), stopPendingIntent)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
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
