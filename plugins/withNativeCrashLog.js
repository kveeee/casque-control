// Capteur de crash natif (0.7.13) : si le process meurt à cause d'une exception Java
// (module natif, init Expo/RNTP...), on affiche un Toast avec le message ET on écrit
// une trace dans le dossier privé de l'app AVANT de laisser l'app se fermer.
// Le patch s'applique au MainApplication.kt GÉNÉRÉ par prebuild (on ne remplace pas
// la classe : le ReactNativeHost d'Expo doit rester intact).
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MARK = 'Déclic 0.7.13 : capteur de crash natif';

const HANDLER = [
  '    // ' + MARK + ' — Toast + fichier avant fermeture du process.',
  '    try {',
  '      val __defaultHandler = Thread.getDefaultUncaughtExceptionHandler()',
  '      Thread.setDefaultUncaughtExceptionHandler { t, e ->',
  '        try {',
  '          val __msg = "Déclic ▸ " + (e?.message ?: e?.javaClass?.simpleName ?: "crash inconnu")',
  '          android.widget.Toast.makeText(applicationContext, __msg.take(90), android.widget.Toast.LENGTH_LONG).show()',
  '          val __f = java.io.File(getExternalFilesDir(null), "declic-crash.txt")',
  '          __f.appendText("=== " + System.currentTimeMillis() + " thread=" + (t?.name ?: "?") + "\\n" + __msg + "\\n" + (e?.stackTrace?.take(10)?.joinToString("\\n") { "  at " + it.toString() } ?: "") + "\\n\\n")',
  '        } catch (_: Throwable) {}',
  '        __defaultHandler?.uncaughtException(t, e)',
  '      }',
  '    } catch (_: Throwable) {}',
].join('\n');

function withNativeCrashLog(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      try {
        const dir = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/java/com/yvngkvee/casquecontrol');
        const f = path.join(dir, 'MainApplication.kt');
        if (fs.existsSync(f)) {
          let src = fs.readFileSync(f, 'utf8');
          if (!src.includes(MARK) && src.includes('override fun onCreate() {')) {
            src = src.replace('override fun onCreate() {', 'override fun onCreate() {\n' + HANDLER);
            fs.writeFileSync(f, src);
            console.log('withNativeCrashLog : capteur de crash injecté dans MainApplication.kt');
          } else if (!src.includes('override fun onCreate() {')) {
            console.warn('withNativeCrashLog : onCreate introuvable dans MainApplication.kt, injection sautée');
          }
        } else {
          console.warn('withNativeCrashLog : MainApplication.kt introuvable, injection sautée');
        }
      } catch (e) {
        console.warn('withNativeCrashLog : ' + e.message);
      }
      return cfg;
    },
  ]);
}

module.exports = withNativeCrashLog;
