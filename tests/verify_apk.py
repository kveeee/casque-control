#!/usr/bin/env python3
# Vérification binaire d'une APK Déclic — à lancer APRÈS le téléchargement de l'artefact CI,
# AVANT toute publication. Usage : python3 tests/verify_apk.py <chemin.apk> <version>
# Sortie : OK (exit 0) / ECHEC (exit 1) avec le détail. Ne JAMAIS publier une APK non vérifiée.
import sys, zipfile

def main():
    if len(sys.argv) < 3:
        print('usage : verify_apk.py <apk> <version>'); return 1
    apk, version = sys.argv[1], sys.argv[2]
    z = zipfile.ZipFile(apk)
    names = z.namelist()
    ok = True
    def check(label, cond):
        nonlocal ok
        print(('OK    ' if cond else 'ECHEC ') + label)
        if not cond: ok = False

    mf = z.read('AndroidManifest.xml')
    check('versionName "%s" (UTF-16-LE) dans le manifeste' % version,
          version.encode('utf-16-le') in mf)
    abis = sorted(set(n.split('/')[1] for n in names if n.startswith('lib/')))
    check('ABI unique arm64-v8a (reçu : %s)' % abis, abis == ['arm64-v8a'])
    dex = b''.join(z.read(n) for n in names if n.endswith('.dex'))
    check('capteur de crash natif (Toast « Déclic ▸ ») dans le dex', 'Déclic ▸'.encode('utf-8') in dex)
    check('aucune trace expo-av (retiré en 0.7.13)', b'expo-av' not in dex and b'ExponentAV' not in dex)
    # 0.7.21 : le manifeste binaire stocke ses chaines en UTF-16-LE -> chercher les DEUX
    # encodages (l'ancien check ASCII passait a cote de la chaine UTF-16).
    def in_manifest(s):
        return s.encode('utf-8') in mf or s.encode('utf-16-le') in mf
    check('neverForLocation ABSENT du manifeste (filtre des annonces BLE sur MIUI)',
          not in_manifest('neverForLocation'))
    check('BLUETOOTH_SCAN present dans le manifeste', in_manifest('BLUETOOTH_SCAN'))
    check('ACCESS_FINE_LOCATION present dans le manifeste', in_manifest('ACCESS_FINE_LOCATION'))
    check('isLocationEnabled dans le dex (detection du service Position)', b'isLocationEnabled' in dex)
    # 0.7.25 : le slider NATIF doit etre reellement lie dans l'APK (sinon les curseurs
    # seraient invisibles/morts : retour « tout est fixe »).
    check('slider natif (com.reactnativecommunity.slider) lie dans le dex',
          b'com/reactnativecommunity/slider' in dex or b'com.reactnativecommunity.slider' in dex)
    bundle = z.read('assets/index.android.bundle')
    def in_bundle(s):
        return s.encode('utf-8') in bundle or s.encode('utf-16-le') in bundle
    check('piège JS « Erreur de démarrage » dans le bundle', in_bundle('Erreur de démarrage'))
    for s in ['Diagnostic du casque', 'Tester la connexion au casque', 'Aucune restriction',
              'Ton son, ton casque, tes moods', 'Démarrage sur Accueil', 'cc_last_tab_v1',
              'CAUSE TROUVÉE', 'Déverrouiller maintenant',
              # 0.7.25 : curseurs natifs + BLE déjà-connecté-réutilisé + appairés affichés
              'Appairés au téléphone', 'connexion DÉJÀ établie',
              # 0.7.26 : BLE tentative pendante + avertissement streaming + seek notification
              'Tentative pendante annulée', 'Le casque streame actuellement']:
        check('chaîne présente dans le bundle : %s' % s, in_bundle(s))
    for s in ['phase 0.7', 'EN 50332']:
        check('chaîne retirée absente du bundle : %s' % s, not in_bundle(s))
    print('TAILLE : %d octets (~%d Mo)' % (sum(i.file_size for i in z.infolist()) if False else __import__('os').path.getsize(apk), __import__('os').path.getsize(apk) // 1_000_000))
    print('VERDICT : ' + ('OK — publiable' if ok else 'ECHEC — NE PAS PUBLIER'))
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())
