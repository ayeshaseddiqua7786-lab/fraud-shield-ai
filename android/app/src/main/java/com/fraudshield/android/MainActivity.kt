package com.fraudshield.android

import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider

class MainActivity : ComponentActivity() {
    private val auth by lazy { FirebaseAuth.getInstance() }
    private val prefs by lazy { getSharedPreferences("fraud_shield", MODE_PRIVATE) }

    private val googleSignIn = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val account = GoogleSignIn.getSignedInAccountFromIntent(result.data).result
        val credential = GoogleAuthProvider.getCredential(account.idToken, null)
        auth.signInWithCredential(credential).addOnSuccessListener { task ->
            task.user?.getIdToken(false)?.addOnSuccessListener { prefs.edit().putString("id_token", it.token).apply() }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var monitoring by remember { mutableStateOf(prefs.getBoolean("monitoring", false)) }
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) {
                    Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text("Fraud Shield Companion", style = MaterialTheme.typography.headlineSmall)
                        Text("Connect this device to your existing Fraud Shield account.")
                        Button(onClick = { startGoogleSignIn() }) { Text("Connect with Google") }
                        Button(onClick = {
                            startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTTER_SETTINGS"))
                        }) { Text("Review notification access") }
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Button(onClick = {
                                monitoring = true
                                prefs.edit().putBoolean("monitoring", true).apply()
                            }, enabled = !monitoring) { Text("Start monitoring") }
                            Button(onClick = {
                                monitoring = false
                                prefs.edit().putBoolean("monitoring", false).apply()
                            }, enabled = monitoring) { Text("Pause") }
                        }
                        Button(onClick = {
                            prefs.edit().clear().apply()
                            auth.signOut()
                            monitoring = false
                        }) { Text("Disconnect device") }
                        Text(if (monitoring) "Monitoring is active" else "Monitoring is paused")
                    }
                }
            }
        }
    }

    private fun startGoogleSignIn() {
        val options = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(getString(R.string.default_web_client_id))
            .requestEmail()
            .build()
        googleSignIn.launch(GoogleSignIn.getClient(this, options).signInIntent)
    }
}
