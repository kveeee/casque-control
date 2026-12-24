# 🧠 Script projet Déclic — v3.0 (dérogation interdite)

> **CE FICHIER EST LE CERVEAU DU PROJET.** Toute session de travail commence par le lire en entier.
> Il vit DANS le dépôt GitHub pour survivre aux réinitialisations de l'environnement.
> Dernière mise à jour : après livraison 0.5.0.

---

## 1. Identité du projet

- **App** : Déclic (`com.yvngkvee.casquecontrol`), Expo SDK 52 / RN 0.76.5 / react-native-track-player 4.1.1 (patché)
- **Buts** : ① personnalisation casque universelle (détection, EQ, modes) ② protection auditive (plafond 85 %, quota OMS 60/60, PIN) ③ musique par humeur (MP3/FLAC locaux, vraie lecture) ④ à terme : rétro-ingénierie du protocole oraimo (multi-couches)
- **Build UNIQUEMENT via GitHub Actions** (PC 8 Go : Metro/Codegen = OOM prouvé). Workflow : `.github/workflows/android-release.yml`, artefact `declic-0-3-0-apk`
- Détection casque : **Bluetooth classic via `AudioManager`** (module local `modules/casque-audio`), JAMAIS de scan BLE
- EQ : patch-package sur RNTP (patch `patches/react-native-track-player+4.1.1.patch`)

## 2. Règles de collaboration (non négociables)

1. **Rien n'est poussé/commité sans "ok" explicite de l'utilisateur** — sauf pipeline de livraison déjà validé en cours.
2. **Une seule chose à la fois.**
3. **Règle d'honnêteté** : toute fonctionnalité non réelle est étiquetée "Bientôt" + explication. Jamais de faux boutons, faux états, fausses données de démo.
4. **L'utilisateur décide** : nom, logo, fonctionnalités, orientation design. Je propose, il tranche.
5. Restitution systématique : tableau de relecture + réserves honnêtes + checklist de test ordonnée.
6. L'utilisateur est débutant, français, console cmd : instructions pas-à-pas copiables, jamais de jargon non expliqué.

## 3. Processus obligatoire (avant TOUT code)

1. **Recherche d'abord, code ensuite.** Sources exigées : dépôt GitHub de la librairie (au BON TAG), docs officielles, AOSP pour les API Android, forums (SO) si ambiguïté.
2. **Règle "jamais de mémoire d'API"** : vérifier la signature EXACTE dans la source (ex. `npm view <pkg> versions` pour les versions npm ; `gh api repos/expo/expo/contents/...?ref=sdk-XX` pour les gabarits ; AOSP pour `android.media.*`). Une signature devinée = un tour de CI perdu.
3. Tracer le plan → options possibles + risques par option → choix argumenté.
4. Audit du plan (passes de §6) → identifier les modules touchés.
5. Produire le code → re-audit → pousser → surveiller CI → corriger → livrer.
6. Mettre à jour ce fichier (§7 Journal + version) après CHAQUE livraison ou échec notable.

## 4. Playbook CI (échec de build)

1. `gh run view <id> --log-failed` — lire l'erreur EXACTE, pas la deviner.
2. Reproduire localement ce qui est reproductible (patch sur sources propres : `gh api` du fichier au bon tag + `git apply`).
3. Corriger UNE cause, re-pousser, re-surveiller (boucles ≤ 570 s).
4. Si 429/rate limit : attendre 60 s, réessayer UNE fois, sinon signaler et s'arrêter.
5. Après chaque échec corrigé : inscrire la leçon dans §7.
6. Pousser dans `apk/` re-déclenche une CI inutile mais sans danger : normal.

## 5. Gates de livraison (tous obligatoires, dans l'ordre)

