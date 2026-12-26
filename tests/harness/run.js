// Harnais de reproduction DÉCLIC (reconstruit 0.7.15) — monte App.js réel avec stubs natifs.
// Usage : node run.js  → 9 scénarios, PASS/FAIL, exit 1 au premier échec.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
const babel = require(path.join(REPO, 'node_modules/@babel/core'));
const React = require(REPO + '/node_modules/react');
const RTR = require(REPO + '/node_modules/react-test-renderer');

const appSrc = fs.readFileSync(path.join(REPO, 'App.js'), 'utf8');
const { code } = babel.transformSync(appSrc, {
  filename: 'App.js',
  plugins: [
    require(path.join(REPO, 'node_modules/@babel/plugin-transform-modules-commonjs')),
    require(path.join(REPO, 'node_modules/@babel/plugin-transform-react-jsx')),
    require(path.join(REPO, 'node_modules/@babel/plugin-proposal-class-properties')),
  ],
});

// ---------- stubs ----------
const RNContext = { alerts: [], vibrations: [], trackCalls: [], bleFail: false, asynFail: false, tpSetupFail: null, nativeCasque: true };

// 0.7.20 : les composants RN transmettent leurs ENFANTS a l'arbre de test,
// sinon le smash test ne voit aucun bouton (Tout rendait null).
const Pass = (p) => (p && p.children !== undefined && p.children !== null)
  ? React.createElement(React.Fragment, null, p.children) : null;
const RN = {
  SafeAreaView: Pass, View: Pass, Text: Pass, ScrollView: Pass,
  TouchableOpacity: Pass, Switch: Pass, Modal: Pass, TextInput: Pass,
  Image: Pass, ImageBackground: Pass, StatusBar: () => null,
  Alert: { alert: (...a) => RNContext.alerts.push(a[0]) },
  StyleSheet: { create: (s) => s, absoluteFill: {}, flatten: (s) => s },
  Platform: { OS: 'android', Version: 33, select: (o) => o.android },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  useColorScheme: () => 'dark',
  BackHandler: { addEventListener: () => ({ remove: () => {} }), removeEventListener: () => {} },
  NativeModules: {},
  Share: { share: async () => {} },
  PermissionsAndroid: {
    PERMISSIONS: { BLUETOOTH_CONNECT: 'bc', BLUETOOTH_SCAN: 'bs', ACCESS_FINE_LOCATION: 'loc' },
    RESULTS: { GRANTED: 'granted' },
    request: async () => 'granted',
  },
  Linking: { openSettings: async () => {}, openURL: async () => {} },
  Vibration: { vibrate: (ms) => RNContext.vibrations.push(ms) },
  Animated: {
    Value: class { constructor(v){ this._v = v; } setValue(v){ this._v = v; } addListener(){ return { remove(){} }; } removeListener(){} stopAnimation(cb){ if (cb) cb(this._v); } },
    timing: (v, o) => ({ start: (cb) => cb && cb({ finished: true }), stop: () => {} }),
    parallel: (a) => ({ start: (cb) => cb && cb({ finished: true }), stop: () => {} }),
    sequence: (a) => ({ start: (cb) => cb && cb({ finished: true }), stop: () => {} }),
    loop: (a) => ({ start: () => {}, stop: () => {} }),
    event: () => () => {},
    View: Pass,
  },
};

function makeTP(over) {
  const Cap = { Play: 'play', Pause: 'pause', SkipToNext: 'next', SkipToPrevious: 'prev', SeekTo: 'seek' };
  const base = {
    Capability: Cap,
    State: { Playing: 3, Paused: 2, Ready: 6, None: 0 },
    Event: { RemotePlay: 'remote-play', RemotePause: 'remote-pause', RemoteNext: 'remote-next', RemotePrevious: 'remote-previous', RemoteSeek: 'remote-seek', PlaybackState: 'playback-state', PlaybackActiveTrackChanged: 'playback-active-track-changed' },
    registerPlaybackService: (fn) => RNContext.trackCalls.push(['registerPlaybackService']),
    addEventListener: () => ({ remove: () => {} }),
    setupPlayer: async () => { if (RNContext.tpSetupFail === 'throw') throw new Error('setup boom'); if (RNContext.tpSetupFail === 'reject') throw new Error('setup reject'); return true; },
    updateOptions: async (o) => RNContext.trackCalls.push(['updateOptions']),
    reset: async () => {}, add: async () => {}, skip: async () => {}, play: async () => {}, pause: async () => {},
    setVolume: async (v) => RNContext.trackCalls.push(['setVolume', v]), seekTo: async () => {}, seekBy: async () => {},
    skipToNext: async () => {}, skipToPrevious: async () => {},
    getProgress: async () => ({ position: 0, duration: 0 }),
  };
  return Object.assign(base, over || {});
}

