# REPRISE-IA — Comment reprendre le développement de DÉCLIC

Document destiné à une IA (ou un humain) qui reprend le projet. Tout ce qui suit a été
éprouvé sur ce dépôt. Respecter l'ordre : comprendre → vérifier → modifier → prouver →
demander le GO → livrer.

## 1. Le projet en 30 secondes

- **DÉCLIC** : app Android de gestion audio/musique (React Native 0.76.5 + Expo SDK 52, JavaScript),
  originellement pour le casque oraimo OpenLoop, en cours d'UNIVERSALISATION (plus de mentions
  descriptives oraimo dans l'interface).
- Un seul `App.js` (~2500 lignes), navigation manuelle par onglets, module natif Kotlin
  `modules/casque-audio`, patch natif EQ via `patches/` (patch-package).
- Dépôt GitHub : `kveeee/casque-control`. Le propriétaire teste sur un téléphone **Xiaomi (MIUI)**.

## 2. Règles de travail NON NÉGOCIABLES (l'utilisateur les a imposées après des échecs réels)

1. **AUCUN commit / push sans « GO » explicite de l'utilisateur.** Il utilise sa propre identité GitHub.
2. Commits **en français** sur `main`, `git add` **ciblé** (JAMAIS `-A`), options
   `-c commit.gpgsign=false --no-gpg-sign`.
3. **Audit avant commit** : relecture du diff hunk par hunk, `git status`, branche, distants.
4. **Conseil 6 rôles** avant les choix importants (dev, testeur, UX, sécurité, perf, avocat du
   diable) — avec de VRAIS désaccords arbitrés, pas un consensus de complaisance.
5. **Tours de réflexion AVEC l'utilisateur** : présenter les idées, corriger ensemble. Travailler
   « dans son coin » sans preuve est refusé.
6. **Tester en APPLIQUANT** : appliquer → recorriger → comparer (tests de mutation : recréer le
   bug et vérifier que le test échoue, puis restaurer et vérifier qu'il passe).
7. **Veille informationnelle RÉELLE** (recherches web documentées) avant tout choix technique.
8. **Ne JAMAIS publier une APK non vérifiée binairement** (script `tests/verify_apk.py`).
9. Règles permanentes utilisateur : **retirer l'inutilisé**, ne garder que l'essentiel et
   compatible, inscrire ces règles dans les tests CI.
10. Journal erreur → règle : chaque bug réel devient un test anti-régression CI.

## 3. Vérifications locales (dans l'ordre, depuis la racine du dépôt)

```bash
npm install --legacy-peer-deps        # postinstall applique patch-package
node tests/run.js                     # 93 tests statiques + règles CI (doivent être TOUS verts)
node tests/harness/run.js             # harnais : 9 scénarios + SMASH TEST (~97 boutons pressés)
```

- Le harnais monte le VRAI `App.js` (Babel + react-test-renderer de node_modules) avec des stubs
  natifs. Détails et pièges : `tests/harness/README.md`.
- Un test qui « passe toujours » ne prouve rien : faire un **test de mutation** avant d'y croire.

## 4. Pipeline de livraison d'une version (exemple : 0.7.22)

1. Bump version dans `app.json`, `package.json`, `package-lock.json` (champ racine `version`).
2. Vérifications locales (section 3) + relecture du diff + conseil 6 rôles.
3. **Demander le GO.** Puis commit français ciblé + `git push origin main`.
4. CI : `.github/workflows/android-release.yml` (Node 20, Java 17, `expo prebuild -p android
   --clean --no-install`, sed `abiFilters 'arm64-v8a'`, `assembleRelease`, artefact
   `declic-<run_number>-apk`, versionCode = run_number). **Polling uniquement** :
   `gh run view <id> --repo kveeee/casque-control --json status,conclusion` (jamais `gh run watch`).
   En cas d'erreur 429/rate limit : attendre ~60 s, réessayer UNE fois, sinon signaler et s'arrêter.
5. Télécharger : `gh run download <run_id> --repo kveeee/casque-control -n declic-<run_number>-apk`.
6. Vérifier binairement : `python3 tests/verify_apk.py <apk> <version>` (versionName UTF-16-LE,
   ABI unique, capteur crash natif, chaînes de la version dans le bundle Hermes, chaînes retirées
   absentes). VERDICT OK sinon ne pas publier.
7. `cp app-release.apk apk/Declic-<version>.apk` → commit « APK Declic <version> (run <id>, CI
   verte, N tests) - verifiee : … » → push.
8. Message final : lien raw `https://github.com/kveeee/casque-control/raw/main/apk/Declic-<version>.apk`,
   points de test concrets, demande du rapport de diagnostic BLE.

## 5. Pièges connus (chaque ligne = un bug réellement rencontré)

- **Metro / dependency map** : un `require()` d'un paquet non déclaré dans package.json fait
  échouer la résolution → la dépendance est abandonnée de la table, les indices du code restent →
  décalage d'un cran de toute la map → crash `Unknown module: undefined` AVANT tout rendu (0.7.9–0.7.11).
  Test anti-dépendance-fantôme en CI.
- **API cachée** : `getBatteryLevel()` n'existe pas dans le SDK public → réflexion Kotlin
  (getMethod/invoke) obligatoire ; tests CI interdisent l'appel direct.
- **Alert native pendant un glissement** : le dialogue Android vole le toucher et casse le drag
  des sliders (plafond « non réglable »). Plus AUCUNE Alert dans les onChange de slider.
- **Alert Android = 3 boutons max** → feuilles intégrées (Modal) au-delà.
- **react-native-track-player 4.1.1** : `updateOptions` remplace l'objet entier (re-passer toutes
  les capabilities) ; ré-émettre les boutons après toute interruption système (RemoteDuck, appel).
