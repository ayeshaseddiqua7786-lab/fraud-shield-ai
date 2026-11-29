package com.fraudshield.android

import android.app.NotificationChannel
import android.app.NotificationManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class FraudNotificationListener : NotificationListenerService() {
    private val http = OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).build()

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val prefs = getSharedPreferences("fraud_shield", MODE_PRIVATE)
        if (!prefs.getBoolean("monitoring", false)) return
        val token = prefs.getString("id_token", null) ?: return
        val backend = prefs.getString("backend_url", null) ?: return

        val extras = sbn.notification.extras
        val text = listOf(
            extras.getCharSequence("android.title")?.toString(),
            extras.getCharSequence("android.text")?.toString(),
            extras.getCharSequence("android.bigText")?.toString(),
        ).filterNotNull().joinToString(" ").trim()

        val lower = text.lowercase()
        if (text.isBlank() || lower.contains("otp") || lower.contains("verification code") || lower.contains("one-time")) return

        Thread {
            try {
                val body = JSONObject().put("content", text.take(12000)).toString().toRequestBody("application/json".toMediaType())
                val request = Request.Builder().url("${backend.trimEnd('/')}/api/analyze/message")
                    .addHeader("Authorization", "Bearer $token")
                    .post(body).build()
                http.newCall(request).execute().use { response ->
                    val json = JSONObject(response.body?.string() ?: "{}")
                    val score = json.optInt("risk_score", 0)
                    val level = json.optString("risk_level", "LOW")
                    if (response.isSuccessful && score >= prefs.getInt("risk_threshold", 70) && level != "LOW") {
                        showLocalAlert(level, json.optString("summary", "Suspicious notification detected."))
                    }
                }
            } catch (_: Exception) { }
        }.start()
    }

    private fun showLocalAlert(level: String, summary: String) {
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "fraud_alerts"
        val channel = NotificationChannel(channelId, "Fraud alerts", NotificationManager.IMPORTANCE_HIGH)
        manager.createNotificationChannel(channel)
        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("FRAUD SHIELD ALERT")
            .setContentText(summary)
            .setStyle(NotificationCompat.BigTextStyle().bigText("Risk: $level. $summary"))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        manager.notify(System.currentTimeMillis().toInt(), notification)
    }
}
