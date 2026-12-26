# Déclic (casque-control)

Application Android de gestion audio/musique (React Native 0.76.5 + Expo SDK 52).

## 🔁 Une autre IA doit prendre le relais ? LIRE CECI EN PREMIER

👉 **TOUT est dans [`docs/REPRISE-IA.md`](docs/REPRISE-IA.md)** — c'est le document de reprise officiel :
règles non négociables du propriétaire, pipeline de livraison pas à pas avec les commandes `gh`,
pièges connus (chaque ligne = un bug réellement rencontré), état courant du projet.

Procédure express pour une IA qui arrive :

1. Cloner : `gh repo clone kveeee/casque-control`
2. Lire **`docs/REPRISE-IA.md`** en entier (10 minutes) — NE RIEN commiter avant de l'avoir lu.
3. Vérifier l'état local : `node tests/run.js` (94+ tests) et `node tests/harness/run.js` (harnais + smash test).
4. RÈGLE ABSOLUE du propriétaire : **aucun commit, aucun push sans un « GO » explicite de sa part.**

## Tester l'application

La dernière APK vérifiée est dans [`apk/`](apk/) (ex. `Declic-0.7.22.apk`).
Vérification binaire : `python3 tests/verify_apk.py apk/Declic-X.Y.Z.apk X.Y.Z`

## Construire

Les builds passent par GitHub Actions (`.github/workflows/android-release.yml`) — pas en local
(8 Go de RAM insuffisants pour Metro/Gradle). Un push sur `main` déclenche le build ; l'APK
apparaît dans les artefacts du run (`declic-<run_number>-apk`).