const asyncStore = { getItem: async (k) => { if (RNContext.asynFail === 'throw') throw new Error('storage locked'); if (RNContext.asynFail === 'slow') return new Promise((res) => setTimeout(() => res(null), 20000)); return null; }, setItem: async () => {}, removeItem: async () => {} };

const stubs = {
  'react-native': RN,
  '@react-native-async-storage/async-storage': { __esModule: true, default: asyncStore },
  'expo-document-picker': { getDocumentAsync: async () => ({ canceled: true }) },
  'expo-file-system': { getInfoAsync: async () => ({ exists: true }), cacheDirectory: '/cache/', documentDirectory: '/docs/', readAsStringAsync: async () => '', writeAsStringAsync: async () => {} },
  'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async () => {} },
  'expo-secure-store': { getItemAsync: async () => null, setItemAsync: async () => {} },
  'expo-linear-gradient': { LinearGradient: (p) => (p && p.children) ? React.createElement(React.Fragment, null, p.children) : null },
  // 0.7.25 : slider NATIF — le harnais ne peut pas rendre un composant natif ; stub qui
  // rend un View vide (le comportement tactile n est PAS testé ici, seulement le montage).
  '@react-native-community/slider': { __esModule: true, default: (p) => null },
  'react-native-track-player': makeTP(),
  'react-native-ble-plx': RNContext.bleFail ? { BleManager: class { state(){ return Promise.resolve('poweredOff'); } } } : { BleManager: class { state(){ return Promise.resolve('poweredOn'); } startDeviceScan(){} stopDeviceScan(){} connectToDevice(){ return Promise.reject(new Error('x')); } destroy(){} } },
};

// modules/casque-audio : module local — stub ou réel ? Le JS du module ne fait que relayer ;
// on stubbe pour contrôler la liste de sorties.
stubs['./modules/casque-audio'] = { __esModule: true, default: RNContext.nativeCasque ? {
  listOutputs: async () => [
    { id: 1, name: 'oraimo OpenLoop', type: 'A2DP', bluetooth: true },
    { id: 2, name: 'oraimo OpenLoop', type: 'SCO', bluetooth: true },
    { id: 3, name: 'WT-2000', type: 'BLE', bluetooth: true },
    { id: 4, name: 'WT-2000', type: 'A2DP', bluetooth: true },
    { id: 5, name: 'WT-2000', type: 'SCO', bluetooth: true },
  ],
  batteryLevels: async () => ({ 'oraimo OpenLoop': 77 }), // 0.7.18 : le stub expose la batterie
  bondedBluetooth: async () => ([{ name: 'oraimo OpenLoop', address: 'AA:BB:CC:DD:EE:FF' }]), // 0.7.18 : appairés
  startWatch: () => {}, addListener: () => ({ remove: () => {} }),
} : null };

// modules relatifs réels : lib/palette, lib/metadata, lib/blediag
function realRequire(rel) {
  const p = path.join(REPO, rel);
  if (fs.existsSync(p + '.js')) return require(p);
  throw new Error('module introuvable: ' + rel);
}

function makeRequire() {
  return function (name) {
    if (name === 'react') return React;
    if (stubs[name] !== undefined) return stubs[name];
    if (name.startsWith('.')) return realRequire(name);
    throw new Error('require non stubbé : ' + name);
  };
}