- **setupPlayer** : ne JAMAIS l'appeler au démarrage (0.7.8, dernière version qui s'ouvrait, ne
  l'appelait pas). Init paresseuse dans `play()` ; l'EQ se ré-active après la première lecture.
- **ErrorBoundary** de l'app avale les erreurs de rendu (fallback « Déclic a rencontré une erreur
  au démarrage ») : le harnais doit chercher ce texte, pas seulement l'absence d'exception.
- **ble-plx `connectToDevice(autoConnect:true)`** : AUCUN timeout interne — peut pendre
  indéfiniment. Toujours borner (`withTimeout`, 12 s / 10 s en place depuis 0.7.21).
- **ble-plx retry de connexion** (0.7.21) : relancer `connectToDevice` sur le MÊME appareil
  sans annuler la tentative pendante → `DeviceAlreadyConnected` / GATT en limbo (issues #271,
  #1288). Toujours `cancelDeviceConnection` (borné 3 s) AVANT la 2ᵉ tentative ; annuler aussi
  au hardStop global.
- **ble-plx scan Android** (0.7.21) : le mode par défaut est `LOW_POWER` (le mode que MIUI
  bride en priorité) → `startDeviceScan(null, { scanMode: 2 })` = LOW_LATENCY.
- **Détection Position** (0.7.21) : la checklist ne suffit pas — le module natif expose
  `isLocationEnabled()` (LocationManager) et le diagnostic affiche un VERDICT « CAUSE TROUVÉE »
  quand le service Position du téléphone est coupé (AOSP : 0 résultat de scan garanti).
- **Vérifier un manifeste binaire** : les chaînes sont en UTF-16-LE — un `grep` ASCII sur
  AndroidManifest.xml passe à côté (le check neverForLocation de verify_apk.py cherchait
  l'ASCII ; corrigé pour tester les deux encodages).
- **Comparaison d'état sensible à la casse** (0.7.23, CAUSE RACINE du blocage BLE de
  l'utilisateur depuis 0.7.16) : ble-plx 3.x renvoie `State.PoweredOn = 'PoweredOn'`
  (MAJUSCULES, prouvé dans index.d.ts ligne 240) alors que le code comparait
  `'poweredOn'` (minuscules) → la porte d'état se fermait TOUJOURS : le diagnostic
  n'a JAMAIS scanné chez lui. Prouvé par son rapport 0.7.22 : « Bluetooth du téléphone
  : PoweredOn » ET « BLOQUÉ » dans le même rapport. Règle : comparer un état de
  bibliothèque = toujours via normalisation (toLowerCase). Leçon : quand un rapport
  contient une contradiction apparente (PoweredOn + BLOQUÉ), le lire MOT POUR MOT
  avant d'empiler des correctifs.
- **Icône adaptive NOIRE** (0.7.22) : le fond de l'icône launcher NE VIENT PAS du PNG mais de
  `app.json → android.adaptiveIcon.backgroundColor`. Un foreground transparent + `#070606`
  oublié = icône noire. Règle : fond du PNG blanc opaque ET backgroundColor `#ffffff`
  (double ceinture), testé.
- **Diagnostic muet** (0.7.22) : les sorties anticipées d'un diagnostic (autorisations
  refusées, Bluetooth coupé) ne produisaient AUCUN rapport partageable → « il n'y a pas de
  rapport ». Règle : TOUTE sortie d'un diagnostic met un rapport (helper `finish()` unique).
- **Écran sans état visible** (0.7.22) : l'écran Son n'affichait RIEN quand l'EQ était actif
  ou en vérification → l'utilisateur croyait que rien n'avait changé. Règle : un écran de
  réglage affiche TOUJOURS son état (actif / indisponible / vérification) + l'action à faire.
- **MIUI / scans BLE** : (1) le drapeau `neverForLocation` FILTRE des annonces BLE → retiré ;
  (2) le SERVICE de localisation (Position) doit être activé, sinon Android filtre 100 % des
  résultats de scan ; (3) MIUI bride les scans dès son niveau de batterie par défaut →
  « Infos app → Batterie → Aucune restriction » ; (4) délai ~800 ms entre permissions et scan
  (Punch Through) ; (5) doublons d'appareils = historique d'appairage MIUI (dédoublonnage fait).
- **Composant tactile maison qui échoue 3 fois = le REMPLACER** (0.7.25, règle définitive) :
  le curseur maison a échoué 3 fois sur le terrain (« c est un mytho » 0.7.19, « tout est fixé »
  0.7.21-0.7.24, « le curseur ne passe pas » 0.7.24) alors que le seek-bar du lecteur, LUI,
  marchait. Après 2 tours de correctifs à l'aveugle, remplacé par le slider NATIF
  (@react-native-community/slider 4.5.5, version Expo SDK 52). Leçon : ne pas réparer un
  composant custom qui échoue à répétition — utiliser le composant standard de la plateforme.
  (Le seek-bar et le swipe, qui marchent, restent intouchés.)
- **BLE « Device is already connected » = SUCCÈS** (0.7.25, prouvé par le rapport terrain du
  26/12) : la connexion directe RÉUISSAIT, puis le code l'annulait au lieu de la réutiliser
  (et ble-plx annule lui-même une connexion existante dans connectToDevice). Règle :
  AVANT d'annuler quoi que ce soit, vérifier isDeviceConnected + devices([addr]) et
  RÉUTILISER. autoConnect porté à 20 s (le casque streame, Android peut être lent).
- **BLE « already connected » peut être une tentative PENDANTE** (0.7.26, rapport terrain du
  27/12) : `isDeviceConnected` renvoie FALSE pour un état CONNECTING (connexion en cours jamais
  résolue) — donc « récupérer via isDeviceConnected » NE FONCTIONNE PAS dans ce cas. Seule
  issue : `cancelDeviceConnection` FRANCHE (8 s, pas 5 — 5 s était trop court), pause 1 s,
  nouvelle tentative directe. Et `grabConnected` doit d'abord consulter `devices([addr])` +
  `dev.connectionState === 'connected'` SANS le garde isDeviceConnected.
- **Curseurs inertes « tout est fixé »** (0.7.24, CAUSE du retour récurrent EQ/plafond/volume
  « jamais réglables ») : le composant `Bar` (PanResponder maison) ne mesurait sa largeur QUE
  via `onLayout` ; sous la nouvelle architecture RN (Fabric, Xiaomi), largeur nulle ou tardive
  → `if (!widthRef.current) return` rendait CHAQUE curseur inerte au doigt, alors que le code
  métier (plafond, EQ) était correct. Règle : une mesure de layout a TOUJOURS un secours
  (`measureInWindow` au toucher + rejeu du dernier appui) ; et un retour « ce n'est pas
  réglable » répété = suspecter l'INPUT (composant), pas seulement le state.
- **EQ affiché ≠ EQ réel** (0.7.24) : l'EQ natif est celui du téléphone
  (`android.media.audiofx.Equalizer`, souvent 5 bandes, plage propre au matériel) — l'écran
  affichait 6 bandes fixes et la dernière était perdue. Règle : construire l'UI sur les
  données réelles du matériel (`getEqualizerInfo()` : centres + plage), rééchantillonner les
  presets (`resampleGains`) et MIGRER l'état sauvegardé d'une autre longueur au chargement.
- **Scan BLE contre-productif pour un appairé** (0.7.24, DIRECT-FIRST) : un casque appairé qui
  streame en Bluetooth Classique cesse d'émettre en BLE → le scan ne voit RIEN alors que tout
  va bien. Règle : pour un appareil déjà appairé, connecter DIRECTEMENT par son adresse
  (`connectToDevice(address)`, via `bondedBluetooth()` lu AVANT toute recherche) ; le scan
  devient le secours, pas la porte d'entrée.
- **Le piège de vérité** : toute erreur JS fatale s'AFFICHE (overlay « ⚠️ Erreur de démarrage »
  avec stack + journal) et tout crash natif Java produit un Toast « Déclic ▸ … » + fichier
  `declic-crash.txt`. Ne jamais retirer ces instrumentation : elles transforment un échec muet
  en preuve. Demander une capture d'écran à l'utilisateur si elles apparaissent.

