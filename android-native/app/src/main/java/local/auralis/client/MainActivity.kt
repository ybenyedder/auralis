package local.auralis.client

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.core.content.ContextCompat
import local.auralis.client.playback.ShazamBubbleService
import local.auralis.client.ui.AppRoot
import local.auralis.client.ui.AppViewModel

class MainActivity : ComponentActivity() {

    private val vm: AppViewModel by viewModels()

    // Android 13+ requires the POST_NOTIFICATIONS grant before the media notification
    // (lock-screen transport controls) can show.
    private val notifPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { /* result ignored */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            notifPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        // The in-app nav stack + overlays consume Back; only at HOME with an empty
        // back stack and no open fullscreen/overlays does the system default apply
        // (leave the app). The callback is enabled dynamically so predictive back
        // knows when Back will actually close the app.
        val backCallback = object : OnBackPressedCallback(/* enabled = */ false) {
            override fun handleOnBackPressed() {
                vm.back()
            }
        }
        onBackPressedDispatcher.addCallback(this, backCallback)

        setContent {
            val ui by vm.ui.collectAsState()
            val playback by vm.playback.collectAsState()
            SideEffect { backCallback.isEnabled = ui.hasBackDestination(hasCurrentTrack = playback.currentId != null) }
            AppRoot(vm)
        }

        handleBubbleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleBubbleIntent(intent)
    }

    /** "Bulle Shazam" result notifications deep-link here with a play/queue
     *  trackhash ("Lire" / "Ajouter à la file" on a library match). */
    private fun handleBubbleIntent(intent: Intent?) {
        intent ?: return
        intent.getStringExtra(ShazamBubbleService.EXTRA_PLAY_TRACK)?.let { vm.playBubbleMatch(it) }
        intent.getStringExtra(ShazamBubbleService.EXTRA_QUEUE_TRACK)?.let { vm.queueBubbleMatch(it) }
    }
}