function mount(label, prep, checks) {
  return new Promise((resolve) => {
    prep && prep();
    RNContext.alerts.length = 0; RNContext.trackCalls.length = 0;
    const M = { exports: {} };
    let App;
    try {
      new Function('require', 'module', 'exports', code)(makeRequire(), M, M.exports);
      App = M.exports.default;
      if (typeof App !== 'function') throw new Error('export default absent');
    } catch (e) {
      return resolve({ label, ok: false, why: 'chargement: ' + e.message });
    }
    let el;
    try { el = React.createElement(App); } catch (e) { return resolve({ label, ok: false, why: 'createElement: ' + e.message }); }
    try {
      let r;
      r = RTR.create(el);
      // laisse les effets tourner
      setTimeout(() => {
        try {
          RTR.act(() => { r.update(React.createElement(App)); r.unmount(); });
          const why = checks ? checks() : null;
          resolve(why ? { label, ok: false, why } : { label, ok: true });
        } catch (e) { resolve({ label, ok: false, why: 'cycle/effets: ' + e.message }); }
      }, 250);
    } catch (e) { resolve({ label, ok: false, why: 'rendu: ' + e.message }); }
  });
}

const scenarios = [
  ['S1 nominal (dark, TP ok)', null, null],
  ['S2 nominal (light)', (c) => { RN.useColorScheme = () => 'light'; }, null],
  ['S3 setupPlayer REJET', (c) => { RNContext.tpSetupFail = 'reject'; }, () => null],
  ['S4 setupPlayer THROW', (c) => { RNContext.tpSetupFail = 'throw'; }, () => null],
  ['S5 AsyncStorage bloqué', (c) => { RNContext.asynFail = 'throw'; }, () => null],
  ['S6 AsyncStorage lent', (c) => { RNContext.asynFail = 'slow'; }, () => null],
  ['S7 module natif CasqueAudio absent', (c) => { stubs['./modules/casque-audio'] = { __esModule: true, default: null }; }, () => null],
  ['S8 updateOptions THROW', (c) => { stubs['react-native-track-player'] = makeTP({ updateOptions: async () => { throw new Error('opt boom'); } }); }, () => null],
  ['S9 updateOptions absent (vieux patch)', (c) => { const tp = makeTP(); delete tp.updateOptions; stubs['react-native-track-player'] = tp; }, () => null],
];

