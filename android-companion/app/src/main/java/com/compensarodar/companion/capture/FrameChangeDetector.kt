package com.compensarodar.companion.capture

import android.graphics.Bitmap
import kotlin.math.abs

/**
 * Compara rapidamente frames reduzidos (grade 16x16 de luminância em memória)
 * para evitar executar OCR repetidamente quando a tela não mudou e identificar
 * frames completamente pretos (típicos de telas protegidas por FLAG_SECURE).
 */
class FrameChangeDetector(
    private val meanDiffThreshold: Double = 7.5,
    private val protectedBlackMaxLuma: Int = 3
) {
    private var previousSignature: IntArray? = null

    fun hasRelevantChange(bitmap: Bitmap): Boolean {
        return hasRelevantChange(computeLumaSignature(bitmap))
    }

    /**
     * Versão pura testável em JVM sobre assinatura de luminância (0..255).
     */
    fun hasRelevantChange(current: IntArray): Boolean {
        val prev = previousSignature
        previousSignature = current.copyOf()

        if (prev == null || prev.size != current.size) {
            return true
        }

        var totalDiff = 0L
        for (i in current.indices) {
            totalDiff += abs(current[i] - prev[i])
        }
        val meanDiff = totalDiff.toDouble() / current.size
        return meanDiff >= meanDiffThreshold
    }

    /**
     * Detecta quadro completamente preto/vazio (comum quando o app alvo aplica FLAG_SECURE).
     */
    fun isLikelyProtectedBlackFrame(signature: IntArray): Boolean {
        if (signature.isEmpty()) return true
        for (luma in signature) {
            if (luma > protectedBlackMaxLuma) {
                return false
            }
        }
        return true
    }

    fun computeLumaSignature(bitmap: Bitmap): IntArray {
        val gridSize = 16
        val signature = IntArray(gridSize * gridSize)
        val stepX = maxOf(1, bitmap.width / gridSize)
        val stepY = maxOf(1, bitmap.height / gridSize)

        var idx = 0
        for (gy in 0 until gridSize) {
            val y = minOf(bitmap.height - 1, gy * stepY)
            for (gx in 0 until gridSize) {
                val x = minOf(bitmap.width - 1, gx * stepX)
                val pixel = bitmap.getPixel(x, y)
                val r = (pixel shr 16) and 0xFF
                val g = (pixel shr 8) and 0xFF
                val b = pixel and 0xFF
                signature[idx++] = (r * 30 + g * 59 + b * 11) / 100
            }
        }
        return signature
    }

    fun reset() {
        previousSignature = null
    }
}
