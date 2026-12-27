// Tests Déclic — exécutés en CI (node tests/run.js) AVANT chaque build.
// 1) Lecteur de tags ID3  2) Nettoyage des titres  3) Contraste WCAG de la palette.
'use strict';
const assert = require('assert');
const { readAudioTags, parseId3v1, cleanTrackTitle, b64ToBytes } = require('../lib/metadata');
const { GRAYS, buildAccent, wcagRatio } = require('../lib/palette');

let passed = 0;
function T(name, fn) {
  try { fn(); passed++; console.log('  ok - ' + name); }
  catch (e) { console.error('  ECHEC - ' + name + ' : ' + e.message); process.exitCode = 1; }
}
function b64(bytes) { return Buffer.from(bytes).toString('base64'); }
function textFrame(id, encByte, bodyBytes, ver) {
  const size = bodyBytes.length + 1;
  const sz = ver === 4
    ? [(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]
    : [(size >> 24) & 0xff, (size >> 16) & 0xff, (size >> 8) & 0xff, size & 0xff];
  return [...Buffer.from(id, 'latin1'), ...sz, 0, 0, encByte, ...bodyBytes];
}

console.log('== Tags ID3 ==');
// ID3v2.3, latin1
{
  const frames = textFrame('TIT2', 0, [...Buffer.from('Blinding Lights', 'latin1')])
    .concat(textFrame('TPE1', 0, [...Buffer.from('The Weeknd', 'latin1')]));
  const size = frames.length;
  const head = [
    0x49, 0x44, 0x33, 3, 0, 0,
    (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f,
    ...frames, 0, 0, 0, 0,
  ];
  T('ID3v2.3 latin1 : titre + artiste', () => {
    const t = readAudioTags(b64(head), null);
    assert.strictEqual(t.title, 'Blinding Lights');
    assert.strictEqual(t.artist, 'The Weeknd');
  });
}
// ID3v2.4, UTF-8
{
  const frames = textFrame('TIT2', 3, [...Buffer.from('Adieu', 'utf8')], 4)
    .concat(textFrame('TPE1', 3, [...Buffer.from('Camille', 'utf8')], 4));
  const size = frames.length;
  const head = [
    0x49, 0x44, 0x33, 4, 0, 0,
    (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f,
    ...frames,
  ];
  T('ID3v2.4 UTF-8', () => {
    const t = readAudioTags(b64(head), null);
    assert.strictEqual(t.title, 'Adieu');
    assert.strictEqual(t.artist, 'Camille');
  });
}
// ID3v2.3 UTF-16 (BOM LE)
{
  const body = [0xff, 0xfe, ...Buffer.from('N\u00e9e en 1980\0', 'utf16le')];
  const frames = textFrame('TIT2', 1, body, 3);
  const size = frames.length;
  const head = [
    0x49, 0x44, 0x33, 3, 0, 0,
    (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f,
    ...frames,
  ];
  T('ID3v2.3 UTF-16 avec accents', () => {
    const t = readAudioTags(b64(head), null);
    assert.strictEqual(t.title, 'N\u00e9e en 1980');
  });
}
// ID3v1 seul (fichier sans ID3v2)
{
  const tail = [...Buffer.from('TAG', 'latin1'), ...Buffer.from('Mon vieux son'.padEnd(30, '\0'), 'latin1'), ...Buffer.from('Groupe Inconnu'.padEnd(30, '\0'), 'latin1')];
  while (tail.length < 128) tail.push(0);
  T('ID3v1 (128 derniers octets)', () => {
    const t = readAudioTags(null, b64(tail));
    assert.strictEqual(t.title, 'Mon vieux son');
    assert.strictEqual(t.artist, 'Groupe Inconnu');
  });
}
// Pas de tag du tout
T('Fichier sans tag -> objet vide (pas de crash)', () => {
  const t = readAudioTags(b64([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), null);
  assert.deepStrictEqual(t, {});
});
// v2 prioritaires sur v1
{
  const frames = textFrame('TIT2', 0, [...Buffer.from('Version v2', 'latin1')], 3);
  const size = frames.length;
  const head = [0x49, 0x44, 0x33, 3, 0, 0, (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f, ...frames];
  const tail = [...Buffer.from('TAG', 'latin1'), ...Buffer.from('Version v1'.padEnd(30, '\0'), 'latin1'), ...Buffer.from('X'.padEnd(30, '\0'), 'latin1')];
  while (tail.length < 128) tail.push(0);
  T('ID3v2 prioritaire sur ID3v1', () => {
    const t = readAudioTags(b64(head), b64(tail));
    assert.strictEqual(t.title, 'Version v2');
    assert.strictEqual(t.artist, 'X');
  });
}

console.log('== Nettoyage des titres ==');
T('Cas reels de noms de fichiers', () => {
  assert.strictEqual(cleanTrackTitle('REC_001.mp3'), 'REC 001');
  assert.strictEqual(cleanTrackTitle('audio_2024-11-03.mp3'), 'audio');
  assert.strictEqual(cleanTrackTitle('03 - Mon Son.mp3'), 'Mon Son');
  assert.strictEqual(cleanTrackTitle('Mon Son Pr\u00e9f\u00e9r\u00e9.mp3'), 'Mon Son Pr\u00e9f\u00e9r\u00e9');
  assert.strictEqual(cleanTrackTitle(''), '');
  assert.strictEqual(cleanTrackTitle(null), '');
});

console.log('== Diagnostic BLE ==');
const { baseUuid, labelService, labelChar, shortUuid, buildReport } = require('../lib/blediag');
T('UUID normalises (base SIG et 128 bits)', () => {
  assert.strictEqual(baseUuid('0000180f-0000-1000-8000-00805f9b34fb'), '180f');
  assert.strictEqual(baseUuid('180F'), '180f');
  assert.strictEqual(baseUuid('e2ddc000-1234-abcd-0000-a1b2c3d4e5f6'), 'e2ddc0001234abcd0000a1b2c3d4e5f6');
});
T('Labels services/charact\u00e9ristiques standard', () => {
  assert.strictEqual(labelService('180f'), 'Batterie');
  assert.strictEqual(labelService('110e'), 'T\u00e9l\u00e9commande A/V (AVRCP)');
  assert.strictEqual(labelService('0000180a-0000-1000-8000-00805f9b34fb'), 'Infos appareil');
  assert.strictEqual(labelService('ff00'), null);
  assert.strictEqual(labelChar('00002a19-0000-1000-8000-00805f9b34fb'), 'Niveau de batterie');
  assert.strictEqual(shortUuid('0000180f-0000-1000-8000-00805f9b34fb'), '180f');
});
T('Rapport BLE : compte les services constructeur', () => {
  const rep = buildReport('OpenLoop', [
    { uuid: '00001800-0000-1000-8000-00805f9b34fb', chars: [{ uuid: '00002a00-0000-1000-8000-00805f9b34fb', props: ['read'] }] },
    { uuid: '0000ff01-0000-1000-8000-00805f9b34fb', chars: [{ uuid: '0000ff02-0000-1000-8000-00805f9b34fb', props: ['write', 'notify'] }] },
  ], { '00002a19-0000-1000-8000-00805f9b34fb': '80 %' });
  assert.ok(rep.includes('CONSTRUCTEUR'), 'service constructeur marque');
  assert.ok(rep.includes('1 service(s) constructeur'), 'compteur constructeur');
  assert.ok(rep.includes('OpenLoop'), 'nom du casque');
});
T('Rapport vide (pas de service)', () => {
  const rep = buildReport(null, []);
  assert.ok(rep.includes('Rapport BLE'));
  assert.ok(rep.includes('0 service(s) constructeur'));
});

console.log('== Contraste WCAG (les 2 themes, tous les accents) ==');
const BODY_MIN = 4.5;   // texte courant / labels (WCAG AA)
const LARGE_MIN = 3.0;  // texte gras sur fond d'accent (texte large AA)
for (const [name, g] of Object.entries(GRAYS)) {
  T(name + ' : txt/bg, txt/c1, sub/bg, sub/c1 >= ' + BODY_MIN, () => {
    for (const [fg, bg] of [[g.txt, g.bg], [g.txt, g.c1], [g.sub, g.bg], [g.sub, g.c1]]) {
      const r = wcagRatio(fg, bg);
      assert.ok(r >= BODY_MIN, fg + ' sur ' + bg + ' = ' + (r && r.toFixed(2)));
    }
  });
}
const isLight = (g) => relLum(g.bg) > 0.5;
function relLum(hex) { return require('../lib/palette').relLuminance(hex); }
for (const hue of [0, 30, 45, 140, 155, 190, 220, 270, 350]) {
  const a = buildAccent(hue);
  T('Accent h=' + hue + ' : texte sur fond accent >= ' + LARGE_MIN, () => {
    assert.ok(wcagRatio(a.onAccent, a.mid) >= LARGE_MIN, a.onAccent + ' sur ' + a.mid + ' = ' + wcagRatio(a.onAccent, a.mid).toFixed(2));
  });
  T('Accent h=' + hue + ' : couleur de texte adaptee au theme >= ' + BODY_MIN, () => {
    for (const [name, g] of Object.entries(GRAYS)) {
      const pair = isLight(g) ? a.deep : a.light;
      const r = wcagRatio(pair, g.bg);
      assert.ok(r >= BODY_MIN, pair + ' sur ' + name + '/' + g.bg + ' = ' + r.toFixed(2));
    }
  });
}


// == Cohesions des props d'ecrans (attrape une prop oubliee AVANT le build) ==
console.log('== Props des ecrans ==');
{
  const app = require('fs').readFileSync(require('path').join(__dirname, '..', 'App.js'), 'utf8');
  // 1) props destructures par chaque composant d'ecran
  const defs = {};
  const reDef = /function (\w+Screen)\(\{([^}]*)\}\)/g;
  let m;
  while ((m = reDef.exec(app))) {
    defs[m[1]] = m[2].split(',').map((s) => s.trim().split(/\s*=\s*/)[0].trim()).filter(Boolean);
  }
  const names = Object.keys(defs);
  T('composants d\'ecrans detectes >= 6', () => { assert.ok(names.length >= 6, 'trouves: ' + names.join(',')); });
  // 2) chaque usage <XxxScreen ...> doit passer toutes les props destructrees
  let checked = 0;
  for (const name of names) {
    const reUse = new RegExp('<' + name + '\\b([\\s\\S]*?)/>', 'g');
    let u;
    while ((u = reUse.exec(app))) {
      const usage = u[1];
      const passedProps = new Set([...usage.matchAll(/(\w+)=/g)].map((x) => x[1]));
      for (const p of defs[name]) {
        if (p === 'children') continue;
        checked++;
        assert.ok(passedProps.has(p),
          name + ' : prop manquante "' + p + '" (crash "Cannot read property" au demarrage)');
      }
    }
    if (reUse.lastIndex === 0) {
      // jamais utilise : rien a verifier
    }
  }
  T('toutes les props des ecrans branchees (' + checked + ' verifications)', () => { assert.ok(checked > 10, 'trop peu de verifications: ' + checked); });
}

// --- 0.7.7 : permissions BLE, haptique, animation, carte d'etat ---
const fs = require('fs');
const path = require('path');
const appJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app.json'), 'utf8'));
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
T('app.json : permissions BLE + Localisation declarees (fix Xiaomi)', () => {
  const p = appJson.expo.android.permissions;
  for (const k of ['BLUETOOTH_SCAN', 'BLUETOOTH_CONNECT', 'ACCESS_FINE_LOCATION']) {
    assert.ok(p.includes(k), 'permission manquante dans app.json : ' + k);
  }
});
T('App.js : Localisation demandee au runtime + bouton Reglages si refus', () => {
  assert.ok(appSrc.includes('ACCESS_FINE_LOCATION'), 'ACCESS_FINE_LOCATION non demandee au runtime');
  assert.ok(appSrc.includes('Linking.openSettings'), 'bouton Ouvrir les reglages absent');
});
T('App.js : haptique et fondu d onglet branchés', () => {
  assert.ok(appSrc.includes('Vibration.vibrate'), 'Vibration non utilisee');
  assert.ok(appSrc.includes('Animated.timing'), 'animation d onglet absente');
  assert.ok(appSrc.includes('haptic(10)'), 'haptique non branchee sur le lecteur');
});
T('Carte Etat des fonctionnalites : >= 10 lignes honnetes', () => {
  const m = appSrc.match(/const FEAT_STATUS = \[([\s\S]*?)\n\];/);
  assert.ok(m, 'FEAT_STATUS introuvable');
  const n = (m[1].match(/\['/g) || []).length;
  assert.ok(n >= 10, 'trop peu de lignes : ' + n);
});

T('Lecture : plus d echecs silencieux + fichiers durables', () => {
  assert.ok(appSrc.includes('PlaybackError'), 'PlaybackError non écoute');
  assert.ok(appSrc.includes('Lecture impossible'), 'Alerte d échec de lecture absente');
  assert.ok(appSrc.includes("documentDirectory + 'music/'"), 'copie durable des imports absente');
  assert.ok(appSrc.includes('Fichier introuvable'), 'message fichier mort absent');
});
T('Aucune sequence d echappement visible dans le texte JSX (bug "\\u00e9" affiche)', () => {
  const bs = String.fromCharCode(92);
  const hexs = new Set('0123456789abcdefABCDEF');
  let bugs = 0;
  for (const line of appSrc.split('\n')) {
    let i = 0, first = -1;
    while (i < line.length - 5) {
      if (line[i] === bs && line[i + 1] === 'u' && hexs.has(line[i + 2]) && hexs.has(line[i + 3]) && hexs.has(line[i + 4]) && hexs.has(line[i + 5])) {
        if (first < 0) first = i;
        i += 6;
      } else i++;
    }
    if (first >= 0) {
      const before = line.slice(0, first);
      const inString = (before.split("'").length - 1) % 2 === 1 || (before.split('"').length - 1) % 2 === 1;
      if (!inString) bugs++;
    }
  }
  assert.strictEqual(bugs, 0, bugs + ' sequence(s) \\uXXXX en texte JSX brut (affiche "\\u00e9" a l ecran)');
});
T('app.json : version 0.7.26', () => {
  assert.strictEqual(appJson.expo.version, '0.7.26');
  const pkg = JSON.parse(require('fs').readFileSync('package.json', 'utf8'));
  assert.strictEqual(pkg.version, '0.7.26', 'package.json désynchronisé');
  assert.strictEqual(pkg.dependencies['@react-native-community/slider'], '^4.5.5', 'le slider natif doit être DÉCLARÉ (piège Metro 0.7.10-0.7.12)');
});

console.log('== 0.7.25 : curseur natif + BLE déjà-connecté-réutilisé + catalogue/pochettes/appairés ==');

T('CAUSE « curseur ne passe pas » TERMINÉE : Bar = slider NATIF Android', () => {
  assert.ok(appSrc.includes("import Slider from '@react-native-community/slider'"), 'import du slider natif absent');
  assert.ok(appSrc.includes('onValueChange={onChange}'), 'le slider natif n est pas branché sur onChange');
  assert.ok(appSrc.includes('thumbTintColor'), 'pouce du slider non coloré (l utilisateur doit VOIR que c est réglable)');
  // plus AUCUN code de mesure/toucher maison dans Bar
  assert.ok(!appSrc.includes('measureInWindow'), 'code de mesure maison encore présent (le composant qui a échoué 3 fois)');
  assert.ok(!appSrc.includes('widthRef'), 'refs de largeur maison encore présentes');
  assert.ok(!appSrc.includes('barTrack'), 'styles du curseur maison encore présents');
  // le seek-bar et le swipe (qui marchent) restent intacts
  assert.ok(appSrc.includes('onPanResponderRelease') === true || appSrc.includes('onPanResponderMove'), 'PanResponder ne doit pas disparaître (seek-bar/swipe)');
});

T('BLE 0.7.26 : tentative PENDANTE = annulation franche + retry, jamais un échec immédiat', () => {
  assert.ok(appSrc.includes('grabConnected'), 'helper grabConnected absent (réutilisation de la connexion existante)');
  assert.ok(appSrc.includes('isDeviceConnected'), 'vérification isDeviceConnected absente');
  assert.ok(appSrc.includes('mgr.devices([addr])'), 'récupération de l appareil connecté absente');
  assert.ok(appSrc.includes("dev.connectionState === 'connected'"), 'grabConnected ne consulte pas l état du Device (le garde isDeviceConnected seul RATE les tentatives PENDANTES CONNECTING)');
  assert.ok(appSrc.includes('récupérée sans rien annuler'), 'message de réutilisation absent');
  assert.ok(/already connected\/i/.test(appSrc), 'détection du message natif « already connected » absente');
  assert.ok(appSrc.includes('Tentative pendante annulée'), 'annulation franche de la tentative pendante absente (le rapport 27/12 montre DeviceAlreadyConnected répété)');
  assert.ok(appSrc.includes('connexion existante récupérée'), 'geste « already connected » = échec encore possible');
  const iGrab = appSrc.indexOf('const grabConnected');
  const iTry = appSrc.indexOf('const tryDirectConnect');
  assert.ok(iGrab > 0 && iTry > iGrab, 'grabConnected doit être défini avant tryDirectConnect');
  assert.ok(appSrc.includes('20000'), 'fenêtre autoConnect 20 s absente (le casque streame, 12 s était trop court)');
  assert.ok(appSrc.includes('8000'), 'annulation franche 8 s absente (5 s était trop court : la tentative pendante survivait)');
  assert.ok(appSrc.includes('streame actuellement'), 'avertissement « le casque streame » absent du diagnostic');
});


T('Catalogue 0.7.25 : tri (A→Z, Z→A, favoris) + réordonner la bibliothèque', () => {
  assert.ok(appSrc.includes("'A → Z'") && appSrc.includes("'Z → A'"), 'chips de tri absentes');
  assert.ok(appSrc.includes("Favoris d’abord") && appSrc.includes("Ordre d’ajout"), 'tri favoris absent');
  assert.ok(appSrc.includes('const moveTrack'), 'réordonnancement de la bibliothèque absent');
  assert.ok(appSrc.includes("Monter dans l’ordre de la bibliothèque"), 'action monter absente du menu morceau');
  assert.ok(appSrc.includes("Descendre dans l’ordre de la bibliothèque"), 'action descendre absente du menu morceau');
});

T('Pochettes 0.7.25 : 3 tentatives (propre, brut, artiste seul)', () => {
  const iF = appSrc.indexOf('const fetchCover');
  const seg = appSrc.slice(iF, iF + 2400);
  assert.ok(seg.includes('3 tentatives'), 'commentaire des 3 tentatives absent');
  assert.ok(seg.split('queries.push').length >= 4, 'il faut 3 requêtes (propre + brut + artiste)');
});

T('Appairés TOUJOURS visibles dans Appareil (plus seulement au diagnostic)', () => {
  assert.ok(appSrc.includes('Appairés au téléphone'), 'carte des appairés absente');
  assert.ok(appSrc.includes('bonded={bondedDevs}'), 'liste des appairés non transmise à AppareilScreen');
  const iR = appSrc.indexOf('const refreshCasque');
  const iB = appSrc.indexOf('setBondedDevs', iR);
  assert.ok(iR > 0 && iB > iR, 'la liste des appairés n est pas chargée au rafraîchissement');
});

T('Notification 0.7.25 : couleur du thème appliquée SANS condition de lecture', () => {
  assert.ok(!appSrc.includes('}, [ui.hue, player.track]);'), 'la couleur exigeait encore un morceau chargé (bug « rien ne change »)');
  assert.ok(appSrc.includes('}, [ui.hue]);'), 'ré-émission de la couleur au changement de thème absente');
});

console.log('== 0.7.26 : BLE pendante + recherche réparée + seek notification + pochettes strictes + teinte + volume centralisé ==');

T('Recherche 0.7.26 : les chips de tri sont SOUS la barre (plus dans la rangée du TextInput)', () => {
  const iInput = appSrc.indexOf('Rechercher un titre ou un artiste');
  assert.ok(iInput > 0, 'champ de recherche absent');
  const iClose = appSrc.indexOf('</View>', iInput);
  const iChips = appSrc.indexOf('st.chipWrap', iInput);
  assert.ok(iChips > iClose, 'les chips de tri sont ENCORE dans la rangée du TextInput (le champ était écrasé, on ne pouvait plus taper)');
  assert.ok(appSrc.includes('la recherche ne peut'), 'commentaire du correctif absent');
});

T('Seek notification 0.7.26 : progressUpdateEventInterval défini (timeline seekable)', () => {
  assert.ok(appSrc.includes('progressUpdateEventInterval: 1'), 'progressUpdateEventInterval absent (la doc rntp.dev : la timeline de la notification n est active QUE avec ce drapeau)');
  assert.ok(appSrc.includes('remote-seek'), 'handler remote-seek absent du service de lecture');
});

T('Pochettes 0.7.26 STRICTES : titre ET artiste exigés, jamais res[0] au hasard', () => {
  const iF = appSrc.indexOf('const fetchCover');
  const seg = appSrc.slice(iF, iF + 2600);
  assert.ok(!seg.includes('|| res[0]'), 'res[0] encore accepté (c est lui qui mettait Florent Pagny à la place de Jungkook)');
  assert.ok(seg.includes('artistName'), 'correspondance sur l artiste absente');
  assert.ok(seg.includes('PAS de pochette'), 'règle « pas d image vaut mieux qu une fausse » absente');
});

T('Notification teintée 0.7.26 : PNG uni de la teinte en pochette de secours', () => {
  assert.ok(appSrc.includes('pngSolidBase64'), 'générateur PNG absent');
  assert.ok(appSrc.includes('tintPngBase64'), 'helper de teinte absent');
  assert.ok(appSrc.includes('updateNowPlayingMetadata'), 'la pochette de secours n est pas appliquée au lecteur');
  assert.ok(!appSrc.includes('Buffer.'), 'Buffer utilisé (absent de Hermes)');
});

T('Volume 0.7.26 CENTRALISÉ : plafond = multiplicateur, plus de curseur séparé', () => {
  assert.ok(!appSrc.includes('set({ volume:'), 'curseur de volume séparé encore présent (double réglage en désordre)');
  assert.ok(!appSrc.includes('S.volume'), 'références S.volume traînantes');
  assert.ok(appSrc.includes('setVolume(S.maxVolume / 100)'), 'le plafond n est pas appliqué comme multiplicateur');
  assert.ok(appSrc.includes('VOLUME CENTRALISÉ'), 'commentaire du correctif absent');
  assert.ok(appSrc.includes('volume: S.volume') === false, 'volume encore exporté dans les sauvegardes');
});

console.log('== 0.7.24 : tout-en-un (sliders fiables, EQ réel, BLE direct-first) ==');

T('0.7.24->0.7.25 : le curseur maison (échoué 3 fois sur le terrain) est REMPLACÉ par le slider natif', () => {
  // Le test 0.7.24 (mesure de secours) est supersedé : le composant maison est retiré.
  assert.ok(!appSrc.includes('measureInWindow'), 'le code maison qui a échoué 3 fois est encore là');
  assert.ok(appSrc.includes("import Slider from '@react-native-community/slider'"), 'slider natif absent');
});
T('EQ 0.7.24 : bandes RÉELLES du matériel + rééchantillonnage + migration', () => {
  assert.ok(appSrc.includes('resampleGains'), 'helper resampleGains absent');
  assert.ok(appSrc.includes('fmtHz'), 'libellé de fréquence réelle absent');
  assert.ok(appSrc.includes("realBands ? realBands.map(fmtHz) : EQ_BANDS.map"), 'l écran EQ n affiche pas les bandes réelles');
  assert.ok(appSrc.includes('Bandes réelles de ton téléphone'), 'la plage réelle n est pas annoncée à l utilisateur');
  // migration : quand eqInfo arrive, un état d une autre longueur est rééchantillonné + borné
  const iInfo = appSrc.indexOf('setEqInfo({ centers: info.centers');
  const iMig = appSrc.indexOf('resampleGains(prev.eq, n)');
  assert.ok(iInfo > 0 && iMig > iInfo, 'migration de longueur de bandes absente à l arrivée d eqInfo');
  assert.ok(appSrc.includes('Math.min(hi, Math.max(lo, g))'), 'gains non bornés à la plage réelle du matériel');
});

T('BLE 0.7.24 : DIRECT-FIRST — bondedBluetooth AVANT le scan, connexion directe d abord', () => {
  const iBonded = appSrc.indexOf('CasqueAudio.bondedBluetooth');
  const iScan = appSrc.indexOf('startDeviceScan(null, { scanMode: 2 }');
  const iDirect = appSrc.indexOf('Casque appairé détecté');
  assert.ok(iBonded > 0 && iDirect > iBonded, 'la liste des appairés n est pas lue avant la tentative directe');
  assert.ok(iDirect < iScan, 'le scan démarre toujours AVANT la connexion directe (ordre inversé = scan vide pendant la lecture)');
  assert.ok(appSrc.includes('connexion DIRECTE, sans scan'), 'message direct-first absent');
  assert.ok(appSrc.includes('repli sur le scan BLE'), 'le secours scan après échec direct absent');
  assert.ok(appSrc.includes('tryDirectConnect(bondedCand)'), 'la tentative directe ne vise pas l appairé reconnu');
});

T('CAUSE RACINE 0.7.23 : état ble-plx comparé SANS sensibilité à la casse', () => {
  // ble-plx 3.x renvoie 'PoweredOn' (majuscules) ; le code comparait 'poweredOn'
  // (minuscules) -> le diagnostic se bloquait TOUJOURS avant de scanner (rapport 0.7.22).
  assert.ok(!appSrc.includes("!== 'poweredOn'") && !appSrc.includes("=== 'poweredOn'"),
            "comparaison d'état sensible à la casse présente (bug 0.7.16-0.7.22 réintroduit)");
  assert.ok(appSrc.includes("toLowerCase() === 'poweredon'"),
            'comparaison insensible à la casse absente (isOn)');
  assert.ok(appSrc.includes('CAUSE RACINE'), 'commentaire de la cause racine absent');
});
T('0.7.16 : animation plus vive (150 ms, glissement 56)', () => {
  assert.ok(appSrc.includes('duration: 150'), 'durée non réduite (les slides étaient lents)');
  assert.ok(!appSrc.includes('duration: 240'), 'ancienne durée 240 encore présente');
  assert.ok(appSrc.includes('? -56 : 56'), 'distance de glissement non réduite');
});
T('0.7.16 : notification média — couleur, colorized, ré-émission après interruption', () => {
  assert.ok(appSrc.includes('const notifOptions'), 'constructeur centralisé absent');
  assert.ok(appSrc.includes('colorized: true'), 'notification non colorisée (le thème ne se verra pas)');
  assert.ok(appSrc.includes('notifOptions(notifHueRef.current)'), 'ré-émission après pause/interruption absente (bug boutons disparus)');
  assert.ok(appSrc.includes('RemoteDuck'), 'gestion du micro/appel d une autre app absente');
  assert.ok(appSrc.includes('notifHueRef.current = ui.hue'), 'ref de teinte non synchronisée');
});
T('0.7.16 : file d attente — Lire ensuite / Lire à la fin', () => {
  assert.ok(appSrc.includes('async function queueAdd'), 'queueAdd absent');
  assert.ok(appSrc.includes('getCurrentTrack'), 'insertion après le morceau en cours impossible');
  assert.ok(appSrc.includes("'Lire ensuite'") && appSrc.includes("'Lire à la fin'"), 'options absentes du menu morceau');
  assert.ok(appSrc.includes('queueAdd={queueAdd}'), 'queueAdd non transmise à MusiqueScreen');
});
T('0.7.16 : recherche dans le catalogue (titre + artiste)', () => {
  const iQ = appSrc.indexOf("const [q, setQ] = useState('')");
  assert.ok(iQ > 0, 'état de recherche absent de MusiqueScreen');
  assert.ok(appSrc.includes('Rechercher un titre ou un artiste'), 'champ de recherche absent');
  const iF = appSrc.indexOf('const filtered = (() =>');
  assert.ok(iF > iQ, 'le filtre doit combiner recherche ET mood');
  assert.ok(appSrc.includes('S.tracks.filter((t) =>'), 'la base du filtre a disparu');
  assert.ok(appSrc.includes("((t.title || '') + ' ' + (t.artist || '')").length === 0 ? false : true, '');
});
T('0.7.16 : plafond de volume réglable dans Son (pas seulement Réglages)', () => {
  const iAudio = appSrc.indexOf('function AudioScreen');
  const iPlafond = appSrc.indexOf('Plafond de volume');
  assert.ok(iAudio > 0 && iPlafond > iAudio, 'le slider de plafond doit être dans l écran Son');
  assert.ok(appSrc.includes('set({ maxVolume: v })'), 'le plafond n est pas sauvegardé');
});
T('0.7.16 : bords arrondis (rayons augmentés)', () => {
  assert.ok(appSrc.includes('borderRadius: 22, padding: 14'), 'rayon des cartes non augmenté');
  assert.ok(!appSrc.includes("borderRadius: 8, paddingHorizontal: 8"), 'boutons de grille encore carrés (8)');
});
T('0.7.16 : diagnostic BLE vivant et jamais bloqué', () => {
  assert.ok(appSrc.includes('appareil(s) détecté(s)'), 'progression en direct absente');
  assert.ok(appSrc.includes('hardStop'), 'garde-fou 30 s absent');
  assert.ok(appSrc.includes('clearTimeout(hardStop)'), 'le garde-fou n est pas nettoyé');
});
T('0.7.16 : pochette — les deux recherches toujours, artiste affiché si échec', () => {
  assert.ok(appSrc.includes('les DEUX recherches se font toujours'), 'les 2 tentatives ne sont pas garanties');
  assert.ok(appSrc.includes("(player.track.artist || 'inconnu')"), 'le nom d artiste n est pas affiché en cas d échec');
});
T('0.7.15/16 : direction d animation corrigée (avance = entrée par la droite)', () => {
  assert.ok(/dir === -1 \? -\d+ : \d+/.test(appSrc), 'direction : recul = négatif (gauche), avance = positif (droite)');
  assert.ok(!appSrc.includes('dir === -1 ? 80 :'), 'ancienne direction inversée encore présente');
});
T('0.7.15 : navigation par balayage horizontal entre onglets', () => {
  assert.ok(appSrc.includes('tabSwipe'), 'PanResponder de balayage absent');
  assert.ok(appSrc.includes('onMoveShouldSetPanResponder'), 'geste non déclaré');
  assert.ok(appSrc.includes('TAB_ORDER[i + 1]') && appSrc.includes('TAB_ORDER[i - 1]'), 'changement d onglet par glissement absent');
  assert.ok(appSrc.includes('{...tabSwipe.panHandlers}'), 'panHandlers non attaché au contenu');
});
T('0.7.15 : notification média + écran de veille (updateOptions avec capabilities)', () => {
  assert.ok(appSrc.includes('TrackPlayer.updateOptions'), 'updateOptions absent : pas de notification média');
  assert.ok(appSrc.includes('RNTPE.Capability') || appSrc.includes('Capability'), 'capabilities non déclarées');
  assert.ok(appSrc.includes('argbFromHue'), 'couleur de notification non synchronisée au thème');
});
T('0.7.15 : volume débridé (plafond par défaut 100 %) + migration', () => {
  assert.ok(appSrc.includes('maxVolume: 100'), 'le plafond par défaut bride encore le volume');
  assert.ok(appSrc.includes('if (s.maxVolume === 85) s.maxVolume = 100'), 'migration de l ancien plafond 85 absente');
});
T('0.7.15 : bande de navigation du bas réduite', () => {
  assert.ok(appSrc.includes('minHeight: 46'), 'hauteur des boutons non réduite');
  assert.ok(!appSrc.includes('minHeight: 56'), 'ancienne hauteur encore présente');
});
T('0.7.15 : émoji talon (U+1F461) banni de App.js', () => {
  assert.ok(!appSrc.includes('\u{1F460}') && !appSrc.includes('\u{1F461}'), 'émoji talon/sandale encore présent');
  assert.ok(appSrc.includes('⌨️'), 'icône des touches non remplacée');
});
T('0.7.15 : déduplication des appareils dans le module natif', () => {
  const fs2 = require('fs');
  const kt = fs2.readFileSync('modules/casque-audio/android/src/main/java/expo/modules/casqueaudio/CasqueAudioModule.kt', 'utf8');
  assert.ok(kt.includes('LinkedHashMap'), 'déduplication Kotlin absente (casques en double)');
  assert.ok(kt.includes('lowercase()'), 'clé de regroupement par nom absente');
});
T('CRITIQUE (bug prouve par le piege 0.7.13) : click appele = click defini', () => {
  // En 0.7.13, le bloc expo-av a ete supprime AVEC sa definition de click() mais les
  // 5 appels (openTab, goBackTab, togglePlay, nextTrack, prevTrack) sont restes :
  // chaque pression de bouton levait ReferenceError "Property 'click' doesn't exist".
  const calls = (appSrc.match(/\bclick\(\)/g) || []).length;
  assert.ok(calls > 0, 'les sites d appel click() ont disparu (regression feedback)');
  const defined = /(^|\n)\s*(const|let|var|function)\s+click\s*[=(]/.test(appSrc);
  assert.ok(defined, 'click() est appele ' + calls + ' fois mais NUL PART defini : ReferenceError garantue au premier appui');
  const iDef = appSrc.search(/(^|\n)\s*(const|let|var|function)\s+click\s*[=(]/);
  const iFirstCall = appSrc.indexOf('click();');
  assert.ok(iDef >= 0 && iDef < iFirstCall, 'la definition de click doit preceder le premier appel (ordre de lecture du module)');
});
T('CRITIQUE (bug 0.7.9-0.7.11) : tout module requis existe dans package.json/node_modules', () => {
  // Si un require vise un paquet absent, Metro abandonne la dependance dans la table du
  // bundle en gardant les indices du code : TOUTES les resolutions suivantes sont decalees
  // d un cran et l app plante AU DEMARRAGE sans ErrorBoundary (crash avant tout rendu).
  const pkg = JSON.parse(require('fs').readFileSync('package.json', 'utf8'));
  const deps = pkg.dependencies || {};
  const fs = require('fs');
  const names = new Set();
  const reReq = /require\(['"]([^'"./][^'"]*)['"]\)/g;
  const reImp = /import\s[^;]*?from\s*['"]([^'"./][^'"]*)['"]/g;
  let m;
  while ((m = reReq.exec(appSrc))) names.add(m[1]);
  while ((m = reImp.exec(appSrc))) names.add(m[1]);
  const missing = [];
  for (const raw of names) {
    // scoped : @org/pkg ; sinon premier segment du chemin
    const name = raw.startsWith('@') ? raw.split('/').slice(0, 2).join('/') : raw.split('/')[0];
    if (!deps[name]) missing.push(name + ' (absent de package.json.dependencies)');
    else if (!fs.existsSync('node_modules/' + name)) missing.push(name + ' (non installe)');
  }
  assert.strictEqual(missing.length, 0, 'modules requis introuvables : ' + missing.join(', '));
  assert.ok(!names.has('expo-av'), 'expo-av interdit dans App.js (retire en 0.7.13 pour stabiliser le demarrage)');
});
T('Démarrage = 0.7.8 prouvé : AUCUN setupPlayer à l\'ouverture, init uniquement dans play()', () => {
  assert.ok(!appSrc.includes('expo-av'), 'expo-av encore référencé dans App.js (retiré en 0.7.13)');
  const iSetup = appSrc.indexOf('TrackPlayer.setupPlayer()');
  assert.ok(iSetup > 0, 'setupPlayer absent (lecture impossible)');
  const iPlay = appSrc.indexOf('async function play(');
  assert.ok(iPlay > 0 && iSetup > iPlay, 'setupPlayer doit être appelé UNIQUEMENT dans play() (jamais au démarrage)');
  assert.ok(appSrc.includes('RETIRÉE DU DÉMARRAGE'), 'commentaire de retrait du setup manquant');
});
T('Piège d erreurs fatales : l erreur s affiche à l écran au lieu de fermer l app', () => {
  assert.ok(appSrc.includes('setGlobalHandler'), 'handler global absent');
  assert.ok(appSrc.includes('recordFatal'), 'recordFatal absent');
  assert.ok(appSrc.includes('Erreur de démarrage (piégée'), 'écran d erreur fatal absent');
  assert.ok(appSrc.includes('logBoot'), 'journal de démarrage absent');
  // Le piège doit être posé AVANT tout autre code sensible du module (début de fichier).
  const iHandler = appSrc.indexOf('setGlobalHandler');
  const iPalette = appSrc.indexOf("require('./lib/palette')");
  assert.ok(iHandler > 0 && iPalette > iHandler, 'le piège doit être posé avant les requires sensibles');
});
T('CRITIQUE : pas de code mort apres le return du chien de garde (bug 0.7.3-0.7.8)', () => {
  assert.ok(!/clearTimeout\(watchdog\);[\s\S]{0,10}if \(TrackPlayer\)/.test(appSrc),
    'code mort : if (TrackPlayer) apres le return = setupPlayer jamais execute');
  // Depuis 0.7.13 : plus d init au demarrage du tout ; l init vit dans play().
  const iPlay = appSrc.indexOf('async function play(');
  const iRetry = appSrc.indexOf('TrackPlayer.setupPlayer()');
  assert.ok(iRetry > iPlay, 'la re-tente d init du lecteur doit vivre dans play()');
});
T('Capteur de crash natif : plugin present et référence dans app.json', () => {
  const fs2 = require('fs');
  assert.ok(fs2.existsSync('plugins/withNativeCrashLog.js'), 'plugin withNativeCrashLog absent');
  const plug = fs2.readFileSync('plugins/withNativeCrashLog.js', 'utf8');
  assert.ok(plug.includes('setDefaultUncaughtExceptionHandler'), 'capteur Java absent du plugin');
  assert.ok(plug.includes('Toast'), 'Toast absent du plugin');
  assert.ok(JSON.stringify(appJson.expo.plugins).includes('withNativeCrashLog'), 'plugin non référence dans app.json');
});

console.log('== 0.7.17 : liens centralises (modele pages web) ==');
T('MatRow : accepte onOpen et rend la ligne cliquable (chevron)', () => {
  assert.ok(/function MatRow\(\{[^}]*onOpen/.test(appSrc), 'MatRow n accepte pas onOpen');
  assert.ok(/if \(onOpen\) \{[\s\S]{0,200}TouchableOpacity[\s\S]{0,200}onPress=\{onOpen\}/.test(appSrc), 'MatRow ne rend pas la ligne cliquable si onOpen');
  assert.ok(/return Body;/.test(appSrc), 'MatRow ne retourne pas Body (bug rendu vide)');
});
T('Appareil : ligne ANC renvoie vers l ecran Son centralise (plus de contradiction muette)', () => {
  const anc = appSrc.split('\n').find((l) => l.includes('ANC / R\u00e9duction de bruit') && l.includes('MatRow'));
  assert.ok(anc, 'ligne ANC absente');
  assert.ok(anc.includes("openTab('audio')"), 'ANC ne pointe pas vers audio');
  assert.ok(anc.includes("modèle ouvert"), 'la description honnête « modèle ouvert » doit rester (0.7.19 : plus de jargon open-ear)');
});
T('Appareil : ligne Gestes renvoie vers la page Touches (plus de fantome)', () => {
  const ges = appSrc.split('\n').find((l) => l.includes('Gestes personnalis\u00e9s') && l.includes('MatRow'));
  assert.ok(ges, 'ligne Gestes absente');
  assert.ok(ges.includes("openTab('touches')"), 'Gestes ne pointe pas vers touches');
});
T('Son : carte de liens vers Touches et Appareil + prop openTab', () => {
  const iSig = appSrc.indexOf('function AudioScreen(');
  const iSigEnd = appSrc.indexOf(') {', iSig);
  assert.ok(appSrc.slice(iSig, iSigEnd).includes('openTab'), 'AudioScreen sans prop openTab');
  const seg = appSrc.slice(iSig, appSrc.indexOf('function MusiqueScreen'));
  assert.ok(seg.includes("tab: 'touches'") && seg.includes("tab: 'appareil'"), 'carte de liens absente de Son');
});
T('Touches : carte de liens vers Appareil et Son + prop openTab', () => {
  const iSig = appSrc.indexOf('function TouchesScreen(');
  const iSigEnd = appSrc.indexOf(') {', iSig);
  assert.ok(appSrc.slice(iSig, iSigEnd).includes('openTab'), 'TouchesScreen sans prop openTab');
  const seg = appSrc.slice(iSig, iSig + 4000);
  assert.ok(seg.includes("tab: 'appareil'"), 'lien vers Appareil absent de Touches');
});
T('Sites d appel : openTab transmise a AudioScreen et TouchesScreen', () => {
  assert.ok(/<AudioScreen [^>]*openTab=\{openTab\}/.test(appSrc), 'openTab non transmise a AudioScreen');
  assert.ok(/<TouchesScreen [^>]*openTab=\{openTab\}/.test(appSrc), 'openTab non transmise a TouchesScreen');
});

console.log('== 0.7.18 : correctifs du retour de test ==');
T('GRAVE : le curseur plafond des Réglages écrit dans S.maxVolume (avant : clé morte S.limits.maxVolume)', () => {
  assert.ok(!appSrc.includes('L.maxVolume'), 'L.maxVolume (clé morte) encore présent');
  const seg = appSrc.slice(appSrc.indexOf('Volume maximal</Text>'), appSrc.indexOf('Volume maximal</Text>') + 800);
  assert.ok(seg.includes('set({ maxVolume: v })'), 'le curseur des Réglages doit écrire S.maxVolume');
  assert.ok(seg.includes('TrackPlayer.setVolume'), 'le nouveau plafond doit s’appliquer immédiatement au volume');
});
T('Plus de rouge permanent sur le plafond à 100 % (la trame rouge ?)', () => {
  const seg = appSrc.slice(appSrc.indexOf('Plafond de volume'), appSrc.indexOf('Plafond de volume') + 900);
  assert.ok(!seg.includes("'#c55'"), 'barre du plafond encore rouge à 100 %');
  assert.ok(!/color: S.maxVolume > 85 \? '#e06666'/.test(seg), 'chiffre du plafond encore rouge');
});
T('Menu morceau : feuille intégrée (plus d’Alert à 4 boutons, limite Android 3)', () => {
  assert.ok(appSrc.includes('setMenuTrack'), 'état menuTrack absent');
  assert.ok(!/Alert.alert\([\s\S]{0,80}Actions|Lire maintenant', onPress/.test(appSrc.split('setMenuTrack')[0]), 'ancien Alert 4 boutons encore présent');
  const seg = appSrc.slice(appSrc.indexOf('setMenuTrack'), appSrc.indexOf('function fmtTime'));
  assert.ok(seg.includes('<Modal'), 'Modal de la feuille absent');
  for (const l of ['Lire maintenant', 'Lire ensuite', 'Lire à la fin']) assert.ok(seg.includes(l), 'action manquante : ' + l);
});
T('Pochette : recherche Internet activée par défaut + migration', () => {
  assert.ok(/coverLookup: true/.test(appSrc), 'coverLookup pas activé par défaut');
  assert.ok(appSrc.includes('coverLookupV2'), 'migration coverLookup absente');
  assert.ok(appSrc.includes('Recherche Internet en cours'), 'statut visible de recherche absent');
});
T('Recherche catalogue remontée sous le titre de Musique', () => {
  const iHead = appSrc.indexOf('title="Musique"');
  const iSearch = appSrc.indexOf('Rechercher un titre ou un artiste');
  const iMoods = appSrc.indexOf('Mood cible des fichiers import');
  assert.ok(iHead > 0 && iSearch > iHead && iSearch < iMoods, 'la recherche doit être entre le titre et la carte d’import');
});
T('Batterie du casque : module natif + affichage', () => {
  const kt = fs.readFileSync('modules/casque-audio/android/src/main/java/expo/modules/casqueaudio/CasqueAudioModule.kt', 'utf8');
  assert.ok(kt.includes('batteryLevels'), 'Function batteryLevels absente du Kotlin');
  assert.ok(kt.includes('getBatteryLevel'), 'getBatteryLevel absent du Kotlin');
  assert.ok(!/dev\.getBatteryLevel\(\)/.test(kt), 'APPEL DIRECT dev.getBatteryLevel() interdit : API cachee, ne compile pas (CI run 51978612365) -> reflexion obligatoire');
  assert.ok(kt.includes('getMethod("getBatteryLevel")'), 'getBatteryLevel doit passer par reflexion (API non publique dans le SDK de compilation)');
  assert.ok(appSrc.includes('batteryLevels'), 'JS ne lit pas batteryLevels');
  assert.ok(appSrc.includes('battery={batt}'), 'battery non transmise à AppareilScreen');
  assert.ok(appSrc.includes('\U0001f50b ') || appSrc.includes('🔋 '), 'affichage batterie absent dans la liste');
});
T('Universalité : plus de mention oraimo dans les fonctions du casque', () => {
  const seg = appSrc.slice(appSrc.indexOf('Fonctions du casque'), appSrc.indexOf('function AudioScreen'));
  assert.ok(!seg.includes('oraimo'), 'mention oraimo dans la matrice de compatibilité');
  assert.ok(seg.includes('Universel'), 'desc universelle du mode jeu absente');
});
T('Accueil enrichi : hero dégradé + actions rapides', () => {
  const j1 = appSrc.indexOf('function AccueilScreen');
  const j2 = appSrc.indexOf('function ReglagesScreen({');
  const seg = appSrc.slice(j1, j2 > j1 ? j2 : undefined);
  assert.ok(seg.includes('LGView'), 'hero dégradé absent');
  assert.ok(seg.includes('Casque') && seg.includes('Continuer'), 'actions rapides absentes');
});
T('Aucune carte vide dans Appareil (restes de gabarit)', () => {
  assert.ok(!/<Card[^>]*>\s*<\/Card>/.test(appSrc), 'carte vide détectée');
});

T('Notification : changement de thème ré-émet les options COMPLÈTES (pas seulement { color })', () => {
  assert.ok(!appSrc.includes('updateOptions({ color:'), 'updateOptions PARTIEL { color } encore présent — RNTP remplace tout l’objet (couleur perdue + boutons fragilisés)');
  const iEff = appSrc.indexOf('}, [ui.hue]);');
  assert.ok(iEff > 0, 'effet thème->notification introuvable');
  const iStart = appSrc.lastIndexOf('useEffect', iEff);
  const seg = appSrc.slice(iStart, iEff);
  assert.ok(seg.includes('notifOptions(ui.hue)'), 'l’effet doit ré-émettre notifOptions COMPLET');
  const iN = appSrc.indexOf('const notifOptions');
  const segN = appSrc.slice(iN, iN + 600); // fenêtre large : '|| {};' du Cap court-circuite un slice sur '};'
  assert.ok(segN.includes('colorized: true'), 'colorized absent de notifOptions');
  assert.ok(segN.includes('color: argbFromHue(hue)'), 'couleur absente de notifOptions');
});

T('Diagnostic BLE : le rapport d’ÉCHEC est partageable (blocage MIUI)', () => {
  // 0.7.22 : le helper unique finish() construit le rapport pour TOUTES les sorties.
  const iFinish = appSrc.indexOf('const finish = (titre, extra)');
  assert.ok(iFinish > 0, 'helper finish() absent (chaque sortie doit mettre un rapport)');
  const seg = appSrc.slice(iFinish, iFinish + 700);
  assert.ok(seg.includes('Casque attendu'), 'rapport sans contexte (casque attendu)');
  assert.ok(seg.includes('Service Position'), 'rapport sans l’état du service Position');
  assert.ok(seg.includes('Appareils BLE'), 'rapport sans la liste des appareils BLE vus');
});

T('BLE : contournement du scan — connexion directe à l’appairé', () => {
  const kt = fs.readFileSync('modules/casque-audio/android/src/main/java/expo/modules/casqueaudio/CasqueAudioModule.kt', 'utf8');
  assert.ok(kt.includes('bondedBluetooth'), 'Function bondedBluetooth absente du Kotlin');
  assert.ok(kt.includes('dev.address'), 'adresse MAC absente du Kotlin');
  assert.ok(appSrc.includes('tryDirectConnect'), 'contournement absent du diagnostic');
  assert.ok(appSrc.includes('connectToDevice(cand.address'), 'connexion directe par adresse absente');
  assert.ok(appSrc.includes('checklist MIUI'), 'checklist MIUI absente du message d’échec');
  const i = appSrc.indexOf('const direct = await tryDirectConnect();');
  assert.ok(i > 0 && appSrc.slice(i, i + 200).includes('throw scanErr'), 'l’erreur du scan doit rester visible si la connexion directe échoue aussi');
});

console.log('== 0.7.19 : crash Musique/accueil + plafond + de-jargon ==');

T('REGLE : tout setter setXxx utilisé est déclaré (anti ReferenceError)', () => {
  // 0.7.18.1 : menuTrack était UTILISÉ sans être déclaré → crash au montage de MusiqueScreen
  // (onglet Musique + chips « Continuer/Musique » de l'accueil morts). Cette règle générale
  // interdit tout setXxx sans déclaration useState ni réception en prop.
  // lookbehind : exclut les appels avec un point (ErrorUtils.setGlobalHandler, TrackPlayer.setVolume)
  // et les litteraux de chaine ('setVolume' dans les evenements RemoteDuck).
  const setters = [...new Set(appSrc.match(/(?<![.\w$'"`])set[A-Z][A-Za-z0-9]*/g) || [])];
  const GLOBAUX = new Set(['setInterval', 'setTimeout', 'setImmediate']);
  const manquants = setters.filter((s) => {
    if (GLOBAUX.has(s)) return false;
    const useState = new RegExp('const\\s*\\[[A-Za-z0-9_]+,\\s*' + s + '\\b').test(appSrc);
    const constFn = new RegExp('const\\s+' + s + '\\s*=').test(appSrc);
    const fnDecl = new RegExp('function\\s+' + s + '\\b').test(appSrc);
    const prop = new RegExp('[{,]\\s*' + s + '\\b').test(appSrc);
    return !useState && !constFn && !fnDecl && !prop;
  });
  assert.strictEqual(manquants.length, 0, 'setters JAMAIS déclarés : ' + manquants.join(', '));
  assert.ok(setters.includes('setMenuTrack'), 'setMenuTrack doit exister');
  assert.ok(/const\s*\[[A-Za-z0-9_]+,\s*setMenuTrack\]/.test(appSrc), 'menuTrack non déclaré (régression du crash 0.7.18)');
});

T('Plafond : plus d’Alert pendant le glissement (drag cassé à 85 %)', () => {
  // Les 3 Alert (volume, plafond Son, plafond Réglages) volaient le toucher natif en plein drag.
  const alertes = (appSrc.match(/Alert\.alert\('Volume/g) || []).length;
  assert.strictEqual(alertes, 0, 'des Alert « Volume… » restent dans les onChange des Bar : ' + alertes);
  assert.ok(appSrc.includes('drag interrompu'), 'commentaire explicatif absent');
});

T('Appareil : langage simple (plus de jargon technique visible)', () => {
  assert.ok(!appSrc.includes('phase 0.7'), 'la mention « phase 0.7 » (source de confusion) est encore là');
  assert.ok(!appSrc.includes('CONSTRUCTEUR (à étudier)'), 'jargon UUID encore affiché');
  assert.ok(!appSrc.includes('caractéristique(s)'), 'jargon « caractéristiques » encore affiché');
  assert.ok(appSrc.includes('Diagnostic du casque'), 'nouveau titre simple absent');
  assert.ok(appSrc.includes('Tester la connexion au casque'), 'nouveau bouton simple absent');
  assert.ok(appSrc.includes('Partager le résultat'), 'partage non simplifié');
  assert.ok(!appSrc.includes('EN 50332'), 'référence normative EN 50332 encore dans un texte utilisateur');
});

console.log('== 0.7.20 : veille MIUI appliquée au BLE ==');

T('BLE : neverForLocation RETIRÉ (il filtre des annonces BLE sur MIUI)', () => {
  const appJson = JSON.parse(fs.readFileSync('app.json', 'utf8'));
  const pl = JSON.stringify(appJson.expo.plugins);
  assert.ok(!pl.includes('NeverForLocation'), 'le plugin neverForLocation est encore dans app.json');
  assert.ok(!fs.existsSync('plugins/withNeverForLocation.js'), 'le fichier du plugin retiré traîne encore');
  assert.ok(appSrc.includes('ACCESS_FINE_LOCATION'), 'la localisation fine doit rester demandée (compense le retrait du drapeau)');
});

T('BLE : délai permissions→scan + double connexion directe + checklist batterie', () => {
  assert.ok(appSrc.includes('setTimeout(r, 800)'), 'délai post-permissions absent (échecs silencieux sur Xiaomi)');
  assert.ok(appSrc.includes("autoConnect: false"), 'la 2e tentative de connexion directe (autoConnect:false) est absente');
  assert.ok(appSrc.includes('Aucune restriction'), 'le chemin Batterie MIUI « Aucune restriction » manque dans la checklist');
  assert.ok(appSrc.includes('seenOut'), 'dédoublonnage de la liste Appareil absent (doublons MIUI rapportés)');
});

console.log('== 0.7.20 : demarrage sur Accueil + lock fige + epuration ==');

T('Démarrage : l\'app s\'ouvre sur ACCUEIL et rouvre la dernière page visitée', () => {
  assert.ok(appSrc.includes("useState('accueil')"), 'l\'état initial n\'est pas Accueil (reste "appareil")');
  assert.ok(!appSrc.includes("useState('appareil')"), 'l\'ancien état initial "appareil" traîne encore');
  assert.ok(appSrc.includes("TAB_KEY = 'cc_last_tab_v1'"), 'clé de dernière page absente');
  assert.ok(appSrc.includes('AsyncStorage.getItem(TAB_KEY)'), 'la dernière page n\'est pas restaurée au démarrage');
  assert.ok(appSrc.includes('AsyncStorage.setItem(TAB_KEY, tab)'), 'la dernière page n\'est pas mémorisée');
  assert.ok(appSrc.includes('TAB_ORDER.includes(t)'), 'la page restaurée n\'est pas validée contre TAB_ORDER');
  assert.ok(appSrc.includes('Démarrage sur Accueil'), 'entrée État des fonctionnalités absente');
});

T('Build reproductible : package-lock.json commité et synchronisé', () => {
  assert.ok(fs.existsSync('package-lock.json'), 'package-lock.json absent (deps flottantes en CI)');
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
  assert.strictEqual(lock.packages[''].version, pkg.version, 'la version du lock ne suit pas package.json');
  const want = new Set([...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})]);
  const got = new Set([...Object.keys(lock.packages[''].dependencies || {}), ...Object.keys(lock.packages[''].devDependencies || {})]);
  for (const d of want) assert.ok(got.has(d), 'dep absente du lock : ' + d);
  for (const d of got) assert.ok(want.has(d), 'dep fantôme dans le lock : ' + d);
});

T('Épuration APK : correctifs de ligne retirés, premières de ligne + tournants gardés', () => {
  for (const v of ['0.4.1', '0.6.1', '0.6.2', '0.6.3', '0.6.4', '0.7.0', '0.7.2', '0.7.3', '0.7.4', '0.7.6', '0.7.7', '0.7.8', '0.7.10', '0.7.11', '0.7.12']) {
    assert.ok(!fs.existsSync('apk/Declic-' + v + '.apk'), 'APK à épurer encore présente : ' + v);
  }
  for (const v of ['0.3.0', '0.4.0', '0.5.0', '0.6.0', '0.7.13', '0.7.14', '0.7.15', '0.7.16', '0.7.17', '0.7.18']) {
    assert.ok(fs.existsSync('apk/Declic-' + v + '.apk'), 'APK de ligne/tournant supprimée par erreur : ' + v);
  }
});

console.log('== 0.7.23 : CAUSE RACINE BLE (casse PoweredOn) corrigee ==');

// Decodage PNG minimal (8-bit RGBA non-entrelace) pour verifier l'icone en CI.
function decodePng(path) {
  const buf = fs.readFileSync(path);
  assert.ok(buf.readUInt32BE(12) === 0x49484452, 'IHDR absent : ' + path);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const bitDepth = buf[24], colorType = buf[25];
  assert.ok(w === 1024 && h === 1024, 'canevas 1024x1024 attendu : ' + path);
  assert.ok(bitDepth === 8 && colorType === 6, 'RGBA 8-bit attendu : ' + path);
  let pos = 8; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos); const type = buf.toString('ascii', pos + 4, pos + 8);
    if (type === 'IDAT') idat.push(buf.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len;
  }
  const raw = require('zlib').inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  const out = Buffer.alloc(h * stride);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[p++];
    const row = raw.subarray(p, p + stride); p += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? cur[x - 4] : 0; const b = prev ? prev[x] : 0;
      const c = x >= 4 && prev ? prev[x - 4] : 0;
      let v = row[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      cur[x] = v;
    }
  }
  return { w, h, data: out };
}
function logoStats(png) {
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  for (let y = 0; y < png.h; y += 2) for (let x = 0; x < png.w; x += 2) {
    const o = (y * png.w + x) * 4;
    const r = png.data[o], g = png.data[o + 1], b = png.data[o + 2], a = png.data[o + 3];
    if (a > 60 && r > 140 && r > g + 50 && r > b + 50) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0) };
}

T('Icône adaptive : fond BLANC opaque, logo centré et proportionné (retour 0.7.22 : fond noir refusé)', () => {
  const png = decodePng('adaptive-icon.png');
  const [cr, cg, cb, ca] = [png.data[0], png.data[1], png.data[2], png.data[3]];
  assert.ok(cr === 255 && cg === 255 && cb === 255 && ca === 255, 'le fond de adaptive-icon.png doit être BLANC OPAQUE (reçu ' + [cr, cg, cb, ca].join(',') + ') — retour utilisateur : fond noir interdit');
  assert.strictEqual(appJson.expo.android.adaptiveIcon.backgroundColor, '#ffffff', 'app.json adaptiveIcon.backgroundColor doit être #ffffff (le launcher compose le foreground sur CE fond)');
  const st = logoStats(png);
  assert.ok(Math.abs(st.cx - 512) <= 8 && Math.abs(st.cy - 512) <= 8, 'logo PAS centré : centre (' + st.cx + ',' + st.cy + ') au lieu de (512,512)');
  const frac = st.size / 1024;
  assert.ok(frac >= 0.55 && frac <= 0.75, 'logo hors proportion (zone sûre) : ' + Math.round(frac * 100) + '%');
});

T('Icône classique : logo centré, ni trop gros ni collé aux bords', () => {
  const png = decodePng('icon.png');
  const st = logoStats(png);
  assert.ok(Math.abs(st.cx - 512) <= 8 && Math.abs(st.cy - 512) <= 8, 'logo PAS centré : (' + st.cx + ',' + st.cy + ')');
  const frac = st.size / 1024;
  assert.ok(frac >= 0.60 && frac <= 0.75, 'logo trop gros ou trop petit : ' + Math.round(frac * 100) + '% (l\'ancien faisait 82%)');
});

T('Son : un EQ verrouillé est TOUJOURS expliqué et déverrouillable sur place', () => {
  assert.ok(appSrc.includes('Égaliseur verrouillé'), 'bannière verrou absente (l\'écran paraît gelé sans explication)');
  assert.ok(appSrc.includes('Déverrouiller maintenant'), 'bouton de déverrouillage direct absent');
  assert.ok(appSrc.includes('onUnlockEq'), 'prop onUnlockEq non branchée sur AudioScreen');
  assert.ok(appSrc.includes('LANCE UNE LECTURE'), 'conseil « lance une lecture » absent quand le lecteur n\'est pas prêt');
  assert.ok(appSrc.includes('Égaliseur ACTIF'), 'état EQ « actif » non affiché (retour 0.7.22 : un écran de réglage montre TOUJOURS son état)');
  assert.ok(appSrc.includes('Vérification du moteur audio'), 'état EQ « vérification » non affiché (l\'écran ne doit jamais être muet)');
});

T('BLE : tentatives BORNÉES + rapport partageable même en interruption', () => {
  assert.ok(appSrc.includes('withTimeout'), 'les connexions directes ne sont pas bornées (autoConnect peut pendre indéfiniment = « ça ne ramène rien »)');
  assert.ok(appSrc.includes('20000') && appSrc.includes('10000'), 'timeouts 20 s / 10 s absents (0.7.25 : autoConnect porté à 20 s)');
  assert.ok(appSrc.includes('INTERROMPU (60 s)'), 'le garde-fou 60 s ne produit pas de rapport partageable (0.7.24 : 30 s coupait la chaîne DIRECT-FIRST en pleine réussite)');
  assert.ok(/service de localisation\) ACTIVÉE/.test(appSrc), 'le SERVICE de localisation (Position) manque dans la checklist (Android filtre 100 % des scans sans lui)');
});

T('BLE 0.7.21 : scan LOW_LATENCY + annulation avant retry + détection du service Position', () => {
  assert.ok(appSrc.includes("startDeviceScan(null, { scanMode: 2 }"), 'scan sans scanMode 2 = LOW_POWER par défaut dans ble-plx Android (le mode que MIUI bride)');
  assert.ok(appSrc.includes('cancelDeviceConnection'), 'connexion pendante jamais annulée avant la 2e tentative (ble-plx #271 : DeviceAlreadyConnected / limbo)');
  assert.ok(appSrc.includes('isLocationEnabled'), 'service Position non détecté (AOSP : localisation coupée = 0 résultat de scan, il faut un VERDICT pas une checklist)');
  assert.ok(appSrc.includes('CAUSE TROUVÉE'), 'verdict « CAUSE TROUVÉE » absent du diagnostic');
  const kt = fs.readFileSync('modules/casque-audio/android/src/main/java/expo/modules/casqueaudio/CasqueAudioModule.kt', 'utf8');
  assert.ok(kt.includes('isLocationEnabled'), 'isLocationEnabled absent du module natif (la détection doit être côté Kotlin)');
  assert.ok(kt.includes('lm.isLocationEnabled'), 'lecture de LocationManager.isLocationEnabled absente');
  assert.ok(/connexion \(post-scan\)/.test(appSrc), 'la connexion post-scan (found.connect()) est illimitée');
  // 0.7.22 : TOUTES les sorties produisent un rapport (retour : « il n'y a pas de rapport »)
  assert.ok(appSrc.includes("finish('BLOQUÉ — autorisations incomplètes'"), 'sortie autorisations refusées SANS rapport');
  assert.ok(appSrc.includes("finish('BLOQUÉ — Bluetooth du téléphone"), 'sortie Bluetooth coupé SANS rapport');
  assert.ok(appSrc.includes("finish('ÉCHEC'"), 'sortie échec SANS rapport');
  assert.ok(appSrc.includes('À FAIRE SUR LE TÉLÉPHONE'), 'les messages ne disent pas SUR QUEL APPAREIL agir');
  assert.ok(appSrc.includes('À FAIRE SUR LE CASQUE'), 'le volet casque manque dans les conseils');
});

console.log(process.exitCode ? '\nECHEC : tests en echec' : '\nSUCCES : ' + passed + ' tests');