| # | Gate | Commande / preuve |
|---|---|---|
| 1 | eslint `no-undef` | `npx eslint@8.57.0 --no-eslintrc -c /tmp/eslintrc.json App.js` → 0 erreur |
| 2 | Syntaxe | `npx esbuild App.js --loader:.js=jsx --jsx=automatic --outfile=/dev/null` |
| 3 | JSON valides | `app.json`, `package.json` parsés |
| 4 | CI verte | run complet sur le commit de code |
| 5 | APK publié | `apk/Declic-<version>.apk` commité et poussé |
| 6 | Tableau de relecture | 4 passes (dev senior, QA/honnêteté, chef de projet, vérificateurs externes : compilateur + CI) |
| 7 | Réserves honnêtes | lister ce qui n'a PAS été testé sur appareil réel |
| 8 | Checklist de test | ordonnée, orientée écrans, pour le téléphone de l'utilisateur |

## 6. Les 4 passes de relecture (avant chaque livraison)

1. **Dev senior** : relire le code modifié, chercher les références fantômes, les props non transmises, les états orphelins (leçon 0.4.0 : crash `hue` + `setBattery` non passé).
2. **QA / honnêteté** : chaque élément d'UI est-il RÉEL ? Sinon → "Bientôt". Chercher les promesses mensongères dans les textes.
3. **Chef de projet** : cohérence avec les 4 buts du projet (§1), avec les demandes explicites de l'utilisateur, cohérence des versions (app.json + package.json).
4. **Vérificateurs externes** : compilateur (eslint/esbuild/kotlinc via CI) + CI verte + APK téléchargeable. Puis téléphone de l'utilisateur (passe 5, toujours en attente jusqu'à son retour).

## 7. 📓 Journal des erreurs → règles (APPRENTISSAGE)

> Chaque entrée : **ce qui a cassé → la règle qui l'empêche de revenir.**
> CONSULTER CE JOURNAL AVANT DE CODER. Il n'y a pas de honte à l'erreur, seulement à la répéter.

| Date | Erreur | Règle permanente |
|---|---|---|
| 0.4.0 | Crash lancement : `hue` supprimé par erreur d'édition + `setBattery` jamais passé en prop | Gate eslint `no-undef` + passe 1 (props orphelines) systématiques |
| 0.3.0–0.4.1 | Scan BLE ne trouve jamais le casque alors que le son passe | Casque = Bluetooth classic (`AudioManager.getDevices`/`AudioDeviceCallback`), pas BLE |
| 0.5.0 | `expo-sharing@~13.0.7` inexistant → CI rouge | JAMAIS inventer une version npm : `npm view <pkg> versions` avant d'écrire |
| 0.5.0 | `applyExpoModulesCorePlugin()` inexistant → CI rouge | Module local Expo : copier le gabarit du dépôt expo/expo À LA BRANCHE SDK exacte (`?ref=sdk-52`) |
| 0.5.0 | `Bundle.putArray` n'existe pas (Kotlin) | Pont JS natif RN → `WritableMap` (`Arguments.createMap`), pas `android.os.Bundle` |
| 0.5.0 | `setBandLevel(short, short)` — j'ai codé `int` de mémoire ; AOSP dit Short×2 ; et `numberOfBands` renvoie Short | Vérifier la signature réelle dans AOSP avant tout appel `android.media.*` ; Short/Int Kotlin : conversions explicites |
| Local | PC 8 Go : Metro `Fatal process out of memory: Zone` à chaque build local | Ne JAMAIS tenter de build local ; CI uniquement |

## 8. Mémoire inter-sessions

- Le sandbox se réinitialise : **tout savoir durable va DANS le dépôt** (ce fichier, patches, modules).
- Début de session : `cd /workspace/github__kveeee__casque-control && git pull` puis relire ce fichier.
- Fin de livraison : mettre à jour la version de ce script (v3 → v3.1…) et le journal §7.

## 9. Backlog vivant (l'utilisateur arbitre la priorité)

1. Tests 0.5.0 sur téléphone (détection BT, retour, EQ, file d'attente, export/import, fond photo) → corriger avant tout nouveau lot
2. Skill design séparé (`declic-design`) quand la phase design démarre officiellement (MD3, ISO 9241-210, thumb-zone — sources déjà collectées)
3. Vrais gestes casque (AVRCP/MediaSession), vraie pochette d'album
4. Durcissement PIN / quota / plafond volume
5. Rétro-ingénierie protocole oraimo — approche multi-couches (compétence à construire progressivement)
6. Compétences transverses demandées : dev + gestion de projet + management (ce script v3 en est la première brique)
