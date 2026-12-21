// Plugin Expo : ajoute usesPermissionFlags="neverForLocation" à BLUETOOTH_SCAN
// Effet : plus besoin de la permission Localisation pour scanner le BLE (Android 12+)
const { withAndroidManifest } = require('expo/config-plugins');

function withNeverForLocation(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults;
    const perms = manifest.manifest['uses-permission'] || [];
    for (const p of perms) {
      if (p.$ && p.$['android:name'] === 'android.permission.BLUETOOTH_SCAN') {
        p.$['android:usesPermissionFlags'] = 'neverForLocation';
      }
    }
    return config;
  });
}

module.exports = withNeverForLocation;
