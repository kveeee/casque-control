package expo.modules.casqueaudio

import android.content.Context
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CasqueAudioModule : Module() {
  private var audioManager: AudioManager? = null
  private var deviceCallback: AudioDeviceCallback? = null

  override fun definition() = ModuleDefinition {
    Name("CasqueAudio")
    Events("onCasqueDevices")

    OnCreate {
      audioManager = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    }

    OnDestroy {
      deviceCallback?.let { audioManager?.unregisterAudioDeviceCallback(it) }
      deviceCallback = null
    }

    Function("listOutputs") {
      return@Function listOutputs()
    }

    Function("startWatch") {
      startWatch()
      return@Function true
    }
  }

  private fun listOutputs(): List<Map<String, Any>> {
    val am = audioManager ?: return emptyList()
    // 0.7.15 : déduplication. Android renvoie le MÊME casque physique une fois par profil
    // (A2DP + SCO/BLE), parfois avec des AudioDeviceInfo distincts — d'où « oraimo ×2 »
    // et les autres appareils ×3 vus par l'utilisateur. On regroupe par nom de produit
    // et on garde la ligne la plus représentative (Bluetooth > filaire > autre).
    val byName = LinkedHashMap<String, Map<String, Any>>()
    for (d in am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
      val isBt = d.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
        d.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
        d.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
        d.type == AudioDeviceInfo.TYPE_BLE_SPEAKER
      val isWired = d.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
        d.type == AudioDeviceInfo.TYPE_WIRED_HEADSET
      val row = HashMap<String, Any>()
      row["id"] = d.id
      row["name"] = d.productName?.toString() ?: "Sortie audio"
      row["type"] = d.type
      row["bluetooth"] = isBt
      row["wired"] = isWired
      val key = (row["name"] as String).trim().lowercase()
      val prev = byName[key]
      val prevBt = prev?.get("bluetooth") == true
      val prevWired = prev?.get("wired") == true
      if (prev == null || (isBt && !prevBt) || (!isBt && isWired && !prevBt && !prevWired)) {
        byName[key] = row
      }
    }
    return ArrayList(byName.values)
  }

  private fun startWatch() {
    val am = audioManager ?: return
    if (deviceCallback != null) return
    deviceCallback = object : AudioDeviceCallback() {
      override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
        notifyChange()
      }

      override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
        notifyChange()
      }
    }
    am.registerAudioDeviceCallback(deviceCallback, Handler(Looper.getMainLooper()))
  }

  private fun notifyChange() {
    sendEvent("onCasqueDevices", mapOf("outputs" to listOutputs()))
  }
}
