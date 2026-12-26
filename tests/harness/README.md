# Harnais + SMASH TEST (à lancer depuis la racine du dépôt)

    node tests/harness/run.js

- **9 scénarios** : montent le VRAI App.js (Babel + react-test-renderer réel de node_modules)
  avec des stubs natifs, dont des cas dégradés (AsyncStorage bloqué/lent, setupPlayer rejeté,
  module casque-audio absent, updateOptions qui jette).
- **SMASH TEST** : après les scénarios, presse RÉELLEMENT chaque bouton de l'arbre rendu
  (worklist à signatures : l'arbre est réinterrogé après chaque pression, chaque signature
  n'est pressée qu'une fois). Détecte : crash JS, overlay « Erreur de démarrage » (piège),
  fallback de l'ErrorBoundary. S'arrête en échec (exit 1) au moindre problème.
- **Preuve par mutation (0.7.20)** : retirer la déclaration `menuTrack` doit faire ÉCHOUER
  le smash (overlay détecté) ; le code sain doit PASSER. Un test qui « passe toujours »
  ne prouve rien — vérifier la mutation avant de croire un test vert.
- Pièges corrigés dans ce harnais (ne pas réintroduire) :
  1. `Animated.View` doit TRANSMETTRE les enfants (sinon aucun contenu d'écran n'est monté) ;
  2. les stubs de modules avec export default doivent porter `__esModule: true`
     (sinon double-wrapping interop = `.default.default`, tout échoue en silence) ;
  3. les scénarios S5-S9 mutent le contexte partagé : il est réinitialisé avant le smash.