## 6. État à la date de rédaction (0.7.25)

- Fonctionnel et validé par l'utilisateur : démarrage sur Accueil + réouverture dernière page,
  onglet Musique, plafond réglable, batterie du casque, lecteur, pochettes, recherche, notification
  média colorée, épuration APK (premières de ligne + tournants conservés), package-lock committé.
- En attente de retour terrain : **BLE** (le diagnostic ne ramène rien chez l'utilisateur —
  leviers 0.7.21-0.7.22 en place : tentatives bornées, scan LOW_LATENCY, annulation avant
  retry, détection Position avec verdict, et surtout TOUTES les sorties produisent un rapport
  partageable avec les étapes « À FAIRE SUR LE TÉLÉPHONE / SUR LE CASQUE »).
- 0.7.22 : icône launcher fond BLANC (PNG opaque + app.json #ffffff), écran Son avec état
  EQ TOUJOURS visible, diagnostic BLE rapport partout, README racine pointant vers ce doc.
- **0.7.23 : CAUSE RACINE du blocage BLE RÉSOLUE** (voir règle « casse » au point 5) —
  le rapport 0.7.22 de l'utilisateur (« PoweredOn » + « BLOQUÉ » dans le même rapport) a
  prouvé le bug de casse. ATTENDRE le retour terrain : le diagnostic va pour la première
  fois scanner/connecter réellement chez lui. Si échec → le rapport dira l'étape exacte
  (scan vide ? connexion directe ? lecture des services ?). Prochain chantier après BLE OK :
  protocole constructeur via les services GATT listés par le diagnostic.
- Chantiers suivants (accord utilisateur) : protocole constructeur (ANC/EQ/modes/gestes via
  GATT), universalité multi-casques, thème du lecteur synchronisé (notification + écran de veille),
  export/import des fichiers audio (pas seulement les chemins).
- **0.7.26 (tout-en-un, BLE prioritaire)** : (1) BLE : tentative pendante = annulation franche
  + retry, grabConnected sans garde isDeviceConnected, avertissement « le casque streame » dans
  le diagnostic ; (2) recherche tapée réparée (les chips de tri étaient DANS la rangée du
  TextInput — elles l'écrasaient) ; (3) `progressUpdateEventInterval: 1` → curseur de
  progression seekable dans notification/écran de veille (cause prouvée rntp.dev) ; (4) pochettes
  STRICTES (titre ET artiste, sinon rien — le « Florent Pagny au lieu de Jungkook » venait de
  `|| res[0]`) ; (5) notification teintée : PNG UNI de la teinte (générateur PNG pur JS sans
  Buffer, testé avec PIL) passé en pochette de secours via updateNowPlayingMetadata ; (6) volume
  centralisé : S.volume SUPPRIMÉ, le plafond = multiplicateur, boutons physiques = volume système.
- **0.7.25 (tout-en-un)** : curseur NATIF (règle ci-dessus), BLE « déjà connecté = succès »,
  catalogue trié/réordonnable, pochettes 3 tentatives, appairés affichés en permanence dans
  Appareil, notification recolorée à chaud (l'effet exigeait un morceau chargé). Dépendance
  ajoutée PROPREMENT : @react-native-community/slider 4.5.5 déclaré dans package.json + lock
  + vérifié dans le dex de l'APK (verify_apk.py) — le piège Metro 0.7.10-0.7.12 est couvert
  par le test CI anti-dépendance-fantôme.
- **0.7.24 (tout-en-un, demandé explicitement par l'utilisateur : « je veux tout, peu importe
  le résultat »)** : (1) curseurs réparés (cause « tout est fixé », voir règle au point 5) ;
  (2) EQ sur bandes RÉELLES du matériel + migration des gains sauvegardés ; (3) BLE = correctif
  casse 0.7.23 + DIRECT-FIRST (appairé connecté par adresse avant tout scan) ; plafond/volume
  inchangés (le code était correct, c'est `Bar` qui était mort). Prochaine étape terrain :
  le rapport du diagnostic listera enfin les services GATT réels → protocole constructeur en 0.7.25.

## 7. Si vous (IA) reprenez depuis GitHub

1. Cloner : `gh repo clone kveeee/casque-control` (ou `git clone`). Travailler dans le dépôt.
2. Lire ce fichier + `tests/harness/README.md`, puis lancer les vérifications de la section 3.
3. Regarder les 15 derniers commits (`git log --oneline`) : chaque message documente le POURQUOI.
4. `apk/` contient les APK publiées vérifiées ; les versions gardées = premières de ligne
   mineure + tournants majeurs (règle d'épuration verrouillée par un test).
5. Ne JAMAIS pusher sans GO explicite de l'utilisateur (règle 2 ci-dessus).