// S10 — SMASH TEST : chaque bouton rendu est reellement presse (onPress appele).
// Objectif : attraper les ReferenceError comme menuTrack (0.7.18) qui ne survivait
// pas a la pression d'un bouton mais passait tous les tests statiques.
async function smashTest() {
  // HYGIENE : les scenarios S5-S9 mutent le contexte et les stubs partages.
  // Sans reset, le smash herite d'un AsyncStorage bloque (asynFail='slow', 20 s)
  // -> ready jamais true -> arbre vide -> 0 boutons. Biais decouvert le 0.7.20.
  RNContext.asynFail = false; RNContext.tpSetupFail = null; RNContext.bleFail = false;
  RNContext.nativeCasque = true;
  stubs['react-native-track-player'] = makeTP();
  stubs['./modules/casque-audio'] = { __esModule: true, default: {
    listOutputs: async () => [
      { id: 1, name: 'oraimo OpenLoop', type: 'A2DP', bluetooth: true },
      { id: 2, name: 'oraimo OpenLoop', type: 'SCO', bluetooth: true },
      { id: 3, name: 'WT-2000', type: 'BLE', bluetooth: true },
      { id: 4, name: 'WT-2000', type: 'A2DP', bluetooth: true },
      { id: 5, name: 'WT-2000', type: 'SCO', bluetooth: true },
    ],
    batteryLevels: async () => ({ 'oraimo OpenLoop': 77 }),
    bondedBluetooth: async () => ([{ name: 'oraimo OpenLoop', address: 'AA:BB:CC:DD:EE:FF' }]),
    startWatch: () => {}, addListener: () => ({ remove: () => {} }),
  } };
  return new Promise((resolve) => {
    RNContext.alerts.length = 0; RNContext.trackCalls.length = 0;
    const M = { exports: {} };
    let App;
    try {
      new Function('require', 'module', 'exports', code)(makeRequire(), M, M.exports);
      App = M.exports.default;
    } catch (e) { return resolve({ ok: false, why: 'chargement: ' + e.message, pressed: 0 }); }
    let r;
    try { r = RTR.create(React.createElement(App)); } catch (e) { return resolve({ ok: false, why: 'rendu: ' + e.message, pressed: 0 }); }
    setTimeout(() => {
        // Worklist a signatures : on re-interroge TOUJOURS l'arbre frais, et on presse
      // chaque signature (label + textes du sous-arbre) une seule fois. Evite de presser
      // des boutons perimes ("Unable to find node on an unmounted component") apres un
      // re-render : dans la vraie app, on ne peut pas toucher un bouton disparu.
      const seen = new Set(); const errs = []; let pressed = 0;
      const sigOf = (n) => { let s = String(n.props.accessibilityLabel || '') + '|';
        try { n.findAll(() => true).forEach((c) => { if (typeof c.props.children === 'string') s += c.props.children + '\u00a7'; }); } catch (e) {}
        return s.slice(0, 200); };
      for (let round = 0; round < 500; round++) {
        let list;
        try { list = r.root.findAll((n) => n.props && typeof n.props.onPress === 'function'); }
        catch (e) { break; }
        if (!list.length) break;
        let target = null, sg = null;
        for (const n of list) { const s = sigOf(n); if (!seen.has(s)) { target = n; sg = s; break; } }
        if (!target) break;
        seen.add(sg);
        try { RTR.act(() => { target.props.onPress(); }); pressed++; }
        catch (e) { errs.push(String((e && e.message) || e).slice(0, 120)); }
      }
      if (process.env.ONLY_MUSIQUE === '1') {
        let ovText = null;
        try { r.root.findAll((n) => { const c = n.props && n.props.children;
          if (typeof c === 'string' && (c.indexOf('Erreur de d\u00e9marrage') >= 0 || c.indexOf('rencontr\u00e9 une erreur au d\u00e9marrage') >= 0)) ovText = c; return false; }); } catch (e) {}
        console.log('DEBUGISOL overlay=', JSON.stringify(ovText));
        console.log('DEBUGISOL tab=' + global.__declicTab + ' musiqueRenders=' + (global.__declicMusiqueRenders || 0) + ' openTabs=' + JSON.stringify(global.__declicOpenTab || [])); resolve({ ok: errs.length === 0, why: errs.slice(0,3).join('|'), pressed }); return;
      }
      // Le piege d'erreurs de l'app AVALe les exceptions (overlay au lieu de crash) :
      // detecter l'overlay = detecter un bug reel (ex. menuTrack absent -> crash Musique).
      let overlay = false;
      try {
        r.root.findAll((n) => {
          const c = n.props && n.props.children;
          if (typeof c === 'string' && (c.indexOf('Erreur de d\u00e9marrage') >= 0
            || c.indexOf('rencontr\u00e9 une erreur au d\u00e9marrage') >= 0)) overlay = true;
          return false;
        });
      } catch (e) {}
      try { RTR.act(() => { r.unmount(); }); } catch (e) { errs.push('unmount: ' + e.message); }
      if (overlay) errs.unshift('OVERLAY ERREUR FATALE affich\u00e9 (bug aval\u00e9 par le pi\u00e8ge)');
      resolve({ ok: errs.length === 0, why: errs.slice(0, 5).join(' | '), pressed });
    }, 250);
  });
}

(async () => {
  let fails = 0;
  for (const [label, prep, checks] of scenarios) {
    const r = await mount(label, prep, checks);
    console.log((r.ok ? 'PASS' : 'FAIL') + ' | ' + r.label + (r.ok ? '' : ' — ' + r.why));
    if (!r.ok) fails++;
  }
  // invariant : registerPlaybackService posé au chargement (1 fois par montage)
  console.log('---');
  console.log('Appels TrackPlayer au dernier montage :', JSON.stringify(RNContext.trackCalls));
    if (fails) { console.log('ECHEC : ' + fails + ' sc\u00e9nario(s)'); process.exit(1); }
  const sm = await smashTest();
  if (!sm.ok) { console.log('ECHEC SMASH TEST (' + sm.pressed + ' boutons press\u00e9s) : ' + sm.why); process.exit(1); }
  console.log('SMASH TEST : ' + sm.pressed + ' boutons r\u00e9ellement press\u00e9s, 0 crash');
  console.log('AUCUN crash JS au montage/effets (9 sc\u00e9narios)');})();
