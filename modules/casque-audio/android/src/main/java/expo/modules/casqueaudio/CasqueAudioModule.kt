package expo.modules.casqueaudio

import android.bluetooth.BluetoothManager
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

    // 0.7.18 (retour utilisateur : « mon casque diffuse la batterie dans les paramètres
    // Bluetooth ») : on lit exactement la MÊME source — Android met en cache le niveau de
    // batterie que le casque envoie par le profil Bluetooth (AT+IPHONEACCEV / AVRCP / GATT).
    // API 29+ : BluetoothDevice.getBatteryLevel() est une API publique.
    Function("batteryLevels") {
      return@Function batteryLevels()
    }

    // 0.7.18 : liste des appareils Bluetooth DÉJÀ APPAIRÉS (nom + adresse MAC).
    // Utilité : sur certains MIUI, le SCAN BLE ne voit rien — mais on peut se connecter
    // DIRECTEMENT à un appareil appairé par son adresse, sans scan et sans Localisation.
    Function("bondedBluetooth") {
      return@Function bondedBluetooth()
    }

    // 0.7.21 (veille AOSP : "si la localisation est desactivee, l'app ne recoit AUCUN
    // resultat de scan BLE") : on DETECTE l'etat du service Position pour afficher un
    // verdict explicite dans le diagnostic BLE au lieu d'une checklist generique.
    Function("isLocationEnabled") {
      return@Function isLocationEnabled()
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

  private fun bondedBluetooth(): List<Map<String, Any>> {
    val out = ArrayList<Map<String, Any>>()
    try {
      val bm = appContext.reactContext?.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        ?: return out
      val adapter = bm.adapter ?: return out
      val bonded = adapter.bondedDevices ?: return out
      for (dev in bonded) {
        try {
          val row = HashMap<String, Any>()
          row["name"] = try { dev.name } catch (e: SecurityException) { null } ?: "?"
          row["address"] = dev.address
          out.add(row)
        } catch (e: Exception) { /* un appareil illisible ne bloque pas les autres */ }
      }
    } catch (e: Exception) { /* adaptateur absent (Bluetooth off) -> liste vide */ }
    return out
  }

  private fun isLocationEnabled(): Boolean {
    try {
      val ctx = appContext.reactContext ?: return true
      val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? android.location.LocationManager
        ?: return true
      // API 28+ : interrupteur global du service Position (GPS + reseau).
      if (android.os.Build.VERSION.SDK_INT >= 28) return lm.isLocationEnabled
      return lm.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER) ||
        lm.isProviderEnabled(android.location.LocationManager.NETWORK_PROVIDER)
    } catch (e: Exception) { return true /* illisible : on ne bloque pas le diagnostic */ }
  }

  private fun batteryLevels(): Map<String, Any> {
    val out = LinkedHashMap<String, Any>()
    try {
      val bm = appContext.reactContext?.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        ?: return out
      val adapter = bm.adapter ?: return out
      val bonded = adapter.bondedDevices ?: return out
      for (dev in bonded) {
        try {
          val name = try { dev.name } catch (e: SecurityException) { null } ?: dev.address
          // NOTE : getBatteryLevel() n'est PAS dans le SDK public de compilation
          // (API cachee, cf. echec CI run 51978612365 "Unresolved reference") -> reflexion
          val lvl: Int = if (android.os.Build.VERSION.SDK_INT >= 29) {
            try {
              val m = dev.javaClass.getMethod("getBatteryLevel")
              (m.invoke(dev) as? Int) ?: -1
            } catch (e: Exception) { -1 }
          } else -1
          if (lvl in 0..100) out[name] = lvl
        } catch (e: Exception) { /* un appareil illisible ne bloque pas les autres */ }
      }
    } catch (e: Exception) { /* adaptateur absent (Bluetooth off) -> map vide */ }
    return out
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
