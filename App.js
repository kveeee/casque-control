import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  SafeAreaView, View, Text, ScrollView, TouchableOpacity, Switch,
  Modal, Alert, StyleSheet, StatusBar, Platform, PanResponder, TextInput, useColorScheme,
  Image, ImageBackground, BackHandler, NativeModules, Share, PermissionsAndroid,
  Linking, Vibration, Animated,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
// 0.7.25 : slider NATIF (composant standard Android) — voir le commentaire au-dessus de Bar.
import Slider from '@react-native-community/slider';

// Feedback haptique léger (Material 3) — silencieux si indisponible.
const haptic = (ms) => { try { Vibration.vibrate(ms || 10); } catch (e) {} };
// Clic sonore retiré en 0.7.13 (le paquet audio natif a été éliminé du démarrage). Le no-op ci-dessous
// est OBLIGATOIRE : 5 appels existent (openTab, goBackTab, togglePlay, nextTrack,
// prevTrack) — sans cette définition, chaque pression de bouton levait
// « ReferenceError: Property 'click' doesn't exist » (prouvé par le piège 0.7.13).
// Le retour tactile reste assuré par haptic() à chaque site d'appel.
const click = () => {};
// Couleur de la notification média (0.7.15) : entier ARGB dérivé de la teinte du thème.
const argbFromHue = (h) => { try { const { r, g, b } = hslRgb(h || 45, 55, 32); return (255 << 24) | (r << 16) | (g << 8) | b; } catch (e) { return 0xFF222222; } };

// --- 0.7.26 : PNG UNI de la teinte du thème (pochette de secours) -----------------------
// Android 13+/MIUI décide la couleur de la notification média d'après la POCHETTE
// (palette de l'image), pas d'après `color`/`colorized` de l'app. Sans pochette, on
// passe donc une image unie de la teinte : la notification et l'écran de veille se
// teintent. Générateur PNG en pur JS (Hermes n'a pas Buffer) : deflate STOCKÉ (sans
// compression) + CRC32 + Adler32, image 8x8 RGBA.
const B64T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64enc(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    out += B64T[b0 >> 2] + B64T[((b0 & 3) << 4) | ((b1 === undefined ? 0 : b1) >> 4)];
    out += b1 === undefined ? '=' : B64T[((b1 & 15) << 2) | ((b2 === undefined ? 0 : b2) >> 6)];
    out += b2 === undefined ? '=' : B64T[b2 & 63];
  }
  return out;
}
function crc32(bytes) {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); table[n] = c >>> 0; }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function adler32(bytes) {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 65521; b = (b + a) % 65521; }
  return (((b << 16) | a) >>> 0);
}
function u32be(v) { return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  out[0] = (data.length >>> 24) & 255; out[1] = (data.length >>> 16) & 255; out[2] = (data.length >>> 8) & 255; out[3] = data.length & 255;
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) { out[4 + i] = type.charCodeAt(i); body[i] = type.charCodeAt(i); }
  body.set(data, 4);
  out.set(data, 8);
  const c = crc32(body);
  out[8 + data.length] = (c >>> 24) & 255; out[9 + data.length] = (c >>> 16) & 255; out[10 + data.length] = (c >>> 8) & 255; out[11 + data.length] = c & 255;
  return out;
}
function pngSolidBase64(r, g, b) {
  const W = 8, H = 8;
  const raw = new Uint8Array(H * (1 + W * 4));
  let o = 0;
  for (let y = 0; y < H; y++) {
    raw[o++] = 0; // filtre None
    for (let x = 0; x < W; x++) { raw[o++] = r; raw[o++] = g; raw[o++] = b; raw[o++] = 255; }
  }
  // zlib : en-tête 0x78 0x01 + bloc STOCKÉ (LEN/NLEN en petit-boutiste) + Adler32
  const idat = new Uint8Array(2 + 5 + raw.length + 4);
  idat[0] = 0x78; idat[1] = 0x01;
  idat[2] = 1; // BFINAL=1, BTYPE=00 (stocké)
  idat[3] = raw.length & 255; idat[4] = (raw.length >>> 8) & 255;
  idat[5] = (~raw.length) & 255; idat[6] = ((~raw.length) >>> 8) & 255;
  idat.set(raw, 7);
  const ad = adler32(raw);
  idat[7 + raw.length] = (ad >>> 24) & 255; idat[8 + raw.length] = (ad >>> 16) & 255; idat[9 + raw.length] = (ad >>> 8) & 255; idat[10 + raw.length] = ad & 255;
  const ihdr = new Uint8Array([...u32be(W), ...u32be(H), 8, 6, 0, 0, 0]); // 8 bits, RGBA
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', new Uint8Array(0))];
  let total = 0; for (const p of parts) total += p.length;
  const png = new Uint8Array(total);
  let off = 0; for (const p of parts) { png.set(p, off); off += p.length; }
  return b64enc(png);
}
function tintPngBase64(hue) {
  try {
    const { r, g, b } = hslRgb(hue || 45, 55, 32);
    return pngSolidBase64(r, g, b);
  } catch (e) { return pngSolidBase64(34, 30, 24); }
}
// Options complètes de la notification média (0.7.16) — construites ICI pour pouvoir être
// ré-émises à l'identique après une interruption système (appel, micro d'une autre app…).
const notifOptions = (hue) => {
  const Cap = (RNTPE && RNTPE.Capability) || {};
  const caps = [Cap.Play, Cap.Pause, Cap.SkipToNext, Cap.SkipToPrevious, Cap.SeekTo].filter((x) => x != null);
  return {
    capabilities: caps,
    compactCapabilities: caps.slice(0, 4),
    notificationCapabilities: caps.slice(0, 4),
    color: argbFromHue(hue),
    colorized: true,
    // 0.7.26 (retour : « on ne peut pas déplacer le curseur pendant la lecture dans la
    // notification / l'écran de veille — seulement dans l'app ») : CAUSE PROUVÉE par la
    // doc officielle (rntp.dev) — la timeline seekable de la notification n'est active QUE
    // si progressUpdateEventInterval est défini (non nul). Le handler remote-seek existait
    // déjà dans le service : c'était ce drapeau qui manquait.
    progressUpdateEventInterval: 1,
  };
};
// Ordre horizontal des onglets (pour l'animation directionnelle gauche/droite).
const TAB_ORDER = ['accueil', 'musique', 'appareil', 'reglages'];

let DocumentPicker = null;
let FileSystem = null;
let Sharing = null;
let CasqueAudio = null;
let TrackPlayer = null;
let RNTPE = null;
try { DocumentPicker = require('expo-document-picker'); } catch (e) {}
try { FileSystem = require('expo-file-system'); } catch (e) {}
try { Sharing = require('expo-sharing'); } catch (e) {}
try { CasqueAudio = require('./modules/casque-audio').default; } catch (e) {}
try { const _m = require('react-native-track-player'); TrackPlayer = _m.default || _m; RNTPE = _m; } catch (e) {}
let SecureStore = null;
try { SecureStore = require('expo-secure-store'); } catch (e) {}
let LinearGradient = null;
try { LinearGradient = require('expo-linear-gradient'); } catch (e) {}
const LGView = LinearGradient ? LinearGradient.LinearGradient : null;

// ---- JOURNAL DE DÉMARRAGE + PIÈGE D'ERREURS FATALES (0.7.13) ----
// Si une erreur fatale survient, elle est AFFICHÉE À L'ÉCRAN au lieu de fermer l'app.
const BOOT_LOG = [];
const logBoot = (s) => { BOOT_LOG.push(s); if (BOOT_LOG.length > 50) BOOT_LOG.shift(); };
let fatalErr = null;
let fatalNotifs = [];
function recordFatal(e) {
  fatalErr = { msg: String((e && (e.message || e)) || 'inconnue'), stack: String((e && e.stack) || '').slice(0, 1600), log: BOOT_LOG.join('  \u2022  ') };
  logBoot('ERREUR FATALE: ' + fatalErr.msg.slice(0, 80));
  for (const f of fatalNotifs) { try { f(); } catch (_) {} }
}
if (global.ErrorUtils && global.ErrorUtils.setGlobalHandler) {
  global.ErrorUtils.setGlobalHandler((e, isFatal) => { recordFatal(e); });
}

const { readAudioTags, cleanTrackTitle } = require('./lib/metadata');
let BleManagerClass = null;
try { BleManagerClass = require('react-native-ble-plx').BleManager; } catch (e) {}
const { baseUuid, labelService, labelChar, shortUuid, buildReport } = require('./lib/blediag');
const { b64ToBytes } = require('./lib/metadata');
if (TrackPlayer && TrackPlayer.registerPlaybackService) {
  TrackPlayer.registerPlaybackService(() => async (data) => {
    const ev = data && data.type;
    try {
      if (ev === 'remote-play' || ev === 'play') await TrackPlayer.play();
      else if (ev === 'remote-pause' || ev === 'pause') await TrackPlayer.pause();
      else if (ev === 'remote-next' || ev === 'skipToNext') await TrackPlayer.skipToNext();
      else if (ev === 'remote-previous' || ev === 'skipToPrevious') await TrackPlayer.skipToPrevious();
      else if (ev === 'remote-seek' || ev === 'seek') await TrackPlayer.seekTo(data.position);
      else if (ev === 'remote-stop' || ev === 'stop') await TrackPlayer.reset();
      else if (ev === 'remote-set-volume' || ev === 'setVolume') await TrackPlayer.setVolume(data.volume);
    } catch (e) {}
  });
}

const STORAGE_KEY = 'cc_state_v2';
// 0.7.20 : derniere page visitee (l'app reouvre dessus) ; sans sauvegarde -> Accueil.
const TAB_KEY = 'cc_last_tab_v1';

// Palette + outils WCAG deplaces dans lib/palette.js (testes en CI)
const { hslRgb, hsl, hsla, ACCENTS, GRAYS, buildAccent, wcagRatio } = require('./lib/palette');

const EQ_BANDS = ['60', '150', '400', '1k', '2.4k', '15k'];
const RAW_PRESETS = {
  'Flat': [50, 50, 50, 50, 50, 50],
  'Bass boost': [85, 75, 60, 45, 40, 42],
  'Podcast': [-10, 30, 60, 70, 55, 20],
  'Gaming': [70, 40, 45, 65, 80, 55],
  'Nuit': [25, 35, 50, 45, 35, 15],
  'Vocal clair': [-15, 10, 45, 75, 70, 40],
  'Concert': [70, 55, 45, 55, 65, 75],
};
const toDb = (v) => Math.round(((v - 50) * 12) / 50 * 10) / 10;
const PRESETS = {};
Object.keys(RAW_PRESETS).forEach((k) => { PRESETS[k] = RAW_PRESETS[k].map(toDb); });
// 0.7.24 : l’EQ réel du téléphone (android.media.audiofx.Equalizer) expose ses PROPRES
// bandes (souvent 5) et sa propre plage (ex. ±15 dB). resampleGains rééchantillonne une
// courbe source (preset 6 bandes ou état sauvegardé d’une autre longueur) sur n bandes.
const resampleGains = (src, n) => {
  const s = Array.isArray(src) && src.length ? src : [0];
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1)) * (s.length - 1);
    const lo = Math.floor(t);
    const hi = Math.min(s.length - 1, lo + 1);
    const fr = t - lo;
    out.push(Math.round((s[lo] * (1 - fr) + s[hi] * fr) * 10) / 10);
  }
  return out;
};
// 0.7.24 : libellé lisible d’une fréquence centrale réelle (ex. 60 → « 60 Hz », 2300 → « 2,3 kHz »).
const fmtHz = (hz) => (hz >= 1000 ? (Math.round(hz / 100) / 10).toString().replace('.', ',') + ' kHz' : Math.round(hz) + ' Hz');

const ACTIONS = [
  'Lecture / Pause', 'Piste suivante', 'Piste précédente', 'Assistant vocal',
  'Mode transparence', 'ANC on/off', 'Volume +', 'Volume −',
  'Lancer un mood', 'Minuteur sommeil',
];
const DELAYS = [0.5, 1, 2];
const MOODS = { 'Détente': '😌', 'Motivation': '🔥', 'Focus': '🎯', 'Triste': '🌧️', 'Fête': '🎉' };
const ACCOUNTS = [
  { id: 'yt', name: 'YouTube Music', desc: 'Streaming + playlists' },
  { id: 'spotify', name: 'Spotify', desc: 'Streaming' },
  { id: 'deezer', name: 'Deezer', desc: 'Streaming' },
  { id: 'gmail', name: 'Google (compte)', desc: 'Connexion unifiée YouTube & Drive' },
  { id: 'local', name: 'Fichiers locaux', desc: 'MP3, FLAC stockés sur le téléphone' },
];
const CODECS = ['SBC', 'AAC', 'aptX', 'LDAC', 'LC3'];
const initialTracks = [];
const defaultBindings = [
  { id: 'b1', side: 'Droit', gesture: 'Double-tap', holdMs: 800, repeat: 1, steps: [{ type: 'action', name: 'Lecture / Pause' }] },
  { id: 'b2', side: 'Droit', gesture: 'Triple-tap', holdMs: 800, repeat: 1, steps: [{ type: 'action', name: 'Piste suivante' }] },
  { id: 'b3', side: 'Gauche', gesture: 'Appui long', holdMs: 1000, repeat: 1, steps: [{ type: 'action', name: 'ANC on/off' }] },
  { id: 'b4', side: 'Droit', gesture: 'Appui long', holdMs: 1500, repeat: 1, steps: [{ type: 'action', name: 'Assistant vocal' }] },
];
const stepLabel = (s) => (s.type === 'delay' ? 'Attendre ' + s.s + ' s' : s.name);
const gestureName = (b) => (b.gesture === 'Appui long' ? 'Appui long ' + b.holdMs / 1000 + ' s' : b.gesture);

const DEFAULT_STATE = {
  accentName: 'Menthe',
  customHue: 140,
  grayName: 'Nuit profonde',
  themeAuto: false,
  eq: [0, 0, 0, 0, 0, 0],
  preset: 'Flat',
  eqOn: true,
  bgUri: '',
  bgOn: false,
  bgGrad: 3,
  coverLookup: true, // 0.7.18 : activé par défaut (retour utilisateur : la pochette ne se chargeait jamais)
  // 0.7.26 : le réglage de volume séparé est supprimé — le volume de lecture = volume système (boutons physiques), l'app n'impose que maxVolume.
  // 0.7.15 : plafond par défaut relevé à 100 % (retour utilisateur : le volume était bridé).
  // L'avertissement auditif (>85 %) reste affiché, mais rien n'est bloqué par défaut.
  maxVolume: 100,
  anc: true,
  transparency: false,
  bindings: defaultBindings,
  accounts: ['local'],
  limits: {
    dailyLimit: 180,
    log: {},
    scheduleOn: false,
    days: [true, true, true, true, true, false, false],
    eqLocked: false,
    ancLocked: false,
    pinEnabled: false,
  },
  automations: [
    { id: 1, name: '🌙 Réveil doux', desc: 'Connexion entre 6h et 9h → preset Nuit + volume 40 %', on: true },
    { id: 2, name: '🎯 Passage en Focus', desc: "Ouverture d'une app de travail → mood Focus + ANC forcé", on: true },
    { id: 3, name: '🔌 Batterie faible', desc: 'Sous 15 % de batterie → ANC off et volume plafonné à 50 %', on: false },
  ],
  tracks: initialTracks,
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function weekMinutes(L) {
  let total = 0;
  const now = Date.now();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now - i * 86400000).toISOString().slice(0, 10);
    total += L.log && L.log[d] ? L.log[d] : 0;
  }
  return total;
}

function Card({ ui, children, style }) {
  return (
    <View style={[st.card, { backgroundColor: ui.g.c1, borderColor: ui.g.line }, style]}>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 10, right: 10, height: 2, borderRadius: 2, backgroundColor: ui.a.mid, opacity: 0.28 }} />
      {children}
    </View>
  );
}

function Chip({ ui, active, children, onPress }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[st.chip, { minHeight: 44, justifyContent: 'center' }, active ? { backgroundColor: ui.a.mid } : { backgroundColor: 'transparent', borderColor: ui.g.chip, borderWidth: 1 }]}
    >
      <Text style={{ fontSize: 12, color: active ? ui.a.onAccent : ui.g.sub, fontWeight: active ? '600' : '400' }}>{children}</Text>
    </TouchableOpacity>
  );
}

function AccentButton({ ui, children, onPress, style }) {
  return (
    <TouchableOpacity onPress={onPress} style={[st.accentBtn, { backgroundColor: ui.a.mid }, style]}>
      <Text style={{ color: ui.a.onAccent, fontWeight: '600', fontSize: 14 }}>{children}</Text>
    </TouchableOpacity>
  );
}

function Sw({ ui, checked, onChange, disabled }) {
  return (
    <Switch
      value={checked}
      disabled={disabled}
      onValueChange={onChange}
      trackColor={{ false: ui.g.chip, true: ui.a.mid }}
      thumbColor={checked ? ui.a.onAccent : ui.g.sub}
    />
  );
}

// 0.7.25 DÉCISION FINALE sur les curseurs : le composant maison (PanResponder + mesure de
// largeur) a échoué TROIS fois sur le terrain (0.7.21 « c'est un mytho », 0.7.24 « le curseur
// ne passe pas ») alors que le seek-bar du lecteur, LUI, fonctionne. Règle de reprise :
// un composant tactile qui échoue 3 fois = le REMPLACER par le composant natif standard.
// Bar est désormais un wrapper du slider Android officiel (@react-native-community/slider,
// 4.5.5 — version recommandée par Expo SDK 52) : le drag est géré par Android lui-même,
// plus aucun calcul de position dans notre code. Mêmes props qu'avant : aucun point
// d'appel (EQ, plafond ×2, volume, quotas) ne change.
function Bar({ ui, value, min, max, step, onChange, disabled, color }) {
  return (
    <Slider
      style={{ height: 40 }}
      minimumValue={min}
      maximumValue={max}
      step={step || 1}
      value={value}
      disabled={!!disabled}
      minimumTrackTintColor={color || ui.a.mid}
      maximumTrackTintColor={ui.g.chip}
      thumbTintColor={color || ui.a.mid}
      onValueChange={onChange}
    />
  );
}

function Section({ ui, icon, title, sub, children }) {
  return (
    <Card ui={ui} style={{ marginBottom: 12 }}>
      <View style={st.secHead}>
        <Text style={{ fontSize: 16, color: ui.a.mid }}>{icon}</Text>
        <View style={{ flex: 1, marginLeft: 8 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt }}>{title}</Text>
          {sub ? <Text style={{ fontSize: 11, color: ui.g.sub }}>{sub}</Text> : null}
        </View>
      </View>
      {children}
    </Card>
  );
}

function ToggleRow({ ui, label, desc, value, onChange, disabled }) {
  return (
    <View style={[st.rowBetween, { paddingVertical: 10 }]}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={{ fontSize: 14, color: ui.g.txt }}>{label}</Text>
        {desc ? <Text style={{ fontSize: 12, color: ui.g.sub, marginTop: 2, lineHeight: 16 }}>{desc}</Text> : null}
      </View>
      <Sw ui={ui} checked={value} onChange={onChange} disabled={disabled} />
    </View>
  );
}

function deviceIcon(o) {
  if (!o) return '📻';
  const t = String(o.type || '');
  if (t.indexOf('A2DP') >= 0 || t.indexOf('BLE_HEADSET') >= 0 || t.indexOf('HEADSET') >= 0 || t.indexOf('HEADPHONES') >= 0 || t.indexOf('SCO') >= 0) return '🎧';
  if (o.wired) return '🎧';
  if (t.indexOf('SPEAKER') >= 0) return '🔊';
  if (t.indexOf('USB') >= 0) return '🔌';
  // Par défaut : casque — l'app cible des casques, pas des radios.
  return '🎧';
}

function deviceKind(o) {
  if (!o) return '';
  if (o.bluetooth) return 'Bluetooth';
  if (o.wired) return 'Filaire';
  return 'Sortie système';
}

function MatRow({ ui, status, icon, title, desc, onOpen }) {
  const map = {
    appareil: { label: 'Sur l’appareil', color: ui.a.mid },
    bientot: { label: 'Bientôt', color: ui.g.chip },
    non: { label: 'Non compatible', color: '#c06060' },
  };
  const m = map[status] || map.bientot;
  // 0.7.17 : une ligne peut pointer vers l'écran CENTRALISÉ qui gère la fonction
  // (modèle « liens de pages web » demandé par l'utilisateur) — plus de fantômes déconnectés.
  const Body = (
    <View style={{ marginBottom: 10 }}>
      <View style={st.rowBetween}>
        <Text style={{ fontSize: 13, color: ui.g.txt }}>{icon} {title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ borderRadius: 9, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: m.color }}>
            <Text style={{ fontSize: 10, color: '#ffffff', fontWeight: '600' }}>{m.label}</Text>
          </View>
          {onOpen ? <Text style={{ color: ui.a.text, fontSize: 17, marginLeft: 8 }}>{'\u203a'}</Text> : null}
        </View>
      </View>
      <Text style={{ fontSize: 11, color: ui.g.sub, lineHeight: 16, marginTop: 3 }}>{desc}</Text>
    </View>
  );
  // 0.7.17 : si onOpen est fourni, la ligne entiere est cliquable et mene a l'ecran centralise
  if (onOpen) {
    return (
      <TouchableOpacity onPress={onOpen} activeOpacity={0.85}>
        {Body}
      </TouchableOpacity>
    );
  }
  return Body;
}

// En-tete de page commun : meme structure visuelle sur tous les onglets
// (echelle d'espacement contrainte : 4 / 8 / 12 / 14 / 16 - Refactoring UI)
function PageHead({ ui, icon, title, sub, onBack }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} accessibilityLabel="Retour"
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -12, marginRight: 0 }}>
            <Text style={{ fontSize: 26, color: ui.g.txt, marginTop: -4 }}>{'\u2039'}</Text>
          </TouchableOpacity>
        ) : null}
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: ui.g.soft, borderWidth: 1, borderColor: ui.g.chip, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
          <Text style={{ fontSize: 16 }}>{icon}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 20, fontWeight: '700', color: ui.g.txt }}>{title}</Text>
          {sub ? <Text style={{ fontSize: 12, color: ui.g.sub, marginTop: 2 }}>{sub}</Text> : null}
        </View>
      </View>
      <View style={{ height: 1, backgroundColor: ui.g.line, marginTop: 10 }} />
    </View>
  );
}

function AppareilScreen({ ui, connected, deviceName, outputs, refresh, busy, openTab, bleDiag, runBleDiag, battery, bonded }) {
  const list0 = (outputs || []).length ? outputs : (connected ? [{ name: deviceName || 'Casque', type: 'A2DP', bluetooth: true }] : []);
  // 0.7.20 (retour utilisateur : des appareils apparaissent 2-3 fois — comportement MIUI
  // documenté, la pile garde l'historique des appairages) : dédoublonnage par nom+type.
  const seenOut = new Set();
  const list = list0.filter((o) => {
    const k = (o.name || '?') + '|' + (o.type || '');
    if (seenOut.has(k)) return false;
    seenOut.add(k);
    return true;
  });
  return (
    <View>
      <PageHead ui={ui} icon="📱" title="Appareil" sub="Ton casque, tes écouteurs, tes sorties audio" />
      <Card ui={ui} style={{ marginBottom: 12, borderColor: connected ? ui.a.mid : ui.g.line }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 8 }}>📱 Appareils audio</Text>
        {list.length === 0 ? (
          <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18 }}>Aucun appareil pour l’instant. Connecte ton casque en Bluetooth ou branche des écouteurs filaires — Déclic les détecte tout seul.</Text>
        ) : list.map((o, i) => (
          <View key={i} style={[st.rowStart, { paddingVertical: 7 }]}>
            <View style={[st.iconBox, { backgroundColor: ui.g.soft, borderColor: (o.bluetooth || o.wired) ? ui.a.mid : ui.g.line }]}>
              <Text style={{ fontSize: 18 }}>{deviceIcon(o)}</Text>
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ fontSize: 13, fontWeight: '500', color: ui.g.txt }} numberOfLines={1}>{o.name || 'Sortie audio'}</Text>
              <Text style={{ fontSize: 11, color: ui.g.sub }}>{deviceKind(o)}{battery && battery[o.name] != null ? '  🔋 ' + battery[o.name] + ' %' : ''}</Text>
            </View>
            <View style={[st.dot, { backgroundColor: (o.bluetooth || o.wired) ? ui.a.text : ui.g.chip }]} />
          </View>
        ))}
        <TouchableOpacity onPress={refresh} style={[st.pillBtn, { borderColor: ui.g.chip, alignSelf: 'flex-start', marginTop: 10 }]}>
          <Text style={{ fontSize: 12, color: ui.g.txt }}>{busy ? 'Vérification…' : '↻ Revérifier'}</Text>
        </TouchableOpacity>
      </Card>


      {/* 0.7.25 : la vraie liste des appareils APPAIRÉS au téléphone (module natif
          bondedBluetooth) — preuve permanente, plus seulement pendant le diagnostic. */}
      <Card ui={ui} style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 6 }}>{'🤝'} Appairés au téléphone</Text>
        {(bonded || []).length === 0 ? (
          <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18 }}>Aucun appareil appairé trouvé. Appaire ton casque dans les réglages Bluetooth du téléphone, puis appuie sur « Revérifier ».</Text>
        ) : bonded.map((b, i) => {
          const isTarget = !!deviceName && String(b.name || '').toLowerCase().includes(deviceName.toLowerCase());
          return (
            <View key={i} style={[st.rowStart, { paddingVertical: 6 }]}>
              <Text style={{ fontSize: 16, marginRight: 8 }}>{isTarget ? '🎧' : '📡'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, color: ui.g.txt }} numberOfLines={1}>{b.name || 'Appareil'}</Text>
                <Text style={{ fontSize: 11, color: ui.g.sub }} numberOfLines={1}>{isTarget ? 'Cible du diagnostic Déclic' : (b.address || '')}</Text>
              </View>
              {isTarget ? <View style={[st.dot, { backgroundColor: ui.a.text }]} /> : null}
            </View>
          );
        })}
      </Card>

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 4 }}>{'\ud83d\udd2c'} Diagnostic du casque</Text>
        <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18, marginBottom: 10 }}>
          Prépare la connexion avancée à ton casque (réglages du fabricant : ANC, modes, gestes). Rien n'est envoyé sur Internet.
        </Text>
        <TouchableOpacity
          onPress={runBleDiag}
          disabled={bleDiag.busy}
          accessibilityLabel="Analyser le casque"
          style={{ backgroundColor: bleDiag.busy ? ui.g.chip : ui.a.mid, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginBottom: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: bleDiag.busy ? ui.g.sub : ui.a.onAccent }}>
            {bleDiag.busy ? 'Vérification en cours…' : '\ud83d\udd0d Tester la connexion au casque'}
          </Text>
        </TouchableOpacity>
        {bleDiag.log ? <Text style={{ fontSize: 12, color: ui.g.sub, marginBottom: 6 }}>{bleDiag.log}</Text> : null}
        {bleDiag.battery != null ? (
          <Text style={{ fontSize: 13, color: ui.a.text, marginBottom: 6 }}>{'\ud83d\udd0b'} Batterie (standard BLE) : {bleDiag.battery}</Text>
        ) : null}
        {bleDiag.services ? (
          <View>
            {bleDiag.services.map((sv, i) => {
              const lab = labelService(sv.uuid);
              return (
                <View key={i} style={{ paddingVertical: 5, borderTopWidth: i ? 1 : 0, borderTopColor: ui.g.line }}>
                  <Text style={{ fontSize: 12, color: lab ? ui.g.txt : ui.a.text, fontWeight: lab ? '400' : '600' }}>
                    {lab || 'Fonction spécifique au fabricant'}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
        {bleDiag.report ? (
          <TouchableOpacity
            onPress={() => { Share.share({ message: bleDiag.report }); }}
            accessibilityLabel="Partager le rapport BLE"
            style={{ marginTop: 8, borderWidth: 1, borderColor: ui.g.chip, borderRadius: 12, paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ fontSize: 13, color: ui.a.text }}>Partager le résultat</Text>
          </TouchableOpacity>
        ) : null}
      </Card>

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 4 }}>☰ Sections</Text>
        {[
          { icon: '🎚', title: 'Son', desc: 'Volume, plafond, égaliseur et presets', tab: 'audio' },
          { icon: '🎛', title: 'Touches', desc: 'Gestes et macros des boutons — à configurer', tab: 'touches' },
          { icon: '🎨', title: 'Personnalisation', desc: 'Couleurs, dégradés, photo de fond', tab: 'reglages' },
        ].map((sec) => (
          <TouchableOpacity key={sec.tab} onPress={() => openTab && openTab(sec.tab)}
            style={[st.rowBetween, { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ui.g.line, marginTop: 6 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '500', color: ui.g.txt }}>{sec.icon} {sec.title}</Text>
              <Text style={{ fontSize: 11, color: ui.g.sub }}>{sec.desc}</Text>
            </View>
            <Text style={{ color: ui.a.text, fontSize: 18 }}>›</Text>
          </TouchableOpacity>
        ))}
      </Card>

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 2 }}>Fonctions du casque — compatibilité</Text>
        <Text style={{ fontSize: 11, color: ui.g.sub, marginBottom: 10 }}>Chaque fonction est honnête : réelle, prévue, ou impossible sur ce modèle.</Text>
        <MatRow ui={ui} status="appareil" icon="🎮" title="Mode jeu" desc="Universel : appuie 2 secondes sur le bouton tactile de ton casque. Le détail exact est dans sa notice." />
        <MatRow ui={ui} status="non" icon="🔇" title="ANC / Réduction de bruit" onOpen={() => openTab && openTab('audio')} desc="Ce casque est un modèle ouvert : pas de réduction de bruit à piloter. Le réglage ANC de l’app reste dans Son, pour un casque compatible." />
        <MatRow ui={ui} status={(battery && (battery[deviceName] != null ? battery[deviceName] : Object.values(battery || {})[0]) != null) ? 'appareil' : 'bientot'} icon="🔋" title="Batterie du casque"
          desc={(() => {
            const v = battery && (battery[deviceName] != null ? battery[deviceName] : Object.values(battery || {})[0]);
            return v != null
              ? 'Batterie actuelle : ' + v + ' % (lue depuis Android, comme dans les paramètres Bluetooth). Appuie sur ↻ Revérifier pour actualiser.'
              : 'Branche ton casque en Bluetooth, puis ↻ Revérifier. Si le niveau ne s’affiche pas, ton casque n’en diffuse pas pour l’instant.';
          })()} />
        <MatRow ui={ui} status="appareil" icon="👆" title="Gestes personnalisés" onOpen={() => openTab && openTab('touches')} desc="Se règle dans la page Touches de l’app. Les touches du casque lui-même : bientôt, via la connexion avancée." />
      </Card>

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 6 }}>Qualité audio</Text>
        <Text style={{ fontSize: 11, color: ui.g.sub, lineHeight: 16 }}>Gérée automatiquement par Android — rien à régler, ton casque utilise déjà la meilleure qualité possible.</Text>
      </Card>
    </View>
  );
}

function AudioScreen({ ui, S, set, eqLocked, eqInfo, applyEq, eqStatus, eqErr, onBack, openTab, onUnlockEq }) {
  // 0.7.24 : bandes RÉELLES du matériel quand elles sont connues (renvoyées par
  // getEqualizerInfo après une lecture), sinon repli honnête sur les 6 bandes virtuelles
  // avec le bandeau « lance une lecture ». Plus de bandes inventées que le matériel n’a.
  const realBands = eqInfo && Array.isArray(eqInfo.centers) && eqInfo.centers.length ? eqInfo.centers : null;
  const eqMin = eqInfo ? Math.round(eqInfo.min) : -12;
  const eqMax = eqInfo ? Math.round(eqInfo.max) : 12;
  const bands = realBands ? realBands.map(fmtHz) : EQ_BANDS.map((b) => b + ' Hz');
  const applyPreset = (name) => {
    set({ preset: name, eq: resampleGains(PRESETS[name], realBands ? realBands.length : 6) });
    if (applyEq) setTimeout(applyEq, 80);
  };
  const setBand = (i, v) => {
    const eq = [...S.eq];
    eq[i] = Math.min(eqMax, Math.max(eqMin, Math.round(v * 10) / 10));
    set({ eq, preset: 'Custom' });
    if (applyEq) setTimeout(applyEq, 80);
  };
  return (
    <View>
      <PageHead ui={ui} icon="🎚" title="Son & égaliseur" sub="Préréglages et égaliseur du téléphone" onBack={onBack} />
      <Card ui={ui} style={{ marginBottom: 12 }}>
        <View style={st.rowBetween}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt }}>Égaliseur</Text>
          <Text style={{ fontSize: 12, color: ui.g.sub, fontStyle: 'italic' }}>
            {S.preset}{eqLocked ? ' 🔒' : ''}{eqInfo ? ' · actif' : eqStatus === 'indisponible' ? ' · indisponible' : ''}
          </Text>
        </View>
        {/* 0.7.21 (retour : « tout est fixé, pas réglable ») : si le verrou EQ est actif, on le
            dit ICI et on propose le déverrouillage direct — l'écran ne peut plus paraître gelé
            sans explication. */}
        {eqLocked ? (
          <View style={{ backgroundColor: '#3a2b10', borderRadius: 12, padding: 12, marginVertical: 10 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#ffd27d', marginBottom: 4 }}>🔒 Égaliseur verrouillé</Text>
            <Text style={{ fontSize: 11, color: '#ffe6bd', marginBottom: 8 }}>C'est pour ça que tout est figé ici (barres grisées, presets refusés). Le verrou se trouve dans Réglages → Protection auditive.</Text>
            <TouchableOpacity onPress={onUnlockEq} style={{ backgroundColor: '#8a5a12', borderRadius: 10, paddingVertical: 9, alignItems: 'center' }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#fff' }}>Déverrouiller maintenant</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <View style={[st.chipWrap, { marginVertical: 10 }]}>
          {Object.keys(PRESETS).map((p) => (
            <Chip key={p} ui={ui} active={S.preset === p} onPress={() => (eqLocked ? Alert.alert('Verrouillé', "L'égaliseur est verrouillé (Réglages → Protection auditive).") : applyPreset(p))}>
              {p}
            </Chip>
          ))}
        </View>
        <ToggleRow ui={ui} label="Activer l'égaliseur" desc="S'applique au son lu par Déclic (moteur audio natif)"
          value={S.eqOn} onChange={(v) => set({ eqOn: v })} />
        {/* 0.7.22 (retour : « rien de ce dont tu parles ») : l'état de l'EQ est TOUJOURS
            affiché — avant, quand tout marchait ou rien ne tournait, l'écran ne disait RIEN. */}
        <View style={{ backgroundColor: eqStatus === 'actif' ? '#12321c' : '#2b2416', borderRadius: 12, padding: 10, marginVertical: 8 }}>
          <Text style={{ fontSize: 12, color: eqStatus === 'actif' ? '#9fe8b8' : '#ffd27d', fontWeight: '700' }}>
            {eqStatus === 'actif' ? '✓ Égaliseur ACTIF' : eqStatus === 'indisponible' ? '⚠ Égaliseur pas encore actif' : '… Vérification du moteur audio'}
          </Text>
          <Text style={{ fontSize: 11, color: ui.g.sub, lineHeight: 16, marginTop: 4 }}>
            {eqStatus === 'actif'
              ? 'Bouge une barre PENDANT UNE LECTURE de musique : tu entends la différence tout de suite. L’EQ agit sur le son lu par Déclic, pas sur le volume du casque.'
              : eqStatus === 'indisponible'
                ? 'L’égaliseur agit sur le son lu par Déclic (téléphone). ' + (eqErr && /initial|not ready|not a function|pas de réponse/i.test(eqErr) ? 'Le lecteur n’était pas encore prêt : LANCE UNE LECTURE, puis bouge une barre, il s’activera.' : 'Détail : ' + (eqErr || 'moteur audio non accessible') + '. Lance une lecture puis réessaie.')
                : 'Le moteur audio se vérifie… lance une lecture pour l’activer plus vite.'}
          </Text>
        </View>
        {realBands ? (
          <Text style={{ fontSize: 10, color: ui.g.sub, marginBottom: 6 }}>
            Bandes réelles de ton téléphone : {realBands.length} — plage {eqMin} à +{eqMax} dB.
          </Text>
        ) : null}
        {bands.map((label, i) => (
          <View key={label + '-' + i} style={{ marginBottom: 10 }}>
            <View style={st.rowBetween}>
              <Text style={{ fontSize: 11, color: ui.g.sub }}>{label}</Text>
              <Text style={{ fontSize: 11, color: ui.a.text }}>
                {(typeof S.eq[i] === 'number' && S.eq[i] > 0) ? '+' : ''}{typeof S.eq[i] === 'number' ? S.eq[i] : 0} dB
              </Text>
            </View>
            <Bar ui={ui} min={eqMin} max={eqMax} step={1} value={typeof S.eq[i] === 'number' ? S.eq[i] : 0} disabled={eqLocked}
              onChange={(v) => (eqLocked ? null : setBand(i, v))} />
          </View>
        ))}
      </Card>

      {/* 0.7.26 VOLUME CENTRALISÉ (retour : « ça risque de faire désordre, double son ») :
          PLUS de curseur de volume séparé dans l'app — le volume de lecture se règle avec les
          BOUTONS PHYSIQUES du téléphone (volume système Android) et Déclic n'impose que le
          PLAFOND (multiplicateur fixe appliqué au flux). Un seul réglage d'intensité : le plafond. */}
      <Card ui={ui} style={{ marginBottom: 12 }}>
        {/* 0.7.16 (retour utilisateur : « c'est un mytho, on ne peut pas régler ») :
            le plafond est réglable ICI, dans Son, en plus de Réglages. */}
        <View style={{ marginTop: 0 }}>
          <View style={st.rowBetween}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt }}>🎚 Plafond de volume</Text>
            <Text style={{ fontSize: 14, color: ui.a.text }}>{S.maxVolume} %</Text>
          </View>
          {/* 0.7.18 : plus de rouge permanent — à 100 % la barre prend la couleur du thème (l'utilisateur lisait « bloqué »). */}
          <Bar ui={ui} min={40} max={100} value={S.maxVolume}
            onChange={(v) => {
              // 0.7.19 : plus d'Alert ici non plus — c'est elle qui rendait le plafond
              // « non réglable » au doigt (dialogue natif = drag interrompu à 85 %).
              set({ maxVolume: v });
              // 0.7.26 : le plafond EST le multiplicateur de volume de Déclic.
              if (TrackPlayer && TrackPlayer.setVolume) TrackPlayer.setVolume(v / 100).catch(() => {});
            }} />
          <Text style={{ fontSize: 10, color: S.maxVolume > 85 ? '#d9a441' : ui.g.sub, marginTop: 4 }}>
            {S.maxVolume > 85 ? '⚠ Au-delà de 85 %, prudence auditive (réglable librement)' : 'Seuil recommandé (≤ 85 %) : norme OMS'}
          </Text>
        </View>
      </Card>

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <ToggleRow ui={ui} label="Réduction de bruit (ANC)" desc="Isolation totale du bruit extérieur"
          value={S.anc || S.limits.ancLocked}
          disabled={S.limits.ancLocked}
          onChange={(v) => { set({ anc: v }); if (v) set({ transparency: false }); }} />
        {S.limits.ancLocked && <Text style={{ fontSize: 10, color: '#e06666', marginTop: 4 }}>🔒 ANC forcé (Réglages)</Text>}
        <ToggleRow ui={ui} label="Mode transparence" desc="Entendre ce qui vous entoure"
          value={S.transparency}
          onChange={(v) => { set({ transparency: v }); if (v) set({ anc: false }); }} />
      </Card>

      {/* 0.7.17 : liens de pages web — tout point de l'app mene a l'ecran CENTRALISE */}
      <Card ui={ui} style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: ui.g.txt, marginBottom: 8 }}>Aller plus loin</Text>
        {[
          { icon: '⌨️', title: 'Touches & raccourcis', desc: 'Gestes et macros des boutons', tab: 'touches' },
          { icon: '🔊', title: 'Casque, sorties et diagnostic', desc: 'Appareils, Bluetooth, diagnostic BLE', tab: 'appareil' },
        ].map((sec) => (
          <TouchableOpacity key={sec.tab} onPress={() => openTab && openTab(sec.tab)}
            style={[st.rowBetween, { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ui.g.line, marginTop: 6 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '500', color: ui.g.txt }}>{sec.icon} {sec.title}</Text>
              <Text style={{ fontSize: 11, color: ui.g.sub }}>{sec.desc}</Text>
            </View>
            <Text style={{ color: ui.a.text, fontSize: 18 }}>{'›'}</Text>
          </TouchableOpacity>
        ))}
      </Card>
    </View>
  );
}

function MusiqueScreen({ ui, S, set, player, setPlayer, play, togglePlay, nextTrack, prevTrack, seekBy, seekTo, openPlayer, onOpenAudio, queueAdd }) {
  const [moodFilter, setMoodFilter] = useState(null);
  const [q, setQ] = useState('');
  // 0.7.18 : menu morceau en feuille INTÉGRÉE (Modal) — l’Alert d’Android ne supporte que 3 boutons,
  // or on en avait 4 (Annuler / Lire maintenant / Lire ensuite / Lire à la fin) : comportement
  // non garanti, suspect n°1 du plantage rapporté. Une feuille maison n’a AUCUNE limite de boutons.
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newArtist, setNewArtist] = useState('');
  const [newMood, setNewMood] = useState('Détente');
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // 0.7.18.1 CORRECTIF GRAVE : l'état menuTrack avait été PERDU lors des edits (le bouton ⋯
  // appelait setMenuTrack et la feuille lisait menuTrack sans déclaration) → ReferenceError
  // au montage de MusiqueScreen = onglet Musique et chips Accueil « Continuer/Musique » morts.
  const [menuTrack, setMenuTrack] = useState(null);
  // 0.7.25 (retour : « 3000 sons, comment je m'y retrouve ») : tri du catalogue.
  // 'ajout' = ordre de la bibliothèque (défaut) — le tri n'est qu'une VUE, l'ordre stocké
  // est préservé (les ↑↓ du menu réordonnent l'ordre stocké, lui).
  const [tri, setTri] = useState('ajout');

  // 0.7.16 (retour utilisateur) : recherche dans le catalogue (titre ou artiste),
  // combinée au filtre de mood — indispensable quand la bibliothèque grandit.
  // 0.7.25 : + tri (A→Z, Z→A, favoris d'abord).
  const filtered = (() => {
    const base = S.tracks.filter((t) => {
      if (moodFilter && t.mood !== moodFilter) return false;
      if (q) {
        const s = q.toLowerCase();
        if (!(((t.title || '') + ' ' + (t.artist || '')).toLowerCase().includes(s))) return false;
      }
      return true;
    });
    if (tri === 'az') return [...base].sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'fr'));
    if (tri === 'za') return [...base].sort((a, b) => String(b.title || '').localeCompare(String(a.title || ''), 'fr'));
    if (tri === 'fav') return [...base].sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
    return base;
  })();

  // 0.7.25 : réordonner l'ordre STOCKÉ de la bibliothèque (monter/descendre d'un cran).
  const moveTrack = (t, dir) => {
    const idx = S.tracks.findIndex((x) => x.id === t.id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= S.tracks.length) return;
    const arr = [...S.tracks];
    const [m] = arr.splice(idx, 1);
    arr.splice(to, 0, m);
    set({ tracks: arr });
  };

  async function importFiles() {
    if (!DocumentPicker || !DocumentPicker.getDocumentAsync) {
      Alert.alert('Module absent', "expo-document-picker n'est pas disponible dans ce build.");
      return;
    }
    try {
      setBusy(true);
      const res = await DocumentPicker.getDocumentAsync({ type: ['audio/*'], multiple: true, copyToCacheDirectory: true });
      if (res.canceled) { setBusy(false); return; }
      const added = [];
      for (let i = 0; i < res.assets.length; i++) {
        const a = res.assets[i];
        let title = (a.name || 'Fichier').replace(/\.[^.]+$/, '');
        let artist = 'Importé';
        let tagged = false;
        if (FileSystem && readAudioTags && /\.mp3$/i.test(a.name || '')) {
          try {
            const info = await FileSystem.getInfoAsync(a.uri);
            if (info.exists && info.size > 128) {
              const head = await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64, position: 0, length: Math.min(65536, info.size) });
              const tail = await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64, position: info.size - 128, length: 128 });
              const tags = readAudioTags(head, tail);
              if (tags.title) { title = tags.title; tagged = true; }
              if (tags.artist) artist = tags.artist;
            }
          } catch (e) {}
        }
        if (!tagged) title = cleanTrackTitle(title) || title;
        // Copie DURABLE : le cache d Android peut être vidé à tout moment (mise à jour, nettoyage).
        let durableUri = a.uri;
        if (FileSystem && FileSystem.documentDirectory) {
          try {
            const dir = FileSystem.documentDirectory + 'music/';
            await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
            const safe = String(a.name || 'audio').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
            const dest = dir + Date.now() + '_' + i + '_' + safe;
            await FileSystem.copyAsync({ from: a.uri, to: dest });
            durableUri = dest;
          } catch (e) {}
        }
        added.push({ id: 'f' + Date.now() + '_' + i, title, artist, mood: newMood, fav: false, src: 'file', url: durableUri });
      }
      set({ tracks: [...S.tracks, ...added] });
      const nTags = added.filter((x) => x.artist !== 'Importé').length;
      Alert.alert(
        'Import réussi',
        added.length + ' fichier(s) ajouté(s) au mood ' + newMood + '.'
        + (nTags ? ' Titre/artiste lus depuis ' + nTags + ' fichier(s) (tags ID3).' : ' Astuce : les MP3 avec tags ID3 affichent leur vrai titre automatiquement.')
      );
    } catch (e) {
      Alert.alert('Import impossible', String(e.message || e));
    }
    setBusy(false);
  }

  return (
    <View>
      <PageHead ui={ui} icon="🎵" title="Musique" sub="Ta bibliothèque locale — moods, files et lecture" />

      {/* 0.7.18 : recherche remontée sous le titre (retour utilisateur : trop enterrée en bas) */}
      <View style={[st.input, { flexDirection: 'row', alignItems: 'center', borderColor: ui.g.chip, marginBottom: 10, backgroundColor: ui.g.c2 }]}>
        <Text style={{ fontSize: 14, color: ui.g.sub, marginRight: 8 }}>🔍</Text>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Rechercher un titre ou un artiste…"
          placeholderTextColor={ui.g.sub}
          style={{ flex: 1, fontSize: 14, color: ui.g.txt, paddingVertical: 6 }}
        />
        {q ? (
          <TouchableOpacity onPress={() => setQ('')} accessibilityLabel="Effacer la recherche">
            <Text style={{ color: ui.g.sub, fontSize: 15, paddingHorizontal: 6 }}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {/* 0.7.26 : tri du catalogue — vue seulement, l'ordre stocké ne bouge pas. Les chips
          sont SOUS la barre de recherche (0.7.25 les avait mises dedans : le champ était
          écrasé, on ne pouvait plus taper — retour utilisateur « la recherche ne peut
          plus se faire par écriture »). */}
      <View style={[st.chipWrap, { marginBottom: 10 }]}>
        {[['ajout', "▸ Ordre d’ajout"], ['az', 'A → Z'], ['za', 'Z → A'], ['fav', "♥ Favoris d’abord"]].map(([k, label]) => (
          <Chip key={k} ui={ui} active={tri === k} onPress={() => setTri(k)}>{label}</Chip>
        ))}
      </View>
      <TouchableOpacity activeOpacity={0.9} onPress={onOpenAudio}>
        <Card ui={ui} style={{ marginBottom: 12 }}>
          <View style={st.rowBetween}>
            <View>
              <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt }}>Son & égaliseur</Text>
              <Text style={{ fontSize: 11, color: ui.g.sub }}>Volume, presets (Flat, Concert, Gaming, Voix…) et réglage fin</Text>
            </View>
            <Text style={{ color: ui.a.text, fontSize: 18 }}>›</Text>
          </View>
        </Card>
      </TouchableOpacity>

      {S.tracks.filter((t) => t.url).length === 0 && (
        <Card ui={ui} style={{ marginBottom: 12 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 6 }}>Ta bibliothèque est vide — c'est normal 🙂</Text>
          <Text style={{ fontSize: 13, color: ui.g.sub, lineHeight: 19 }}>1. Appuie sur « Importer de la musique locale » ci-dessous.</Text>
          <Text style={{ fontSize: 13, color: ui.g.sub, lineHeight: 19 }}>2. Choisis tes MP3 ou FLAC sur le téléphone.</Text>
          <Text style={{ fontSize: 13, color: ui.g.sub, lineHeight: 19 }}>3. Ils arrivent ici, classés par humeur, prêts à être lus.</Text>
        </Card>
      )}

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <View style={st.rowBetween}>
          <View>
            <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt }}>Ma bibliothèque</Text>
            <Text style={{ fontSize: 11, color: ui.g.sub }}>{S.tracks.length} morceaux · stockage local</Text>
          </View>
          <TouchableOpacity onPress={() => setShowAdd(!showAdd)} style={[st.plusBtn, { backgroundColor: ui.a.mid }]}>
            <Text style={{ fontSize: 20, color: ui.a.onAccent }}>+</Text>
          </TouchableOpacity>
        </View>
        <View style={[st.chipWrap, { marginVertical: 10 }]}>
          <Chip ui={ui} active={!moodFilter} onPress={() => setMoodFilter(null)}>Tous</Chip>
          {Object.entries(MOODS).map(([m, e]) => (
            <Chip key={m} ui={ui} active={moodFilter === m} onPress={() => setMoodFilter(moodFilter === m ? null : m)}>{e} {m}</Chip>
          ))}
        </View>
        <Chip ui={ui} active={player.sleepMin > 0}
          onPress={() => {
            const next = !player.sleepMin ? 15 : player.sleepMin === 15 ? 30 : player.sleepMin === 30 ? 60 : 0;
            setPlayer((p) => ({ ...p, sleepMin: next }));
          }}>
          ⏱ Minuteur sommeil {player.sleepMin ? player.sleepMin + ' min' : 'off'}
        </Chip>
      </Card>

      {showAdd && (
        <Card ui={ui} style={{ marginBottom: 12, borderColor: ui.a.mid }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 8 }}>Ajouter un morceau</Text>
          <TextInput value={newTitle} onChangeText={setNewTitle} placeholder="Titre" placeholderTextColor={ui.g.icon}
            style={[st.input, { backgroundColor: ui.g.soft, borderColor: ui.g.chip, color: ui.g.txt }]} />
          <TextInput value={newArtist} onChangeText={setNewArtist} placeholder="Artiste" placeholderTextColor={ui.g.icon}
            style={[st.input, { backgroundColor: ui.g.soft, borderColor: ui.g.chip, color: ui.g.txt }]} />
          <View style={[st.chipWrap, { marginBottom: 10 }]}>
            {Object.entries(MOODS).map(([m, e]) => (
              <Chip key={m} ui={ui} active={newMood === m} onPress={() => setNewMood(m)}>{e} {m}</Chip>
            ))}
          </View>
          <AccentButton ui={ui} onPress={() => {
            if (!newTitle.trim()) return;
            set({ tracks: [...S.tracks, { id: 'm' + Date.now(), title: newTitle.trim(), artist: newArtist.trim() || 'Inconnu', mood: newMood, fav: false, src: 'local' }] });
            setNewTitle(''); setNewArtist(''); setShowAdd(false);
          }}>
            Enregistrer dans « {MOODS[newMood]} {newMood} »
          </AccentButton>
        </Card>
      )}

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <TouchableOpacity
          onPress={() => setImportOpen(!importOpen)}
          accessibilityLabel="Importer de la musique locale"
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: ui.a.mid, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: ui.a.onAccent }}>＋ Importer de la musique locale</Text>
          <Text style={{ fontSize: 12, color: ui.a.onAccent }}>MP3 · FLAC {importOpen ? '▲' : '▼'}</Text>
        </TouchableOpacity>
        {importOpen && (
          <View style={{ marginTop: 10 }}>
            <Text style={{ fontSize: 11, color: ui.g.sub, marginBottom: 6 }}>Mood cible des fichiers importés :</Text>
            <View style={[st.chipWrap, { marginBottom: 10 }]}>
              {Object.entries(MOODS).map(([m, e]) => (
                <Chip key={m} ui={ui} active={newMood === m} onPress={() => setNewMood(m)}>{e} {m}</Chip>
              ))}
            </View>
            <AccentButton ui={ui} onPress={importFiles} style={{ paddingVertical: 10 }}>
              {busy ? 'Import…' : 'Choisir des fichiers sur le téléphone'}
            </AccentButton>
          </View>
        )}
      </Card>

      {filtered.map((t) => {
        const isPlaying = player.track && player.track.id === t.id && player.playing;
        return (
          <Card key={t.id} ui={ui} style={{ marginBottom: 8, borderColor: isPlaying ? ui.a.mid : ui.g.line }}>
            <View style={st.rowStart}>
              <TouchableOpacity onPress={() => (isPlaying ? togglePlay() : play(t))}
                style={[st.playBtn, { backgroundColor: isPlaying ? ui.a.mid : ui.g.soft, borderColor: ui.g.chip, overflow: 'hidden' }]}>
                {isPlaying && LGView ? (
                  <LGView pointerEvents="none" style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} colors={[ui.a.text, ui.a.mid]} />
                ) : null}
                <Text style={{ fontSize: 14, color: isPlaying ? ui.a.onAccent : ui.g.sub }}>{isPlaying ? '❚❚' : '▶'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ flex: 1, marginLeft: 10 }} onPress={() => {
                if (player.track && player.track.id === t.id) { if (openPlayer) openPlayer(); }
                else play(t);
              }}>
                <Text style={{ fontSize: 14, fontWeight: '500', color: ui.g.txt }} numberOfLines={1}>{t.title}</Text>
                <Text style={{ fontSize: 11, color: ui.g.sub }} numberOfLines={1}>
                  {t.artist} · {MOODS[t.mood]} {t.mood}{t.url ? ' · 📁' : ''}{player.track && player.track.id === t.id ? ' · en cours' : ''}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => set({ tracks: S.tracks.map((x) => (x.id === t.id ? { ...x, fav: !x.fav } : x)) })}>
                <Text style={{ fontSize: 16, color: t.fav ? ui.a.text : ui.g.chip }}>♥</Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ marginLeft: 10 }} accessibilityLabel="Actions du morceau"
                onPress={() => setMenuTrack(t)}>
                <Text style={{ fontSize: 17, color: ui.g.chip }}>⋯</Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ marginLeft: 12 }} onPress={() => Alert.alert('Supprimer', 'Supprimer « ' + t.title + " » de la bibliothèque ?", [{ text: 'Annuler', style: 'cancel' }, { text: 'Supprimer', style: 'destructive', onPress: () => set({ tracks: S.tracks.filter((x) => x.id !== t.id) }) }])}>
                <Text style={{ fontSize: 14, color: ui.g.chip }}>🗑</Text>
              </TouchableOpacity>
            </View>
          </Card>
        );
      })}
      {filtered.length === 0 && (
        <Card ui={ui} style={{ alignItems: 'center' }}>
          <Text style={{ fontSize: 13, color: ui.g.sub }}>
            {(q || moodFilter) ? 'Aucun morceau ne correspond à ta recherche. Essaie un autre mot ou enlève le filtre.' : 'Aucun morceau pour ce mood. Ajoutez-en un ! 🎧'}
          </Text>
        </Card>
      )}

      {/* 0.7.18 : feuille d’actions du morceau (remplace l’Alert à 4 boutons) */}
      <Modal visible={!!menuTrack} transparent animationType="slide" onRequestClose={() => setMenuTrack(null)}>
        <TouchableOpacity style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }} activeOpacity={1} onPress={() => setMenuTrack(null)}>
          <View style={{ marginTop: 'auto', backgroundColor: ui.g.c1, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 28 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: ui.g.txt, marginBottom: 2 }} numberOfLines={1}>{menuTrack ? menuTrack.title : ''}</Text>
            <Text style={{ fontSize: 11, color: ui.g.sub, marginBottom: 12 }}>{menuTrack ? (menuTrack.artist || 'Artiste inconnu') : ''}</Text>
            {[
              { icon: '▶️', label: 'Lire maintenant', fn: () => play(menuTrack) },
              { icon: '⏭', label: 'Lire ensuite', fn: () => queueAdd && queueAdd(menuTrack, 'next') },
              { icon: '🔚', label: 'Lire à la fin', fn: () => queueAdd && queueAdd(menuTrack, 'end') },
              { icon: '⬆️', label: "Monter dans l’ordre de la bibliothèque", fn: () => moveTrack(menuTrack, -1) },
              { icon: '⬇️', label: "Descendre dans l’ordre de la bibliothèque", fn: () => moveTrack(menuTrack, 1) },
              { icon: '♥️', label: (menuTrack && menuTrack.fav) ? 'Retirer des favoris' : 'Ajouter aux favoris', fn: () => set({ tracks: S.tracks.map((x) => (x.id === menuTrack.id ? { ...x, fav: !x.fav } : x)) }) },
              { icon: '🗑️', label: 'Supprimer de la bibliothèque', danger: true, fn: () => set({ tracks: S.tracks.filter((x) => x.id !== menuTrack.id) }) },
            ].map((a) => (
              <TouchableOpacity key={a.label}
                onPress={() => { setMenuTrack(null); try { a.fn(); } catch (e) { Alert.alert('Action impossible', String((e && e.message) || e)); } }}
                style={{ paddingVertical: 13, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ui.g.line }}>
                <Text style={{ fontSize: 14, color: a.danger ? '#e06666' : ui.g.txt }}>{a.icon}  {a.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => setMenuTrack(null)} style={{ marginTop: 6, borderRadius: 16, paddingVertical: 12, alignItems: 'center', backgroundColor: ui.g.soft }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt }}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

function fmtTime(s) {
  if (!s || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m + ':' + (sec < 10 ? '0' : '') + sec;
}

function PlayerScreen({ ui, player, onClose, togglePlay, nextTrack, prevTrack, seekBy, seekTo, queue, onJump, coverUrl, onCoverPress, coverBusy }) {
  const [showQueue, setShowQueue] = useState(false);
  const dur = player.duration || 0;
  const pos = player.position || 0;
  const trackW = useRef(0);
  const [dragX, setDragX] = useState(null);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => dur > 0,
    onMoveShouldSetPanResponder: () => dur > 0,
    onPanResponderGrant: (e) => { if (dur > 0) setDragX(Math.min(Math.max(0, e.nativeEvent.locationX), trackW.current || 9999)); },
    onPanResponderMove: (e) => { if (dur > 0) setDragX(Math.min(Math.max(0, e.nativeEvent.locationX), trackW.current || 9999)); },
    onPanResponderRelease: (e) => {
      if (dur > 0 && trackW.current > 0) {
        const x = Math.min(Math.max(0, e.nativeEvent.locationX), trackW.current);
        seekTo(Math.round((x / trackW.current) * dur));
      }
      setDragX(null);
    },
  })).current;
  const ratio = dragX != null && trackW.current > 0 ? Math.min(1, dragX / trackW.current) : (dur > 0 ? Math.min(1, pos / dur) : 0);
  const shown = dragX != null && trackW.current > 0 ? Math.round(ratio * dur) : pos;
  const t = player.track || {};
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: ui.g.bg }}>
      <View style={{ flex: 1, paddingHorizontal: 24, justifyContent: 'space-between', paddingBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', paddingTop: 10 }}>
          <TouchableOpacity onPress={onClose} accessibilityLabel="Fermer le lecteur" style={{ paddingHorizontal: 20, paddingVertical: 6 }}>
            <Text style={{ fontSize: 22, color: ui.g.sub }}>▾</Text>
          </TouchableOpacity>
        </View>
        <View style={{ alignItems: 'center' }}>
          {(() => {
            const cvr = t.coverUri || t.coverUrl || coverUrl;
            if (cvr) return <Image source={{ uri: cvr }} style={{ width: 220, height: 220, borderRadius: 28, backgroundColor: ui.a.mid }} resizeMethod="resize" />;
            return (
              <View style={{ width: 220, height: 220, borderRadius: 28, backgroundColor: ui.a.mid, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 20, elevation: 8 }}>
                <Text style={{ fontSize: 84, fontWeight: '700', color: ui.a.onAccent }}>{((t.title || '♪').trim().charAt(0) || '♪').toUpperCase()}</Text>
                {/* 0.7.18 : plus de silence — on dit CE QUI SE PASSE sur la pochette */}
                <Text style={{ fontSize: 11, color: ui.a.onAccent, opacity: 0.85, textAlign: 'center', paddingHorizontal: 18, marginTop: 6 }} numberOfLines={2}>
                  {coverBusy ? 'Recherche Internet en cours…' : 'Pas de pochette trouvée — touche 🖼 Pochette ci-dessous pour chercher ou choisir une image'}
                </Text>
              </View>
            );
          })()}
          <Text style={{ fontSize: 22, fontWeight: '700', color: ui.g.txt, marginTop: 22, textAlign: 'center' }} numberOfLines={2}>{t.title || '—'}</Text>
          <Text style={{ fontSize: 14, color: ui.g.sub, marginTop: 6 }}>{t.artist || ''}</Text>
          <TouchableOpacity onPress={() => setShowQueue(!showQueue)} style={[st.pillBtn, { borderColor: ui.g.chip, marginTop: 12 }]}>
            <Text style={{ fontSize: 12, color: ui.g.txt }}>{showQueue ? 'Masquer la file' : '☰ File d’attente'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onCoverPress} disabled={coverBusy} style={[st.pillBtn, { borderColor: ui.g.chip, marginTop: 8 }]}>
            <Text style={{ fontSize: 12, color: ui.g.txt }}>{coverBusy ? 'Recherche…' : '🖼 Pochette'}</Text>
          </TouchableOpacity>
        </View>
        <View style={{ width: '100%' }}>
          {showQueue && queue && queue.length > 0 && (
            <ScrollView style={{ maxHeight: 180, marginBottom: 10, borderRadius: 12, backgroundColor: ui.g.c2 }} contentContainerStyle={{ paddingVertical: 4 }}>
              {queue.map((q) => (
                <TouchableOpacity key={String(q.id)} onPress={() => { if (onJump) onJump(q); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }}>
                  <Text numberOfLines={1} style={{ fontSize: 13, color: player.track && String(player.track.id) === String(q.id) ? ui.a.text : ui.g.txt }}>
                    {player.track && String(player.track.id) === String(q.id) ? '▸ ' : ''}{q.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
          <View
            onLayout={(e) => { trackW.current = e.nativeEvent.layout.width; }}
            style={{ height: 34, justifyContent: 'center' }}
            {...pan.panHandlers}
          >
            <View style={{ height: 8, borderRadius: 4, backgroundColor: ui.g.chip, overflow: 'hidden' }}>
              <View style={{ height: 8, borderRadius: 4, width: Math.round(ratio * 100) + '%', backgroundColor: ui.a.mid }} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
            <Text style={{ fontSize: 12, color: ui.g.sub }}>{fmtTime(shown)}</Text>
            <Text style={{ fontSize: 12, color: ui.g.sub }}>{dur > 0 ? fmtTime(dur) : '--:--'}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 14 }}>
            <TouchableOpacity onPress={prevTrack} accessibilityLabel="Précédent" style={{ padding: 16 }}>
              <Text style={{ fontSize: 24, color: ui.g.txt }}>⏮</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => seekBy(-5)} accessibilityLabel="Reculer de 5 secondes" style={{ padding: 16 }}>
              <Text style={{ fontSize: 20, color: ui.g.txt }}>5◀</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={togglePlay} accessibilityLabel={player.playing ? 'Pause' : 'Lecture'}
              style={{ width: 78, height: 78, borderRadius: 39, backgroundColor: ui.a.mid, alignItems: 'center', justifyContent: 'center', marginHorizontal: 10 }}>
              <Text style={{ fontSize: 30, color: ui.a.onAccent }}>{player.playing ? '❚❚' : '▶'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => seekBy(5)} accessibilityLabel="Avancer de 5 secondes" style={{ padding: 16 }}>
              <Text style={{ fontSize: 20, color: ui.g.txt }}>▶5</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={nextTrack} accessibilityLabel="Suivant" style={{ padding: 16 }}>
              <Text style={{ fontSize: 24, color: ui.g.txt }}>⏭</Text>
            </TouchableOpacity>
          </View>
          <Text style={{ fontSize: 11, color: ui.g.sub, textAlign: 'center', marginTop: 10 }}>
            {dur > 0 ? 'Glisse la barre pour te déplacer dans le morceau' : 'Glisse dès que le son démarre'}
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

function TouchesScreen({ ui, S, set, requirePin, onBack, openTab }) {
  const [draft, setDraft] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editIdx, setEditIdx] = useState(null);

  function openEditor(b) {
    requirePin(() => {
      setDraft({ ...b, steps: b.steps.map((s) => ({ ...s })) });
      setAddOpen(false);
      setEditIdx(null);
    });
  }
  function closeEditor() {
    setDraft(null);
  }
  function save() {
    set({ bindings: S.bindings.map((x) => (x.id === draft.id ? draft : x)) });
    closeEditor();
  }
  if (!draft) {
    return (
      <View>
        <PageHead ui={ui} icon="⌨️" title="Touches" sub="Gestes et raccourcis configurables" onBack={onBack} />
        <Card ui={ui} style={{ marginBottom: 12 }}>
          <Text style={{ fontSize: 12, color: ui.g.sub }}>
            <Text style={{ color: ui.g.txt, fontWeight: '600' }}>Studio de programmation.</Text> Composez le geste, puis une séquence d'actions (macro) avec délais et répétitions.
          </Text>
        </Card>

        {/* 0.7.17 : lien vers l'ecran CENTRALISE du casque */}
        <Card ui={ui} style={{ marginBottom: 12 }}>
          {[
            { icon: '📱', title: 'Casque, sorties et diagnostic', desc: 'Appareils, Bluetooth, diagnostic BLE', tab: 'appareil' },
            { icon: '🔊', title: 'Son', desc: 'Volume, plafond, égaliseur et presets', tab: 'audio' },
          ].map((sec) => (
            <TouchableOpacity key={sec.tab} onPress={() => openTab && openTab(sec.tab)}
              style={[st.rowBetween, { paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ui.g.line, marginTop: sec.tab === 'audio' ? 6 : 0 }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '500', color: ui.g.txt }}>{sec.icon} {sec.title}</Text>
                <Text style={{ fontSize: 11, color: ui.g.sub }}>{sec.desc}</Text>
              </View>
              <Text style={{ color: ui.a.text, fontSize: 18 }}>{'›'}</Text>
            </TouchableOpacity>
          ))}
        </Card>
        {S.bindings.map((b) => (
          <Card key={b.id} ui={ui} style={{ marginBottom: 8 }}>
            <View style={st.rowStart}>
              <View style={[st.iconBox, { backgroundColor: ui.g.soft, borderColor: ui.g.line }]}>
                <Text style={{ fontSize: 15 }}>🎛</Text>
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: ui.g.txt }}>{gestureName(b)} · {b.side}</Text>
                <Text style={{ fontSize: 11, color: ui.g.sub }} numberOfLines={2}>
                  {b.steps.map(stepLabel).join(' → ')}{b.repeat > 1 ? ' (×' + b.repeat + ')' : ''}
                </Text>
              </View>
              <TouchableOpacity onPress={() => openEditor(b)} style={[st.pillBtn, { backgroundColor: ui.g.soft, borderColor: ui.g.chip }]}>
                <Text style={{ fontSize: 12, color: ui.g.txt }}>Programmer</Text>
              </TouchableOpacity>
            </View>
          </Card>
        ))}
      </View>
    );
  }

  const patch = (p) => setDraft({ ...draft, ...p });
  const setStep = (i, sObj) => {
    const arr = [...draft.steps];
    arr[i] = sObj;
    patch({ steps: arr });
  };
  const delStep = (i) => patch({ steps: draft.steps.filter((_, j) => j !== i) });
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= draft.steps.length) return;
    const arr = [...draft.steps];
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
    patch({ steps: arr });
  };
  const pick = (item) => {
    if (editIdx != null) {
      setStep(editIdx, item);
      setEditIdx(null);
      setAddOpen(false);
    } else {
      patch({ steps: [...draft.steps, item] });
      setAddOpen(false);
    }
  };

  return (
    <Modal visible={true} animationType="slide" onRequestClose={closeEditor}>
      <SafeAreaView style={{ flex: 1, backgroundColor: ui.g.bg }}>
        <StatusBar barStyle={ui.dark ? 'light-content' : 'dark-content'} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: ui.g.txt, marginBottom: 12 }}>Programmer la touche</Text>

          <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 8 }}>1 · Geste</Text>
          <View style={[st.chipWrap, { marginBottom: 8 }]}>
            {['Gauche', 'Droit'].map((sd) => (
              <Chip key={sd} ui={ui} active={draft.side === sd} onPress={() => patch({ side: sd })}>{sd}</Chip>
            ))}
          </View>
          <View style={[st.chipWrap, { marginBottom: 10 }]}>
            {['Tap', 'Double-tap', 'Triple-tap', 'Appui long'].map((g) => (
              <Chip key={g} ui={ui} active={draft.gesture === g} onPress={() => patch({ gesture: g })}>{g}</Chip>
            ))}
          </View>
          {draft.gesture === 'Appui long' && (
            <View style={{ marginBottom: 10 }}>
              <View style={st.rowBetween}>
                <Text style={{ fontSize: 11, color: ui.g.sub }}>Durée</Text>
                <Text style={{ fontSize: 11, color: ui.a.text }}>{draft.holdMs / 1000} s</Text>
              </View>
              <Bar ui={ui} min={500} max={2000} step={100} value={draft.holdMs} onChange={(v) => patch({ holdMs: v })} />
            </View>
          )}
          <View style={{ marginBottom: 14 }}>
            <View style={st.rowBetween}>
              <Text style={{ fontSize: 11, color: ui.g.sub }}>Répétitions</Text>
              <Text style={{ fontSize: 11, color: ui.a.text }}>×{draft.repeat}</Text>
            </View>
            <Bar ui={ui} min={1} max={5} step={1} value={draft.repeat} onChange={(v) => patch({ repeat: v })} />
          </View>

          <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 8 }}>2 · Séquence</Text>
          {draft.steps.map((s, i) => (
            <View key={i} style={[st.stepRow, { backgroundColor: ui.g.soft, borderColor: ui.g.chip, borderStyle: s.type === 'delay' ? 'dashed' : 'solid' }]}>
              <View style={[st.stepIdx, { backgroundColor: ui.a.glow }]}>
                <Text style={{ fontSize: 10, color: ui.a.text }}>{i + 1}</Text>
              </View>
              {s.type === 'action' ? (
                <TouchableOpacity style={{ flex: 1 }} onPress={() => { setEditIdx(i); setAddOpen(true); }}>
                  <Text style={{ fontSize: 12, color: ui.g.txt }}>{s.name}</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={{ flex: 1 }} onPress={() => {
                  const idx = DELAYS.indexOf(s.s);
                  setStep(i, { type: 'delay', s: DELAYS[(idx + 1) % DELAYS.length] });
                }}>
                  <Text style={{ fontSize: 12, color: ui.g.sub }}>Attendre {s.s} s</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => move(i, -1)}><Text style={{ color: ui.g.icon, paddingHorizontal: 6 }}>↑</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => move(i, 1)}><Text style={{ color: ui.g.icon, paddingHorizontal: 6 }}>↓</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => delStep(i)}><Text style={{ color: ui.g.icon, paddingHorizontal: 6 }}>🗑</Text></TouchableOpacity>
            </View>
          ))}
          {draft.steps.length === 0 && (
            <Text style={{ fontSize: 12, color: ui.g.sub, textAlign: 'center', paddingVertical: 10 }}>Séquence vide.</Text>
          )}

          {addOpen ? (
            <View style={[st.addBox, { borderColor: ui.g.chip }]}>
              <Text style={{ fontSize: 10, color: ui.g.sub, letterSpacing: 2, marginBottom: 6 }}>
                {editIdx != null ? "REMPLACER L'ÉTAPE PAR :" : 'ACTIONS'}
              </Text>
              <View style={st.grid2}>
                {ACTIONS.map((a) => (
                  <TouchableOpacity key={a}
                    onPress={() => pick({ type: 'action', name: a })}
                    style={[st.gridBtn, { borderColor: ui.g.chip }]}>
                    <Text style={{ fontSize: 11, color: ui.g.sub }}>{a}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={{ fontSize: 10, color: ui.g.sub, letterSpacing: 2, marginTop: 10, marginBottom: 6 }}>DÉLAIS</Text>
              <View style={st.chipWrap}>
                {DELAYS.map((d) => (
                  <Chip key={d} ui={ui} active={false} onPress={() => pick({ type: 'delay', s: d })}>Attendre {d} s</Chip>
                ))}
              </View>
              <TouchableOpacity onPress={() => { setAddOpen(false); setEditIdx(null); }} style={{ marginTop: 10 }}>
                <Text style={{ fontSize: 12, color: ui.g.sub, textAlign: 'center' }}>Annuler</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => { setEditIdx(null); setAddOpen(true); }}
              style={[st.dashedBtn, { borderColor: ui.g.chip, marginVertical: 10 }]}>
              <Text style={{ fontSize: 12, color: ui.g.sub }}>+ Ajouter une étape</Text>
            </TouchableOpacity>
          )}

          <AccentButton ui={ui} onPress={save} style={{ marginTop: 10 }}>Enregistrer</AccentButton>
          <TouchableOpacity onPress={closeEditor} style={{ marginTop: 10 }}>
            <Text style={{ fontSize: 12, color: ui.g.sub, textAlign: 'center' }}>Fermer sans enregistrer</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// État réel des fonctionnalités vs nos 3 objectifs (universalité, protection, musique locale).
// Mis à jour À CHAQUE version — rien de simulé : 'fait' = testé en CI, 'partiel' = marche avec limites, 'a-venir' = bloqué/prévu.
const FEAT_STATUS = [
  ['Démarrage sur Accueil', 'fait', '0.7.20 : l\'app s\'ouvre sur Accueil et rouvre la dernière page visitée'],
  ['Diagnostic BLE (services du casque)', 'partiel', '0.7.24 DIRECT-FIRST : le casque APPAIRÉ streame en Bluetooth Classique et cesse d’émettre en BLE — le scan pouvait ne rien voir alors que tout allait bien. Le diagnostic lit d’abord la liste des appareils appairés, connecte DIRECTEMENT le casque reconnu par son adresse (sans scan), et ne lance le scan 15 s qu’en secours. + correctif 0.7.23 (état « PoweredOn » de ble-plx 3.x comparé SANS sensibilité à la casse : le diagnostic se bloquait TOUJOURS avant de scanner) + leviers 0.7.21-0.7.22 (scan LOW_LATENCY, tentatives bornées, détection Position, rapport partageable sur TOUTES les sorties). Si la connexion réussit, on lit les services = réglages fabricant débloqués'],
  ['Curseurs réglables (EQ, plafond, volume, quotas)', 'fait', '0.7.25 : le curseur maison (échoué 3 fois sur le terrain : « mytho », « tout est fixé », « le curseur ne passe pas ») est REMPLACÉ par le slider NATIF Android (@react-native-community/slider 4.5.5, version Expo SDK 52) — le drag est géré par Android lui-même, pouce visible, mise à jour pendant le glissement. Aucun calcul de position dans notre code'],
  ['Égaliseur sur bandes réelles du téléphone', 'fait', '0.7.24 : l’écran affiche les VRAIES bandes et la VRAIE plage du matériel (souvent 5 bandes, ex. ±15 dB) au lieu de 6 bandes fixes dont une perdue ; presets rééchantillonnés sur les bandes réelles ; gains sauvegardés migrés automatiquement. L’EQ agit sur le son lu par Déclic pendant une lecture'],
  ['Curseur de progression dans la notification', 'fait', '0.7.26 : CAUSE PROUVÉE (doc officielle rntp.dev) — la timeline seekable de la notification n’existe QUE si progressUpdateEventInterval est défini ; il ne l’était pas. Le glisser du curseur dans la notification et l’écran de veille déplace la lecture (1 min 15 → 2 min 10, comme dans l’app)'],
  ['Notification teintée par le thème', 'partiel', '0.7.26 : Android 13+/MIUI décide la couleur de la notification d’après la POCHETTE, pas d’après l’app. Sans pochette, DÉCLIC génère une image unie de la teinte du thème (PNG 8x8 en cache) et la passe en pochette de secours — la notification se teinte. AVEC une pochette, Android choisit lui-même (limite système)'],
  ['Catalogue trié et réordonnable', 'fait', '0.7.25 : tri du catalogue (ordre d’ajout, A→Z, Z→A, favoris d’abord — vue seulement, l’ordre stocké ne bouge pas) + réordonner chaque morceau (↑↓ dans le menu ⋯) + recherche toujours en haut de Musique'],
  ['Appairés affichés en permanence', 'fait', '0.7.25 : la vraie liste des appareils appairés au téléphone (module natif bondedBluetooth) est visible dans Appareil, avec la cible du diagnostic marquée — avant, elle n’apparaissait que pendant le diagnostic'],
  ['Permissions BLE, Xiaomi inclus', 'fait', '0.7.7 : Localisation fine demandée aussi (sinon MIUI bloque le scan)'],
  ['Lecteur local (import, lecture, ±5 s)', 'fait', 'Boutons ±5 s dans le lecteur + barre de progression tactile ; erreurs de lecture affichées'],
  ['Pochettes (galerie + Internet)', 'fait', '0.7.18 : recherche Internet ACTIVÉE par défaut ; 0.7.25 : 3 tentatives ; 0.7.26 STRICT : correspondance exigée sur le titre ET l’artiste — sinon PAS de pochette (plus jamais un autre artiste, retour « Florent Pagny au lieu de Jungkook »)'],
  ['Fichiers importés stockés en dur (survivent aux mises à jour)', 'partiel', '0.7.7 : les NOUVEAUX imports sont copiés en zone durable ; les anciens (cache) doivent être réimportés une fois'],
  ['Protection auditive (plafond volume, quota 60/60)', 'fait', '0.7.18 CORRECTIF GRAVE : le curseur des Réglages écrivait dans une clé jamais lue (contrôle mort) — réparé, le plafond est réellement réglable'],
  ['Sauvegarde / restauration JSON', 'partiel', 'Export + import OK ; les fichiers audio ne sont pas copiés (chemins seulement)'],
  ['Volume centralisé (un seul réglage)', 'fait', '0.7.26 : PLUS de curseur de volume séparé — le volume de lecture = volume système Android (boutons physiques du téléphone), DÉCLIC n’impose que le PLAFOND en multiplicateur fixe. Plus de double réglage en désordre ; piloter le volume PHYSIQUE du casque exige toujours le protocole constructeur'],
  ['EQ, ANC, mode jeu via l app', 'a-venir', 'Bloqué sur le rapport Diagnostic BLE de TON casque — envoie-le pour débloquer. Le mode jeu natif (2 s sur le bouton) marche déjà sans app'],
  ['Gestes personnalisés / remappage', 'a-venir', 'Même blocage : il faut connaître les commandes acceptées par le casque'],
  ['Automatisations (règles d écoute)', 'a-venir', 'Après le protocole — une règle sans moteur est un faux bouton'],
  ['Streaming (Spotify, Deezer)', 'a-venir', 'Plus tard'],
  ['Liens centralisés (modèle pages web)', 'fait', '0.7.17 : ANC/Gestes pointent vers les écrans centralisés ; cartes de liens dans Son et Touches'],
  ['Menu morceau (lire maintenant / ensuite / fin)', 'fait', '0.7.18 : feuille intégrée — l’Alert Android était limitée à 3 boutons sur 4 (suspect du plantage rapporté)'],
  ['Batterie du casque (comme paramètres Bluetooth)', 'fait', '0.7.18 : lit le niveau mis en cache par Android (la MÊME source que les paramètres Bluetooth) — bouton ↻ Revérifier'],
];
const FEAT_LABEL = { fait: ['Fait', '#3aa981'], partiel: ['Partiel', '#d08c3a'], 'a-venir': ['À venir', '#8a8f98'] };

function ReglagesScreen({ ui, S, set, requirePin, onReset, openTab }) {
  const L = S.limits;
  const setL = (p) => set({ limits: { ...L, ...p } });
  const usedMin = (L.log || {})[todayStr()] || 0;
  const pct = Math.min(100, Math.round((usedMin / L.dailyLimit) * 100));
  const weekly = weekMinutes(L);
  const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  async function doExport() {
    try {
      if (!FileSystem || !Sharing) { Alert.alert('Indisponible', 'Le partage de fichiers n\'est pas disponible dans ce build.'); return; }
      const data = JSON.stringify({
        app: 'declic', version: 1, exportDate: new Date().toISOString(),
        limits: S.limits, bindings: S.bindings, tracks: S.tracks,
        settings: { maxVolume: S.maxVolume, accentName: S.accentName, customHue: S.customHue, grayName: S.grayName, themeAuto: S.themeAuto, preset: S.preset, eq: S.eq, eqOn: S.eqOn },
      }, null, 2);
      const file = FileSystem.cacheDirectory + 'declic-donnees.json';
      await FileSystem.writeAsStringAsync(file, data);
      const ok = await Sharing.isAvailableAsync();
      if (!ok) { Alert.alert('Fichier prêt', file); return; }
      await Sharing.shareAsync(file, { mimeType: 'application/json', dialogTitle: 'Exporter mes données Déclic' });
    } catch (e) { Alert.alert('Erreur export', String(e.message || e)); }
  }
  async function doImport() {
    try {
      if (!DocumentPicker || !FileSystem) { Alert.alert('Indisponible', 'Sélecteur de fichiers absent dans ce build.'); return; }
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      const a = res && res.assets && res.assets[0];
      if (!a) return;
      const txt = await FileSystem.readAsStringAsync(a.uri);
      const j = JSON.parse(txt);
      if (!j || typeof j !== 'object' || (!j.limits && !Array.isArray(j.tracks))) {
        Alert.alert('Fichier invalide', "Ce fichier n'est pas une sauvegarde Déclic."); return;
      }
      set({
        limits: { ...S.limits, ...(j.limits || {}) },
        bindings: Array.isArray(j.bindings) ? j.bindings : S.bindings,
        tracks: Array.isArray(j.tracks) ? j.tracks.filter((t) => t && t.id != null) : S.tracks,
        ...(j.settings || {}),
      });
      Alert.alert('Import réussi', 'Tes réglages et ta bibliothèque ont été restaurés.');
    } catch (e) { Alert.alert('Erreur import', String(e.message || e)); }
  }
  async function pickBg() {
    try {
      if (!DocumentPicker || !FileSystem) { Alert.alert('Indisponible', 'Sélecteur de fichiers absent.'); return; }
      const res = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
      const a = res && res.assets && res.assets[0];
      if (!a) return;
      const dest = FileSystem.cacheDirectory + 'declic-fond.img';
      await FileSystem.copyAsync({ from: a.uri, to: dest });
      set({ bgUri: dest, bgOn: true });
    } catch (e) { Alert.alert('Erreur', String(e.message || e)); }
  }
  return (
    <View>
      <PageHead ui={ui} icon="⚙️" title="Réglages" sub="Protection auditive, thème et données" />
      <Section ui={ui} icon="🎨" title="Apparence" sub="Couleur d'accent et nuances de gris">
        <Text style={{ fontSize: 11, color: ui.g.sub, marginBottom: 6 }}>Couleur d'accent</Text>
        <View style={[st.grid7, { marginBottom: 10 }]}>
          {Object.entries(ACCENTS).map(([name, hue]) => {
            const c = buildAccent(hue);
            return (
              <TouchableOpacity key={name} onPress={() => set({ accentName: name, customHue: hue })}
                style={[st.swatch, { backgroundColor: c.mid }, S.accentName === name && { borderColor: ui.g.txt, borderWidth: 2 }]}>
                {S.accentName === name ? <Text style={{ fontSize: 10, color: c.onAccent }}>✓</Text> : null}
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={st.rowBetween}>
          <Text style={{ fontSize: 11, color: ui.g.sub }}>Couleur libre</Text>
          <Text style={{ fontSize: 11, color: ui.a.text }}>{S.accentName === 'Custom' ? 'Custom' : 'Teinte ' + S.customHue + '°'}</Text>
        </View>
        <Bar ui={ui} min={0} max={360} step={1} value={S.customHue}
          onChange={(v) => set({ customHue: v, accentName: 'Custom' })} />
        <View style={{ marginTop: 10 }}>
          <Text style={{ fontSize: 11, color: ui.g.sub, marginBottom: 6 }}>Dégradé d'ambiance</Text>
          <View style={st.chipWrap}>
            {[0, 1, 2, 3].map((g) => (
              <Chip key={g} ui={ui} active={S.bgGrad === g} onPress={() => set({ bgGrad: g })}>
                {g === 0 ? 'Aucun' : g === 1 ? 'Haut' : g === 2 ? 'Bas' : 'Plein'}
              </Chip>
            ))}
          </View>
        </View>
        <View style={{ marginTop: 10 }}>
          <Text style={{ fontSize: 11, color: ui.g.sub, marginBottom: 6 }}>Nuance de gris</Text>
          <View style={[st.chipWrap, { marginBottom: 4 }]}>
            {Object.keys(GRAYS).map((g) => (
              <Chip key={g} ui={ui} active={S.grayName === g} onPress={() => set({ grayName: g })}>{g}</Chip>
            ))}
          </View>
          <ToggleRow ui={ui} label="Suivre le thème du système" desc="Mode clair automatique si ton téléphone est en mode clair"
            value={S.themeAuto} onChange={(v) => set({ themeAuto: v })} />
          <View style={{ marginTop: 10 }}>
            <Text style={{ fontSize: 11, color: ui.g.sub, marginBottom: 6 }}>Photo de fond</Text>
            <View style={[st.rowBetween, { marginBottom: 8 }]}>
              <TouchableOpacity onPress={pickBg} style={[st.pillBtn, { borderColor: ui.g.chip }]}>
                <Text style={{ fontSize: 12, color: ui.g.txt }}>{S.bgUri ? 'Changer la photo' : 'Choisir une photo'}</Text>
              </TouchableOpacity>
              {S.bgUri ? (
                <TouchableOpacity onPress={() => set({ bgOn: !S.bgOn })} style={[st.pillBtn, { borderColor: S.bgOn ? ui.a.mid : ui.g.chip }]}>
                  <Text style={{ fontSize: 12, color: S.bgOn ? ui.a.text : ui.g.sub }}>{S.bgOn ? 'Affichée ✓' : 'Masquée'}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </Section>

      <Section ui={ui} icon="🛡" title="Protection auditive & temps d'écoute" sub="Vos limites, expliquées simplement">
        <Text style={{ fontSize: 11, color: ui.g.sub, marginBottom: 10, lineHeight: 16 }}>
          Ces réglages protègent vos oreilles : plafond de volume, quota d'écoute par jour et créneaux autorisés.
        </Text>
        <View style={st.rowBetween}>
          <Text style={{ fontSize: 13, color: ui.g.txt }}>Écoute aujourd'hui</Text>
          <Text style={{ fontSize: 13, color: ui.a.text }}>{usedMin} / {L.dailyLimit} min</Text>
        </View>
        <View style={[st.progressTrack, { backgroundColor: ui.g.chip }]}>
          <View style={[st.progressFill, { width: pct + '%', backgroundColor: pct > 80 ? '#c55' : ui.a.mid }]} />
        </View>
        <Text style={{ fontSize: 10, color: ui.g.sub, marginTop: 2 }}>
          Dose 7 jours : {weekly} min — {Math.round((weekly / 2400) * 100)} % de la référence 40 h (ITU-T H.870)
        </Text>
        <View style={{ marginTop: 12 }}>
          <View style={st.rowBetween}>
            <Text style={{ fontSize: 11, color: ui.g.sub }}>Quota quotidien</Text>
            <Text style={{ fontSize: 11, color: ui.a.text }}>{L.dailyLimit} min</Text>
          </View>
          <Bar ui={ui} min={30} max={480} step={15} value={L.dailyLimit} onChange={(v) => setL({ dailyLimit: v })} />
        </View>
        <View style={{ marginTop: 12 }}>
          <View style={st.rowBetween}>
            <Text style={{ fontSize: 11, color: ui.g.sub }}>Volume maximal</Text>
            <Text style={{ fontSize: 11, color: ui.a.text }}>{S.maxVolume} %</Text>
          </View>
          <Bar ui={ui} min={40} max={100} value={S.maxVolume}
            onChange={(v) => {
              // 0.7.19 : idem — plus d'Alert pendant le glissement (drag cassé à 85 %).
              set({ maxVolume: v });
              // 0.7.26 : le plafond EST le multiplicateur de volume de Déclic.
              if (TrackPlayer && TrackPlayer.setVolume) TrackPlayer.setVolume(v / 100).catch(() => {});
              // 0.7.18 CORRECTIF GRAVE : avant, cette barre écrivait dans S.limits.maxVolume — une clé
              // que le moteur audio ne lit JAMAIS : le contrôle était mort (retour utilisateur : « mytho »).
            }} />
          <Text style={{ fontSize: 10, color: ui.g.sub, marginTop: 4 }}>
            {S.maxVolume > 85 ? '⚠ Risque auditif au-delà de 85 % (information — rien n’est bloqué)' : 'Seuil recommandé (≤ 85 %) : norme OMS'}
          </Text>
        </View>
        <View style={{ marginTop: 8 }}>
          <ToggleRow ui={ui} label="Créneaux horaires" desc="Bloque la lecture hors des jours choisis"
            value={L.scheduleOn} onChange={(v) => setL({ scheduleOn: v })} />
        </View>
        {L.scheduleOn && (
          <View style={[st.grid7, { marginTop: 6 }]}>
            {DAY_LETTERS.map((d, i) => (
              <TouchableOpacity key={i} onPress={() => {
                const days = [...L.days];
                days[i] = !days[i];
                setL({ days });
              }}
                style={[st.dayBtn, L.days[i] ? { backgroundColor: ui.a.mid } : { borderColor: ui.g.chip, borderWidth: 1 }]}>
                <Text style={{ fontSize: 11, color: L.days[i] ? ui.a.onAccent : ui.g.sub, fontWeight: L.days[i] ? '600' : '400' }}>{d}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={{ marginTop: 8 }}>
          <ToggleRow ui={ui} label="Verrouiller l'égaliseur" desc="Empêche les changements de preset"
            value={L.eqLocked}
            onChange={(v) => (v ? setL({ eqLocked: true }) : requirePin(() => setL({ eqLocked: false })))} />
          <ToggleRow ui={ui} label="Forcer l'ANC activé" desc="Impossible de le désactiver"
            value={L.ancLocked}
            onChange={(v) => (v ? setL({ ancLocked: true }) : requirePin(() => setL({ ancLocked: false })))} />
          <ToggleRow ui={ui} label="Protéger par PIN" desc="Code à 4 chiffres pour les réglages sensibles"
            value={L.pinEnabled}
            onChange={(v) => (v ? requirePin(null, true) : requirePin(() => { if (SecureStore) SecureStore.deleteItemAsync('cc_pin').catch(() => {}); setL({ pinEnabled: false }); }))} />
        </View>
      </Section>

      <Section ui={ui} icon="🔗" title="Comptes & streaming" sub="Sans faux boutons : rien de simulé">
        <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18 }}>
          Le streaming (Spotify, Deezer, YouTube Music) n'est pas disponible pour l'instant — aucun compte à connecter, donc aucun bouton de connexion affiché. Tes fichiers locaux (MP3, FLAC), eux, sont déjà pris en charge et réels.
        </Text>
      </Section>


      <Section ui={ui} icon="🗑" title="Données" sub="Vie privée : tout est stocké sur le téléphone, aucune télémétrie">
        <ToggleRow ui={ui} label="Pochettes automatiques (Internet)" desc="Quand un morceau joue, son nom est envoyé à iTunes pour trouver la pochette. Activé par défaut — si rien n’est trouvé, touche la pochette dans le lecteur pour réessayer ou choisir une image."
          value={S.coverLookup} onChange={(v) => set({ coverLookup: v })} />
        <TouchableOpacity onPress={doExport} style={[st.dashedBtn, { borderColor: ui.g.chip, marginBottom: 8 }]}>
          <Text style={{ fontSize: 13, color: ui.g.txt }}>⬆ Exporter mes données (sauvegarde .json)</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={doImport} style={[st.dashedBtn, { borderColor: ui.g.chip, marginBottom: 8 }]}>
          <Text style={{ fontSize: 13, color: ui.g.txt }}>⬇ Importer une sauvegarde</Text>
        </TouchableOpacity>
        <View style={{ backgroundColor: ui.g.soft, borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: ui.g.line }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: ui.g.txt, marginBottom: 4 }}>Format de sauvegarde</Text>
          <Text style={{ fontSize: 11, color: ui.g.sub, lineHeight: 17 }}>Fichier JSON Déclic : limites d'écoute, touches, réglages son/couleurs et la LISTE de tes morceaux. ⚠️ Les fichiers audio ne sont pas copiés (seulement leurs chemins locaux) : sur un nouveau téléphone, réimporte tes MP3 d'abord, puis la sauvegarde. Ton PIN n'est jamais exporté.</Text>
        </View>
        <TouchableOpacity onPress={() => openTab && openTab('touches')} style={[st.dashedBtn, { borderColor: ui.g.chip, marginBottom: 8 }]}>
          <Text style={{ fontSize: 13, color: ui.g.txt }}>👆 Gestes & touches — configurer</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onReset} style={[st.dashedBtn, { borderColor: '#e06666' }]}>
          <Text style={{ fontSize: 13, color: '#e06666' }}>Réinitialiser l'application</Text>
        </TouchableOpacity>
      </Section>

      <Section ui={ui} icon="🗺" title="À venir" sub="Le plan, en toute transparence — rien de simulé">
        <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18 }}>
          1. Protocole du casque (ANC, modes, gestes) — en cours : le Diagnostic BLE est sa matière première{'\n'}2. Automatisations (règles d'écoute) — après le protocole{'\n'}3. Streaming (Spotify, Deezer) — plus tard{'\n'}4. Tags FLAC Vorbis — plus tard
        </Text>
      </Section>

      <Section ui={ui} icon="📊" title="État des fonctionnalités" sub="Objectif par objectif — mis à jour à chaque version, rien de simulé">
        {FEAT_STATUS.map(([name, stat, note]) => (
          <View key={name} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: ui.g.line }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 13, color: ui.g.txt, flex: 1, marginRight: 8 }}>{name}</Text>
              <Text style={{ fontSize: 11, color: FEAT_LABEL[stat][1], fontWeight: '700' }}>{FEAT_LABEL[stat][0]}</Text>
            </View>
            <Text style={{ fontSize: 11, color: ui.g.sub, marginTop: 2, lineHeight: 15 }}>{note}</Text>
          </View>
        ))}
      </Section>

    </View>
  );
}

function AccueilScreen({ ui, S, connected, deviceName, openTab, play }) {
  const h = new Date().getHours();
  const hello = h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  const moods = Object.keys(MOODS).filter((m) => S.tracks.some((t) => t.mood === m));
  return (
    <View>
      <Text style={{ fontSize: 24, fontWeight: '700', color: ui.g.txt, marginVertical: 14 }}>{hello} 👋</Text>

      {/* 0.7.18 : hero dégradé + actions rapides (retour utilisateur : accueil trop simple) */}
      {LGView ? (
        <View style={{ borderRadius: 22, overflow: 'hidden', marginBottom: 12 }}>
          <LGView start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} colors={[ui.a.deep, ui.a.mid]}>
            <View style={{ padding: 18 }}>
              <Text style={{ fontSize: 11, color: ui.a.onAccent, opacity: 0.85, letterSpacing: 2 }}>DÉCLIC</Text>
              <Text style={{ fontSize: 19, fontWeight: '700', color: ui.a.onAccent, marginTop: 4 }}>
                {connected ? (deviceName || 'Casque') + ' prêt' : 'Ton son, ton casque, tes moods'}
              </Text>
              <Text style={{ fontSize: 12, color: ui.a.onAccent, opacity: 0.9, marginTop: 4 }}>
                {S.tracks.length} morceau{(S.tracks.length > 1) ? 's' : ''} · {moods.length} humeur{(moods.length > 1) ? 's' : ''} · {connected ? 'casque connecté' : 'casque absent'}
              </Text>
            </View>
          </LGView>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', marginBottom: 12 }}>
        {[
          { icon: '▶️', label: 'Continuer', tab: 'musique' },
          { icon: '🎵', label: 'Musique', tab: 'musique' },
          { icon: '🎚', label: 'Son', tab: 'audio' },
          { icon: '📱', label: 'Casque', tab: 'appareil' },
        ].map((qa) => (
          <TouchableOpacity key={qa.label} onPress={() => openTab(qa.tab)}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 10, marginHorizontal: 3, borderRadius: 16, backgroundColor: ui.g.soft, borderWidth: 1, borderColor: ui.g.line }}>
            <Text style={{ fontSize: 17 }}>{qa.icon}</Text>
            <Text style={{ fontSize: 10, color: ui.g.txt, marginTop: 3 }}>{qa.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity activeOpacity={0.9} onPress={() => openTab('appareil')}>
        <Card ui={ui} style={{ marginBottom: 12, borderColor: connected ? ui.a.mid : ui.g.line }}>
          <View style={st.rowStart}>
            <Text style={{ fontSize: 26 }}>🎧</Text>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt }}>{connected ? (deviceName || 'Casque') + ' · connecté' : 'Connecte ton casque'}</Text>
              <Text style={{ fontSize: 11, color: ui.g.sub }}>{connected ? 'Le son passe par ton casque' : 'Connecte-le en Bluetooth — Déclic le détecte tout seul'}</Text>
            </View>
            <Text style={{ color: ui.g.sub, fontSize: 18 }}>›</Text>
          </View>
        </Card>
      </TouchableOpacity>

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 8 }}>Par humeur</Text>
        {moods.length === 0 ? (
          <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18 }}>Importe ta musique dans l'onglet Musique : tes humeurs (Détente, Focus…) apparaîtront ici, prêtes à être lancées d'un appui.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 2 }}>
            {moods.map((m) => (
              <TouchableOpacity key={m}
                onPress={() => { const list = S.tracks.filter((t) => t.mood === m); if (list.length) play(list[0], list); }}
                style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: ui.g.soft, borderWidth: 1, borderColor: ui.g.line, marginRight: 8 }}>
                <Text style={{ fontSize: 15, marginRight: 6 }}>{MOODS[m]}</Text>
                <Text style={{ fontSize: 12, fontWeight: '500', color: ui.g.txt }}>{m}</Text>
                <Text style={{ fontSize: 11, color: ui.g.sub, marginLeft: 5 }}>{S.tracks.filter((t) => t.mood === m).length}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </Card>

      <TouchableOpacity activeOpacity={0.9} onPress={() => openTab('audio')}>
        <Card ui={ui} style={{ marginBottom: 12 }}>
          <View style={st.rowBetween}>
            <View>
              <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt }}>Volume & égaliseur</Text>
              <Text style={{ fontSize: 11, color: ui.g.sub }}>Plafond {S.maxVolume} % · preset {S.preset}</Text>
            </View>
            <Text style={{ color: ui.a.text, fontSize: 18 }}>›</Text>
          </View>
        </Card>
      </TouchableOpacity>

      <Card ui={ui} style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: ui.g.txt, marginBottom: 6 }}>Découvrir Déclic</Text>
        <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18 }}>🎵 Musique — importe tes MP3, écoute-les avec file d'attente, écran plein et commandes sur l'écran verrouillé.</Text>
        <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18, marginTop: 8 }}>🛡 Protection — plafond de volume et quota d'écoute protègent tes oreilles (recommandation OMS 60/60).</Text>
        <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18, marginTop: 8 }}>🎚 Son & EQ — presets Flat, Concert, Gaming, Voix et réglage fin de chaque bande.</Text>
        <Text style={{ fontSize: 12, color: ui.g.sub, lineHeight: 18, marginTop: 8 }}>⚙️ Réglages — couleurs, photo de fond, sauvegarde de tes données en un fichier.</Text>
      </Card>
    </View>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) {
    console.log('Declic crash:', String(err));
  }
  render() {
    if (this.state.err) {
      return (
        <View style={{ flex: 1, backgroundColor: '#141821', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text style={{ color: '#ff8a8a', fontSize: 16, fontWeight: '700', marginBottom: 12, textAlign: 'center' }}>
            Déclic a rencontré une erreur au démarrage
          </Text>
          <Text style={{ color: '#e8eaf0', fontSize: 12, textAlign: 'center' }}>
            {String((this.state.err && this.state.err.message) || this.state.err)}
          </Text>
          <Text style={{ color: '#9aa0b0', fontSize: 11, marginTop: 16, textAlign: 'center' }}>
            Envoie une capture de cet écran à l'assistant — c'est la clé du correctif.
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
}

function AppComponent() {
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState(null);
  const [bootNote, setBootNote] = useState('');
  const [S, setS] = useState(DEFAULT_STATE);
  // 0.7.20 : l'app demarre sur ACCUEIL (l'ancien etat initial 'appareil' etait un reste)
  const [tab, setTab] = useState('accueil');
  const tabHistRef = useRef([]);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const tabDirRef = useRef(1);
  const openTab = useCallback((t) => {
    if (t === tabRef.current) return;
    const a = TAB_ORDER.indexOf(tabRef.current);
    const b = TAB_ORDER.indexOf(t);
    tabDirRef.current = a >= 0 && b >= 0 && b < a ? -1 : 1;
    tabHistRef.current = tabHistRef.current.concat(tabRef.current).slice(-10);
    haptic(8);
    click();
    setTab(t);
  }, []);
  const goBackTab = useCallback(() => {
    const prev = tabHistRef.current.pop();
    tabDirRef.current = -1;
    haptic(8);
    click();
    setTab(prev || 'accueil');
  }, []);
  // Navigation par balayage (0.7.15) : glisser le doigt horizontalement sur l'écran
  // change d'onglet, comme dans les grandes apps de musique. Le geste horizontal est
  // revendiqué seulement s'il domine nettement le geste vertical (les Sliders et le
  // scroll vertical restent prioritaires).
  const swipeTabRef = useRef({ tab, openTab });
  swipeTabRef.current = { tab, openTab };
  const tabSwipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (e, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
    onPanResponderRelease: (e, g) => {
      const { tab: cur, openTab: ot } = swipeTabRef.current;
      const i = TAB_ORDER.indexOf(cur);
      if (i < 0) return;
      if (g.dx <= -24 && i < TAB_ORDER.length - 1) ot(TAB_ORDER[i + 1]);
      else if (g.dx >= 24 && i > 0) ot(TAB_ORDER[i - 1]);
    },
  }), []);
  // Transition « paquet de cartes » : l'écran arrive D'EN HAUT et se pose sur la pile
  // (avant) ou remonte du bas de la pile (retour), avec fondu. Material 3.
  const tabFade = useRef(new Animated.Value(1)).current;
  const tabSlide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const dir = tabDirRef.current || 1;
    tabFade.setValue(0);
    // 0.7.15 : direction CORRIGÉE (retour utilisateur « l'animation est inversée »).
    // Avancer (dir=1, onglet plus à droite) : le nouvel écran entre PAR LA DROITE.
    // Reculer (dir=-1) : il entre par la gauche, comme on revient sur la pile.
    // 0.7.16 : plus vif (retour utilisateur : les slides étaient lents).
    tabSlide.setValue(dir === -1 ? -56 : 56);
    const anim = Animated.parallel([
      Animated.timing(tabFade, { toValue: 1, duration: 150, useNativeDriver: true }),
      Animated.timing(tabSlide, { toValue: 0, duration: 150, useNativeDriver: true }),
    ]);
    anim.start();
    return () => { try { anim.stop(); } catch (e) {} };
  }, [tab, tabFade, tabSlide]);
  const [connected, setConnState] = useState(false);
  const [deviceName, setDeviceName] = useState(null);
  // Pulsation du point de connexion quand le casque est là (feedback visuel, Material 3).
  const dotPulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!connected) { dotPulse.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(dotPulse, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      Animated.timing(dotPulse, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => { try { loop.stop(); } catch (e) {} };
  }, [connected, dotPulse]);
  const [battery, setBattery] = useState(null);
  const [player, setPlayerState] = useState({ track: null, playing: false, progress: 0, sleepMin: 0, position: 0, duration: 0 });
  const [playerFull, setPlayerFull] = useState(false);
  const [eqInfo, setEqInfo] = useState(null);
  const [casqueBusy, setCasqueBusy] = useState(false);
  const [outputs, setOutputs] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [eqStatus, setEqStatus] = useState('test');
  const [bleDiag, setBleDiag] = useState({ busy: false, log: '', services: null, battery: null, report: null });
  const bleManagerRef = useRef(null);
  const runBleDiag = useCallback(async () => {
    // 0.7.22 (retour : « il n'y a pas de rapport ») : TOUTES les sorties du diagnostic
    // produisent un rapport partageable — avant, les sorties anticipées (autorisations
    // refusées, Bluetooth coupé) ne mettaient AUCUN rapport. Chaque message dit aussi
    // exactement OÙ régler : SUR LE TÉLÉPHONE ou SUR LE CASQUE.
    const diag = { steps: [], bt: '?', loc: '?', seen: [], bonded: [] };
    let ended = false;
    const lastSteps = () => diag.steps.slice(-2).join('\n');
    const step = (t) => { diag.steps.push(t); setBleDiag((s) => ({ ...s, log: lastSteps() })); };
    const finish = (titre, extra) => {
      ended = true;
      const rep = ['Diagnostic BLE Déclic — ' + titre,
        'Heure : ' + new Date().toISOString(),
        'Bluetooth du téléphone : ' + diag.bt,
        'Service Position du téléphone : ' + diag.loc,
        'Casque attendu : ' + (deviceName || '?'),
        'Appareils appairés sur le téléphone : ' + (diag.bonded.length ? diag.bonded.join(', ') : 'aucun'),
        'Appareils BLE détectés autour : ' + (diag.seen.length ? diag.seen.slice(0, 12).join(', ') : 'aucun'),
        'Journal : ' + diag.steps.join(' | ')].concat(extra || []).join('\n');
      setBleDiag((s) => ({ ...s, busy: false, report: rep, log: lastSteps() }));
      return rep;
    };
    if (!BleManagerClass) { step('Module BLE absent de ce build.'); finish('IMPOSSIBLE — module BLE absent'); return; }
    if (PermissionsAndroid) {
      try {
        const perms = [PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT, PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN];
        // Xiaomi/MIUI : le scan BLE ne voit AUCUN appareil sans Localisation fine, même avec neverForLocation.
        if (PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION) perms.push(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
        const results = [];
        for (const pp of perms) {
          const r = await PermissionsAndroid.request(pp, { title: 'Bluetooth', message: 'Déclic analyse ton casque pour découvrir ses fonctions.', buttonPositive: 'OK' });
          results.push(r);
        }
        if (results.some((r) => r !== 'granted')) {
          step('AUTORISATIONS REFUSÉES pour Déclic.');
          finish('BLOQUÉ — autorisations incomplètes', [
            'À FAIRE SUR LE TÉLÉPHONE : Réglages → Applications → Déclic → Autorisations :',
            'activer « Appareils à proximité » (Bluetooth) ET « Position/Localisation ».',
            'Sur Xiaomi, sans la Position accordée à Déclic, le scan BLE ne renvoie RIEN.',
          ]);
          Alert.alert('Autorisations incomplètes', 'SUR TON TÉLÉPHONE : Réglages → Applications → Déclic → Autorisations → active « Appareils à proximité » ET « Position ». Sans la Position, le scan BLE ne trouve rien sur Xiaomi.', [
            { text: 'Plus tard', style: 'cancel' },
            { text: 'Ouvrir les réglages', onPress: () => { try { Linking.openSettings(); } catch (e) {} } },
          ]);
          return;
        }
      } catch (e) {}
    }
    diag.steps.push('Autorisations : accordées');
    setBleDiag({ busy: true, log: 'Bluetooth…', services: null, battery: null, report: null });
    // 0.7.20 (veille : Punch Through — « some Xiaomi devices need a short delay between
    // checking permissions and starting a scan to avoid silent failures ») :
    // pause de 800 ms entre l'octroi des permissions et le lancement du scan.
    await new Promise((r) => setTimeout(r, 800));
    // 0.7.21 (veille AOSP : « If the user disables location scanning... the app won't receive
    // any BLE scanning results ») : on DETECTE l'état du service Position au lieu de le lister
    // dans une checklist — le diagnostic affiche alors un VERDICT, pas une liste générique.
    let locOff = false;
    try {
      if (CasqueAudio && CasqueAudio.isLocationEnabled) locOff = (await CasqueAudio.isLocationEnabled()) === false;
    } catch (e) {}
    diag.loc = locOff ? 'DÉSACTIVÉ — CAUSE N°1 DES SCANS VIDES' : 'actif';
    const locVerdict = locOff
      ? '⚠️ CAUSE TROUVÉE : le SERVICE Position du téléphone est DÉSACTIVÉ - Android bloque alors 100 % des résultats de scan BLE, même avec toutes les autorisations. SUR TON TÉLÉPHONE : réglages rapides → active « Position », puis relance le diagnostic.\n'
      : '';
    // 0.7.16 : le diagnostic ne peut JAMAIS rester bloqué sans réponse — garde-fou 30 s.
    // 0.7.21 : à l'interruption, le RÉSULTAT reste partageable + on arrête scan/connexion.
    let triedAddress = null; // 0.7.21 : adresse de la connexion pendante (annulable au hardStop)
    const hardStop = setTimeout(() => {
      if (ended) return;
      try { if (bleManagerRef.current) bleManagerRef.current.stopDeviceScan(); } catch (e) {}
      // 0.7.21 (veille ble-plx) : une connexion pendante non annulée laisse l'appareil en limbo.
      try { if (triedAddress && bleManagerRef.current) bleManagerRef.current.cancelDeviceConnection(triedAddress).catch(() => {}); } catch (e) {}
      // 0.7.24 : garde-fou porté de 30 s à 60 s — la chaîne DIRECT-FIRST (directe 12 s +
      // annulation 3 s + directe 10 s, PUIS scan 15 s, PUIS seconde tentative directe) a
      // besoin de ce temps ; couper à 30 s interrompait un diagnostic EN TRAIN de réussir.
      step('⏱ Interrompu après 60 s sans réponse.');
      finish('INTERROMPU (60 s)', locOff ? ['CAUSE PROBABLE : service Position du téléphone DÉSACTIVÉ (bloque 100 % des scans BLE).'] : []);
    }, 60000);
    if (!bleManagerRef.current) bleManagerRef.current = new BleManagerClass();
    const mgr = bleManagerRef.current;
    try {
      const stt = await mgr.state();
      diag.bt = stt;
      // 0.7.23 CAUSE RACINE (prouvee par le rapport 0.7.22 de l'utilisateur : le rapport
      // disait "Bluetooth : PoweredOn" ET "BLOQUÉ" en même temps) : ble-plx 3.x renvoie
      // 'PoweredOn' (MAJUSCULES) et le code comparait a 'poweredOn' (minuscules) -> la
      // porte se fermait TOUJOURS, le diagnostic n'a JAMAIS scanne chez lui.
      const isOn = (v) => String(v || '').toLowerCase() === 'poweredon';
      if (!isOn(stt)) {
        // MIUI signale parfois un etat faux juste apres l'activation : on retente une fois.
        await new Promise((r) => setTimeout(r, 1500));
        const stt2 = await mgr.state().catch(() => stt);
        diag.bt = stt2;
        if (!isOn(stt2)) {
          step('Le Bluetooth du TÉLÉPHONE est signalé ' + stt2 + '.');
          finish('BLOQUÉ — Bluetooth du téléphone signalé : ' + stt2, [
            'À FAIRE SUR LE TÉLÉPHONE : réglages rapides → active le Bluetooth (icône bleue),',
            'et active AUSSI « Position » (la localisation). Puis relance le diagnostic.',
          ]);
          return;
        }
      }
      // Liste des appareils déjà appairés (utile au rapport ET à la connexion directe).
      let bonded = [];
      try {
        if (CasqueAudio && CasqueAudio.bondedBluetooth) bonded = (await CasqueAudio.bondedBluetooth()) || [];
      } catch (e) {}
      diag.bonded = bonded.map((b) => b.name || b.address).slice(0, 8);
      step('Bluetooth : actif. Recherche du casque en BLE (15 s max)…');
      const target = (deviceName || 'oraimo').toLowerCase();
      const seen = new Map();
      // 0.7.21 : avecTimeout partagé (post-scan + direct) - chaque appel réseau BLE est BORNÉ.
      const withTimeout = (p, ms, tag) => Promise.race([
        p,
        new Promise((_, rej) => setTimeout(() => rej(new Error(tag + ' : pas de réponse en ' + Math.round(ms / 1000) + ' s')), ms)),
      ]);
      // 0.7.18 CONTORNEMENT DU SCAN (retour utilisateur : le scan ne voit RIEN sur son Xiaomi) :
      // si le scan échoue, on se connecte DIRECTEMENT à un appareil déjà APPAIRÉ par son adresse
      // MAC — pas de scan, pas de Localisation, rien à accorder à MIUI.
      // 0.7.25 LEÇON DU RAPPORT TERRAIN (« Device ? is already connected ») : la connexion
      // directe RÉUISSAIT, puis notre code l'annulait au lieu de la réutiliser (et ble-plx
      // lui-même annule une connexion existante dans son connectToDevice). Règle : « déjà
      // connecté » = SUCCÈS — on récupère la connexion existante, JAMAIS un échec.
      // 0.7.26 (2ᵉ leçon du rapport terrain) : une tentative PENDANTE (CONNECTING) fait
      // renvoyer FALSE à isDeviceConnected, donc l'ancien garde empêchait de récupérer
      // quoi que ce soit. On interroge d'abord devices([addr]) et on accepte l'état
      // « connected à du Device (isDeviceConnected reste la 2ᵈ source de vérité).
      const grabConnected = async (addr) => {
        try {
          if (!addr) return null;
          const devs = await mgr.devices([addr]).catch(() => []);
          const dev = (devs && devs.length) ? devs[0] : null;
          let on = false;
          try { on = await mgr.isDeviceConnected(addr); } catch (e) {}
          if (!on && dev && dev.connectionState === 'connected') on = true;
          if (!on) return null;
          if (!dev) return null;
          return { dev, how: 'connexion DÉJÀ établie — récupérée sans rien annuler' };
        } catch (e) { return null; }
      };
      const tryDirectConnect = async (candPre) => {
        try {
          if (!bonded.length) return null;
          const tgt = (deviceName || '').toLowerCase();
          const cand = candPre || bonded.find((b) => {
            const n = (b.name || '').toLowerCase();
            return n.includes('oraimo') || n.includes('openloop') || (!!tgt && n.includes(tgt));
          }) || bonded[0];
          if (!cand || !cand.address) return null;
          step('Connexion DIRECTE à « ' + (cand.name || '?') + ' » (appairé, sans scan)…');
          // 0.7.20+0.7.21 (veille doc ble-plx) : autoConnect:true attend que le casque émette
          // à nouveau, SANS TIMEOUT (l'appel peut pendre indéfiniment si le casque streame en
          // audio classique). 0.7.21 : chaque tentative est BORNÉE, et l'étape est affichée.
          triedAddress = cand.address;
          // 0.7.25 : si déjà connecté (tentative précédente réussie), on RÉUTILISE.
          const already = await grabConnected(cand.address);
          if (already) { step('Connexion DÉJÀ établie — récupérée sans rien annuler.'); return already; }
          try {
            const dev = await withTimeout(mgr.connectToDevice(cand.address, { autoConnect: true }), 20000, 'autoConnect');
            return { dev, how: 'connexion directe à l’appairé (autoConnect)' };
          } catch (e1) {
            // 0.7.25 : AVANT d'annuler — la connexion a peut-être abouti entre-temps
            // (le timeout 20 s ne cancelle PAS la tentative sous-jacente d'Android).
            const late = await grabConnected(cand.address);
            if (late) { step('Connexion aboutie entre-temps — récupérée.'); return late; }
            // 0.7.26 (rapport terrain 27/12) : « Device is already connected » peut vouloir
            // dire TENTATIVE PENDANTE (CONNECTING) : isDeviceConnected renvoie false, donc
            // grabConnected ne peut pas la récupérer. Seule issue : annuler FRANCHEMENT
            // (8 s, pas 5 — 5 s était trop court), laisser Android respirer 1 s, retenter.
            const m1 = String((e1 && e1.message) || e1);
            const pendante = /already connected/i.test(m1);
            try { await withTimeout(mgr.cancelDeviceConnection(cand.address), 8000, 'annulation').catch(() => {}); } catch (e) {}
            if (pendante) { step('Tentative pendante annulée — nouvelle tentative directe…'); await new Promise((r) => setTimeout(r, 1000)); }
            else step('1ʳᵉ tentative sans succès (' + m1.slice(0, 70) + ') — 2ᵈ mode (direct)…');
            try {
              const dev2 = await withTimeout(mgr.connectToDevice(cand.address, { autoConnect: false }), 10000, 'connexion directe');
              return { dev: dev2, how: 'connexion directe à l’appairé (directe)' };
            } catch (e2) {
              const m2 = String((e2 && e2.message) || e2);
              if (/already connected/i.test(m2)) {
                // 0.7.26 : JAMAIS un échec immédiat — annulation franche du doublon + une
                // dernière tentative, puis récupération. (« déjà connecté » n'est un
                // succès DIRECT que si grabConnected arrive à rendre le Device.)
                step('« Déjà connecté » détecté : annulation franche puis reprise…');
                try { await withTimeout(mgr.cancelDeviceConnection(cand.address), 8000, 'annulation').catch(() => {}); } catch (e) {}
                await new Promise((r) => setTimeout(r, 1000));
                const dev3 = await withTimeout(mgr.connectToDevice(cand.address, { autoConnect: false }), 10000, 'connexion directe');
                return { dev: dev3, how: 'connexion directe après annulation de la tentative pendante' };
              }
              const again = await grabConnected(cand.address);
              if (again) { step('connexion existante récupérée.'); return again; }
              throw e2;
            }
          }
        } catch (e) { return null; }
      };
      // 0.7.24 DIRECT-FIRST (retour terrain + analyse) : le casque APPAIRÉ streame en
      // Bluetooth Classique et cesse alors d’émettre en BLE — le scan peut ne RIEN voir
      // alors que tout va bien. On tente d’abord la connexion DIRECTE à l’appairé par son
      // adresse (déjà en mémoire d’Android, pas de scan, pas de Localisation) ; le scan
      // 15 s ne reste que le SECOURS. bondedBluetooth est désormais interrogé AVANT
      // toute recherche — ce qui corrige aussi « Appareils appairés : aucun » du rapport.
      let found = null; let fromScan = false; let directHow = '';
      const bondedCand = bonded.find((b) => {
        const n = (b.name || '').toLowerCase();
        return n.includes('oraimo') || n.includes('openloop') || (!!deviceName && n.includes((deviceName || '').toLowerCase()));
      }) || null;
      if (bondedCand && bondedCand.address) {
        // 0.7.26 : si le casque est la sortie audio ACTIVE, il streame en Bluetooth
        // Classique et le GATT peut refuser — on prévient AVANT de perdre 40 s.
        try {
          if ((outputs || []).some((o) => o && o.bluetooth)) step('Le casque streame actuellement (sortie audio active) — si le diagnostic échoue, coupe la lecture puis relance.');
        } catch (e) {}
        step('Casque appairé détecté (« ' + (bondedCand.name || '?') + ' ») → connexion DIRECTE, sans scan…');
        setBleDiag((s) => ({ ...s, log: lastSteps() }));
        const direct = await tryDirectConnect(bondedCand);
        if (direct) { found = direct.dev; directHow = direct.how; }
        else step('Connexion directe sans succès → repli sur le scan BLE (15 s max)…');
      } else {
        step('Aucun casque appairé reconnu → scan BLE (15 s max)…');
      }
      if (!found) try {
        found = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            try { mgr.stopDeviceScan(); } catch (e) {}
            diag.seen = [...seen.keys()];
            step('Scan terminé : ' + seen.size + ' appareil(s) BLE autour, casque non trouvé.');
            reject(new Error((locVerdict ? locVerdict + '\n' : '') + 'Casque introuvable en BLE (recherche : oraimo / openloop / ' + (deviceName || '?') + '). Appareils BLE vus autour de toi : ' + ([...seen.keys()].slice(0, 12).join(', ') || 'AUCUN — checklist MIUI : 1) POSITION (le service de localisation) ACTIVÉE dans les réglages rapides — sans ce SERVICE, Android filtre 100 % des résultats de scan BLE même avec toutes les autorisations, 2) Localisation autorisée pour Déclic avec « Localisation précise » (Android 12+), 3) Batterie → Déclic → « Aucune restriction » (Infos app → Batterie — MIUI bride les scans dès son niveau par défaut), 4) Bluetooth coupé/recoupé, 5) casque en mode appairage. Déclic tente ensuite une CONNEXION DIRECTE aux appareils déjà appairés.')));
          }, 15000);
          // 0.7.21 (veille : ble-plx Android = ScanSettings.LOW_POWER par défaut, le mode
          // que MIUI bride en priorité) -> scanMode 2 = LOW_LATENCY pour la fenêtre de 15 s.
          mgr.startDeviceScan(null, { scanMode: 2 }, (err, d) => {
            if (err) { clearTimeout(timer); try { mgr.stopDeviceScan(); } catch (e) {} reject(err); return; }
            if (d && (d.name || d.localName)) {
              seen.set(d.name || d.localName, true);
              // 0.7.16 (retour utilisateur : « rien qui s'affiche ») : progression VIVUE —
              // on montre combien d'appareils BLE sont perçus pendant la recherche.
              if (seen.size % 3 === 1) {
                setBleDiag((s) => ({ ...s, log: 'Recherche du casque en BLE (15 s max)… ' + seen.size + ' appareil(s) détecté(s) autour de toi…' }));
              }
            }
            const n = ((d && (d.name || d.localName)) || '').toLowerCase();
            if (n && (n.includes('oraimo') || n.includes('openloop') || (deviceName && n.includes(target)))) {
              clearTimeout(timer); try { mgr.stopDeviceScan(); } catch (e) {} resolve(d);
            }
          });
        });
        fromScan = true;
      } catch (scanErr) {
        const direct = await tryDirectConnect();
        if (!direct) throw scanErr; // le message liste les appareils vus + la checklist MIUI
        found = direct.dev;
      }
      step('Connexion à ' + (found.name || 'casque') + '… ' + (fromScan ? '(trouvé par le scan BLE)' : '(' + (directHow || 'connexion DIRECTE à l’appairé') + ')'));
      setBleDiag((s) => ({ ...s, log: lastSteps() }));
      // 0.7.21 : la connexion post-scan est BORNÉE elle aussi (10 s) - un connect() qui
      // pend jusqu'au hardStop 30 s faisait perdre 20 s de diagnostic inutilement.
      const dev = fromScan ? await withTimeout(found.connect(), 10000, 'connexion (post-scan)') : found;
      await dev.discoverAllServicesAndCharacteristics();
      step('Lecture des services…');
      setBleDiag((s) => ({ ...s, log: lastSteps() }));
      const svcs = await dev.services();
      const out = [];
      const values = {};
      let battery = null;
      for (const sv of svcs) {
        let chars = [];
        try { chars = await dev.characteristicsForService(sv.uuid); } catch (e) {}
        const cList = chars.map((c) => ({ uuid: c.uuid, props: c.properties ? Object.keys(c.properties).filter((k) => c.properties[k]) : [] }));
        const bc = chars.find((c) => baseUuid(c.uuid) === '2a19');
        if (bc && battery == null) {
          try {
            const v = await bc.read();
            if (v && v.value) { const raw = b64ToBytes(v.value); if (raw.length) { battery = raw[0] + ' %'; values[bc.uuid] = battery; } }
          } catch (e) {}
        }
        out.push({ uuid: sv.uuid, chars: cList });
      }
      const reportTxt = buildReport(found.name || deviceName, out, values);
      ended = true;
      clearTimeout(hardStop);
      const rep = finish('TERMINÉ — ' + out.length + ' service(s) lus');
      setBleDiag((s) => ({ ...s, busy: false, log: 'Terminé : ' + out.length + ' service(s) lus.', services: out, battery, report: rep + '\n\n' + reportTxt }));
      try { await dev.cancelConnection(); } catch (e) {}
    } catch (e) {
      ended = true;
      clearTimeout(hardStop);
      const msg = String((e && e.message) || e);
      step('Échec : ' + msg.slice(0, 180));
      // 0.7.18 : même en ÉCHEC le rapport est partageable — c'est JUSTEMENT l'échec
      // (compteur d'appareils vus, état du Bluetooth) qu'il faut envoyer pour localiser
      // le blocage MIUI. Avant : report null -> pas de bouton Partager en cas d'échec.
      finish('ÉCHEC', [
        'CE QUE ÇA VEUT DIRE : Déclic n’a pas pu joindre le casque en BLE.',
        'À FAIRE SUR LE TÉLÉPHONE : 1) réglages rapides → « Position » ACTIVÉE,',
        '2) Réglages → Applications → Déclic → Batterie → « Aucune restriction »,',
        '3) couper puis recouper le Bluetooth.',
        'À FAIRE SUR LE CASQUE : remets-le en mode appairage (ou éteins/rallume-le),',
        'et si tu l’écoutes en musique pendant le test, coupe la lecture puis relance.',
      ]);
    }
  }, [deviceName]);

  const [eqErr, setEqErr] = useState('');
  const [coverUrl, setCoverUrl] = useState(null);
  const [batt, setBatt] = useState({}); // 0.7.18 : batterie des appareils Bluetooth appairés (nom -> %)
  const [bondedDevs, setBondedDevs] = useState([]); // 0.7.25 : liste des appareils APPAIRÉS (module natif)
  const [coverBusy, setCoverBusy] = useState(false);
  const [pinPrompt, setPinPrompt] = useState(null);
  const [pinInput, setPinInput] = useState('');
  const stateRef = useRef(S);
  const qIdsRef = useRef([]);
  const contRef = useRef(0);
  // Teinte courante pour ré-émettre la notification média depuis les listeners
  // (définis AVANT le calcul de ui — d'où le passage par ref).
  const notifHueRef = useRef(45);
  stateRef.current = S;

  const set = useCallback((patch) => {
    setS((prev) => {
      const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const setPlayer = useCallback((patch) => {
    setPlayerState((prev) => (typeof patch === 'function' ? patch(prev) : { ...prev, ...patch }));
  }, []);

  useEffect(() => {
    let done = false;
    const watchdog = setTimeout(() => {
      if (!done) {
        done = true;
        setBootNote("Chargement des données bloqué (plus de 8 s). L'application démarre sans ta sauvegarde — dis-le à l'assistant.");
        setReady(true);
      }
    }, 8000);
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) setS((prev) => {
          const s = { ...prev, ...JSON.parse(raw) };
          // 0.7.15 : migration unique — 85 était l'ANCIEN plafond imposé par défaut,
          // pas un choix de l'utilisateur ; on le débride à 100 %.
          if (s.maxVolume === 85) s.maxVolume = 100;
          // 0.7.18 : migration unique — les anciens états stockent coverLookup:false (l'ancien
          // défaut) ; on l'active une fois, l'utilisateur garde la main pour la désactiver.
          if (s.coverLookup === false && s.coverLookupV2 !== true) { s.coverLookup = true; s.coverLookupV2 = true; }
          return s;
        });
      } catch (e) {}
      // 0.7.20 : restaure la derniere page visitee (sinon on reste sur Accueil)
      try {
        const t = await AsyncStorage.getItem(TAB_KEY);
        if (t && TAB_ORDER.includes(t)) setTab(t);
      } catch (e) {}
      if (!done) { done = true; clearTimeout(watchdog); setReady(true); }
    })();
    return () => clearTimeout(watchdog);
  }, []);
  useEffect(() => { logBoot('état sauvegardé : ' + (Array.isArray(S.tracks) ? S.tracks.length : 0) + ' morceau(x)'); }, [ready]);
  // 0.7.20 : memorise la derniere page (onglets, balayage et retour) pour la reouverture
  useEffect(() => { try { AsyncStorage.setItem(TAB_KEY, tab).catch(() => {}); } catch (e) {} }, [tab]);

  // Initialisation du moteur audio : RETIRÉE DU DÉMARRAGE en 0.7.13.
  // 0.7.8 (dernière version qui s'est ouverte sur le téléphone de l'utilisateur)
  // n'exécutait PAS setupPlayer à l'ouverture (code mort) : on revient exactement à
  // ce comportement. L'init se fait paresseusement dans play(), juste avant lecture.
  useEffect(() => { logBoot('UI prête (lecteur : init à la première lecture)'); }, []);

  const scheme = useColorScheme();

  // Synchronisation avec le moteur audio natif (écran verrouillé, fin de file, etc.)
  useEffect(() => {
    if (!TrackPlayer || !TrackPlayer.addEventListener || !RNTPE || !RNTPE.Event) return;
    const E = RNTPE.Event;
    const ST = RNTPE.State;
    const subs = [
      TrackPlayer.addEventListener(E.PlaybackState, (ev) => {
        const s = ev && ev.state;
        if (s === ST.Playing) setPlayer({ playing: true });
        else if (s === ST.Paused || s === ST.Stopped || s === ST.Idle) {
          setPlayer({ playing: false });
          // 0.7.16 (bug rapporté) : après une interruption système (micro d'une autre app,
          // appel…), Android peut vider les boutons de la notification. On les ré-émet
          // à l'identique — l'appel est idempotent et sans effet si tout est déjà bon.
          if (TrackPlayer.updateOptions) TrackPlayer.updateOptions(notifOptions(notifHueRef.current)).catch(() => {});
        }
      }),
      // 0.7.16 : une autre app (appel, enregistrement vocal…) réclame l'audio —
      // on se met en pause proprement pour rester synchronisé avec la notification.
      ...(E.RemoteDuck ? [TrackPlayer.addEventListener(E.RemoteDuck, (ev) => {
        if (ev && (ev.paused || ev.temporary)) { try { TrackPlayer.pause(); } catch (e) {} }
      })] : []),
      TrackPlayer.addEventListener(E.PlaybackError, (ev) => {
        Alert.alert('Erreur de lecture', String((ev && (ev.message || ev.code)) || 'inconnue'));
      }),
      TrackPlayer.addEventListener(E.PlaybackActiveTrackChanged, (ev) => {
        const idx = ev && ev.index;
        if (idx == null) return;
        TrackPlayer.getTrack(idx).then((tr) => {
          if (!tr) return;
          setPlayer((p) => {
            if (p.track && String(p.track.id) === String(tr.id)) return p;
            return { ...p, track: { ...(p.track || { src: 'file' }), id: tr.id, title: tr.title, artist: tr.artist }, progress: 0, position: 0, duration: 0 };
          });
        }).catch(() => {});
      }),
    ];
    return () => subs.forEach((s) => { try { s.remove(); } catch (e) {} });
  }, [setPlayer]);

  const ui = useMemo(() => {
    const hue = S.accentName === 'Custom' ? S.customHue : (ACCENTS[S.accentName] != null ? ACCENTS[S.accentName] : 45);
    const grayName = S.themeAuto && scheme === 'light' ? 'Porcelaine' : S.grayName;
    const dark = grayName !== 'Porcelaine';
    const acc = buildAccent(hue);
    acc.text = dark ? acc.light : acc.deep;
    return { a: acc, g: GRAYS[grayName] || GRAYS['Nuit profonde'], accentName: S.accentName, dark, hue };
  }, [S.accentName, S.customHue, S.grayName, S.themeAuto, scheme]);
  notifHueRef.current = ui.hue;

  const requirePin = useCallback((cb, isSetting) => {
    if (isSetting) {
      if (S.limits.pinEnabled) { Alert.alert('PIN déjà actif'); return; }
      setPinInput('');
      setPinPrompt({ mode: 'set', cb: null });
      return;
    }
    if (!S.limits.pinEnabled) { cb(); return; }
    setPinInput('');
    setPinPrompt({ mode: 'check', cb });
  }, [S.limits.pinEnabled]);

  async function confirmPin() {
    // 0.7.20 (trouve par le SMASH TEST du harnais : double-tap sur Confirmer = fenetre
    // deja fermee = pinPrompt null = crash). Toute action sur une fenetre fermee est ignoree.
    if (!pinPrompt) return;
    if (pinPrompt.mode === 'set') {
      if (pinInput.length !== 4) { Alert.alert('Le PIN doit faire 4 chiffres.'); return; }
      if (SecureStore) {
        await SecureStore.setItemAsync('cc_pin', pinInput).catch(() => {});
        set({ limits: { ...S.limits, pinEnabled: true } });
      } else {
        set({ limits: { ...S.limits, pinEnabled: true, pinCode: pinInput } });
      }
      setPinPrompt(null);
      Alert.alert('PIN activé', 'Les réglages sensibles demanderont ce code.');
      return;
    }
    let stored = null;
    if (SecureStore) stored = await SecureStore.getItemAsync('cc_pin').catch(() => null);
    else stored = S.limits.pinCode;
    if (pinInput === stored) {
      const cb = pinPrompt.cb;
      setPinPrompt(null);
      if (cb) cb();
    } else {
      setPinInput('');
      Alert.alert('PIN incorrect');
    }
  }

  async function play(t, queueList) {
    haptic(10);
    const L = S.limits;
    if (L.scheduleOn && !L.days[(new Date().getDay() + 6) % 7]) {
      Alert.alert('Créneau horaire', 'La lecture est bloquée hors des jours autorisés.');
      return;
    }
    const usedMin = (L.log || {})[todayStr()] || 0;
    if (L.dailyLimit && usedMin >= L.dailyLimit) {
      Alert.alert('Quota atteint', "Objectif de " + L.dailyLimit + " min atteint aujourd'hui.");
      return;
    }
    setPlayer({ track: t, playing: true, progress: 0, position: 0, duration: 0 });
    if (t.url && TrackPlayer) {
      try {
        // Sécurité : si l'init du démarrage a raté, on retente juste avant de jouer.
        await TrackPlayer.setupPlayer().catch(() => {});
        // Notification média + écran de veille (0.7.15) : options centralisées dans
        // notifOptions() — capabilities + couleur du thème + colorized (fond teinté).
        try {
          if (TrackPlayer.updateOptions) await TrackPlayer.updateOptions(notifOptions(ui.hue));
        } catch (e) {}
        // Fichier mort (cache effacé par Android) : message clair au lieu d'un échec silencieux.
        if (FileSystem) {
          const inf = await FileSystem.getInfoAsync(t.url).catch(() => null);
          if (inf && inf.exists === false) {
            Alert.alert('Fichier introuvable', 'Ce morceau pointe vers un fichier qui n’existe plus (cache effacé par Android ?). Réimporte-le depuis l’onglet Musique.');
            return;
          }
        }
        await TrackPlayer.reset();
        const src = (queueList && queueList.length ? queueList : S.tracks).filter((x) => x && x.url);
        const q = src.map((x) => ({ id: String(x.id), url: x.url, title: x.title, artist: x.artist }));
        let idx = q.findIndex((x) => x.id === String(t.id));
        if (idx < 0) { q.push({ id: String(t.id), url: t.url, title: t.title, artist: t.artist }); idx = q.length - 1; }
        qIdsRef.current = q.map((x) => String(x.id));
        await TrackPlayer.add(q);
        await TrackPlayer.skip(idx);
        await TrackPlayer.setVolume(S.maxVolume / 100); // 0.7.26 : plafond = volume Déclic
        await TrackPlayer.play();
        if (TNM) { setTimeout(applyEq, 400); setTimeout(applyEq, 1500); }
      } catch (e) {
        // Plus aucun échec silencieux : l erreur exacte est affichée.
        Alert.alert('Lecture impossible', String((e && e.message) || e) + '\n\nAstuce : si ce morceau vient d une ancienne version, réimporte-le (les fichiers étaient stockés dans le cache, que Android peut vider).');
      }
    }
  }

  function togglePlay() {
    haptic(10);
    click();
    const next = !player.playing;
    setPlayer({ playing: next });
    if (player.track && player.track.url && TrackPlayer) {
      if (next) TrackPlayer.play().catch(() => {});
      else TrackPlayer.pause().catch(() => {});
    }
  }

  function nextTrack() {
    haptic(10);
    click();
    if (player.track && player.track.url && TrackPlayer) {
      TrackPlayer.skipToNext().catch(() => {});
      return;
    }
    const list = S.tracks;
    if (!list.length || !player.track) return;
    const i = list.findIndex((x) => x.id === player.track.id);
    play(list[(i + 1) % list.length]);
  }

  // 0.7.16 (retour utilisateur) : file d'attente manipulable — « Lire ensuite » insère
  // le morceau juste après celui en cours, « Lire à la fin » l'ajoute en bout de file.
  async function queueAdd(t, position) {
    haptic(10);
    if (!TrackPlayer || !TrackPlayer.add || !t || !t.url) {
      Alert.alert('File d\'attente', 'Lance d\'abord une lecture, puis réessaie.');
      return;
    }
    try {
      const item = [{ id: String(t.id), url: t.url, title: t.title, artist: t.artist }];
      if (position === 'next') {
        const cur = await TrackPlayer.getCurrentTrack().catch(() => null);
        await TrackPlayer.add(item, cur == null ? null : cur + 1);
      } else {
        await TrackPlayer.add(item);
      }
      Alert.alert('File d\'attente', '« ' + (t.title || 'Morceau') + ' » ' + (position === 'next' ? 'sera lu juste après le morceau en cours.' : 'est ajouté à la fin de la file.'));
    } catch (e) {
      Alert.alert('File d\'attente', 'Impossible d\'ajouter : ' + String((e && e.message) || e) + '\n\nSi aucune lecture n\'a encore commencé, lance d\'abord le morceau en cours.');
    }
  }

  function prevTrack() {
    haptic(10);
    click();
    if (player.track && player.track.url && TrackPlayer) {
      if ((player.position || 0) > 3) {
        TrackPlayer.seekTo(0).catch(() => {});
        return;
      }
      TrackPlayer.skipToPrevious().catch(() => {});
      return;
    }
    const list = S.tracks;
    if (!list.length || !player.track) return;
    const i = list.findIndex((x) => x.id === player.track.id);
    play(list[(i - 1 + list.length) % list.length]);
  }

  function seekBy(d) {
    if (player.track && player.track.url && TrackPlayer) {
      TrackPlayer.getProgress().then((pr) => {
        const cur = pr && pr.duration > 0 ? pr.position : (player.position || 0);
        const dur = pr && pr.duration > 0 ? pr.duration : (player.duration || 0);
        const target = Math.min(Math.max(0, cur + d), dur > 0 ? dur : cur + d);
        TrackPlayer.seekTo(target).catch(() => {});
        setPlayer({ position: target, progress: dur > 0 ? Math.round((target / dur) * 100) : player.progress });
      }).catch(() => {});
    }
  }

  function seekTo(sec) {
    if (player.track && player.track.url && TrackPlayer) {
      TrackPlayer.seekTo(sec).catch(() => {});
      setPlayer((p) => ({ ...p, position: sec, progress: p.duration > 0 ? Math.round((sec / p.duration) * 100) : p.progress }));
    }
  }

  function openPlayer() {
    if (player.track) setPlayerFull(true);
  }

  function jumpTo(t) {
    if (!t) return;
    const idx = qIdsRef.current.indexOf(String(t.id));
    if (TrackPlayer && t.url && idx >= 0) {
      TrackPlayer.skip(idx).catch(() => {});
      setPlayer({ track: t, playing: true, progress: 0, position: 0, duration: 0 });
    } else {
      play(t);
    }
  }

  function setConnected(v, name) {
    setConnState(v);
    setDeviceName(name);
    if (!v) setBattery(null);
  }

  // Detection du casque via AudioManager (Bluetooth classique A2DP + filaire) — plus de scan BLE
  const refreshCasque = useCallback(async () => {
    if (!CasqueAudio || !CasqueAudio.listOutputs) return;
    setCasqueBusy(true);
    try {
      const outs = await CasqueAudio.listOutputs();
      setOutputs(outs || []);
      try { if (CasqueAudio.batteryLevels) setBatt(await CasqueAudio.batteryLevels() || {}); } catch (e) {}
      // 0.7.25 : la liste des APPAIRÉS est affichée en permanence dans Appareil
      // (avant, elle n'apparaissait que pendant le diagnostic).
      try { if (CasqueAudio.bondedBluetooth) setBondedDevs(await CasqueAudio.bondedBluetooth() || []); } catch (e) {}
      const bt = (outs || []).find((o) => o && o.bluetooth);
      if (bt) setConnected(true, bt.name || 'Casque Bluetooth');
      else {
        const wired = (outs || []).find((o) => o && o.wired);
        if (wired) setConnected(true, 'Écouteurs filaires');
        else setConnected(false, null);
      }
    } catch (e) {}
    setCasqueBusy(false);
  }, []);

  useEffect(() => {
    refreshCasque();
    if (!CasqueAudio || !CasqueAudio.startWatch || !CasqueAudio.addListener) return;
    try { CasqueAudio.startWatch(); } catch (e) {}
    let sub = null;
    try { sub = CasqueAudio.addListener('onCasqueDevices', () => refreshCasque()); } catch (e) {}
    return () => { try { if (sub && sub.remove) sub.remove(); } catch (e) {} };
  }, [refreshCasque]);

  useEffect(() => {
    if (!player.track || !player.track.url) return;
    const iv = setInterval(() => {
      if (TrackPlayer && TrackPlayer.getProgress) {
        TrackPlayer.getProgress().then((pr) => {
          if (pr && pr.duration > 0) setPlayer((p) => {
            const pos = pr.position;
            const pct = Math.round((pos / pr.duration) * 100);
            if (Math.abs((p.position || 0) - pos) < 0.45 && p.duration === pr.duration && p.progress === pct) return p;
            return { ...p, position: pos, duration: pr.duration, progress: pct };
          });
        }).catch(() => {});
      }
    }, player.playing ? 500 : 2000);
    return () => clearInterval(iv);
  }, [player.playing, player.track, setPlayer]);

  useEffect(() => {
    if (!player.playing) return;
    const iv = setInterval(() => {
      const p = stateRef.current;
      const d = todayStr();
      const base = (p.limits.log || {})[d] || 0;
      const min = base + 1;
      const log = { ...(p.limits.log || {}), [d]: min };
      const keys = Object.keys(log).sort();
      while (keys.length > 7) delete log[keys.shift()];
      setS((prev) => ({ ...prev, limits: { ...prev.limits, log } }));
      contRef.current += 1;
      if (p.limits.dailyLimit && min >= p.limits.dailyLimit && base < p.limits.dailyLimit) {
        Alert.alert('Quota atteint', 'Objectif de ' + p.limits.dailyLimit + ' min atteint (OMS 60/60).');
        setPlayer({ playing: false });
        if (TrackPlayer) TrackPlayer.pause().catch(() => {});
      }
      if (contRef.current >= 60) {
        contRef.current = 0;
        Alert.alert('Pause auditive recommandée', 'Tu écoutes depuis 1 h sans pause. Fais une pause de quelques minutes (OMS / ITU-T H.870).');
      }
    }, 60000);
    return () => clearInterval(iv);
  }, [player.playing, setPlayer]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (playerFull) { setPlayerFull(false); return true; }
      if (drawerOpen) { setDrawerOpen(false); return true; }
      if (pinPrompt) { setPinPrompt(null); return true; }
      if (tab !== 'accueil' || tabHistRef.current.length) { goBackTab(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [playerFull, drawerOpen, pinPrompt, tab, goBackTab]);

  useEffect(() => {
    if (!player.sleepMin) return;
    if (player.sleepMin <= 1) {
      setPlayer({ sleepMin: 0, playing: false });
      if (TrackPlayer) TrackPlayer.pause().catch(() => {});
      return;
    }
    const to = setTimeout(() => setPlayer((p) => ({ ...p, sleepMin: p.sleepMin - 1 })), 60000);
    return () => clearTimeout(to);
  }, [player.sleepMin, player.playing, setPlayer]);

  useEffect(() => {
    if (TrackPlayer && player.track && player.track.url) {
      TrackPlayer.setVolume(S.maxVolume / 100).catch(() => {}); // 0.7.26 : plafond = volume Déclic
    }
  }, [S.maxVolume, player.track]);

  // --- Egaliseur reel (module natif patche de react-native-track-player) ---
  const TNM = NativeModules && NativeModules.TrackPlayer ? NativeModules.TrackPlayer : null;
  const currentEqGains = useCallback(() => {
    const n = eqInfo && eqInfo.centers && eqInfo.centers.length ? eqInfo.centers.length : 6;
    return resampleGains(S.eq, n);
  }, [S.eq, eqInfo]);

  const applyEq = useCallback(() => {
    if (!TNM) { setEqStatus('indisponible'); return; }
    const gains = currentEqGains();
    try {
      const r = TNM.setEqualizer(!!S.eqOn, gains);
      if (r && typeof r.then === 'function') r.then(() => { setEqStatus('actif'); setEqErr(''); }).catch((e) => { setEqStatus('indisponible'); setEqErr(String((e && e.message) || e)); });
      else { setEqStatus('actif'); setEqErr(''); }
    } catch (e) { setEqStatus('indisponible'); setEqErr(String((e && e.message) || e)); }
  }, [TNM, S.eqOn, currentEqGains]);

  useEffect(() => { applyEq(); }, [applyEq]);

  useEffect(() => {
    if (!TNM || !player.playing || !player.track || !player.track.url) return;
    if (!TNM.getEqualizerInfo) { setEqStatus('indisponible'); return; }
    let alive = true;
    const tryFetch = (n) => {
      if (!alive) return;
      TNM.getEqualizerInfo()
        .then((info) => {
          if (!alive || !info || !Array.isArray(info.centers) || !info.centers.length) return;
          setEqInfo({ centers: info.centers, min: info.min / 100, max: info.max / 100 });
          setEqStatus('actif');
          // 0.7.24 migration : l’état sauvegardé peut venir d’une autre longueur de bandes
          // (6 virtuelles avant 0.7.24, ou un autre appareil) — rééchantillonnage + bornage
          // sur la plage réelle. Le contrôle « same » empêche toute boucle de réécriture.
          setS((prev) => {
            const n = info.centers.length;
            const lo = info.min / 100, hi = info.max / 100;
            const eq = resampleGains(prev.eq, n).map((g) => Math.min(hi, Math.max(lo, g)));
            const same = Array.isArray(prev.eq) && prev.eq.length === n && prev.eq.every((v, i) => v === eq[i]);
            return same ? prev : { ...prev, eq };
          });
        })
        .catch(() => { if (alive && n < 4) setTimeout(() => tryFetch(n + 1), 1500); else if (alive) { setEqStatus('indisponible'); setEqErr('Pas de réponse du moteur audio après 4 essais'); } });
    };
    tryFetch(0);
    return () => { alive = false; };
  }, [TNM, player.playing, player.track]);

  // --- Pochette (recherche Internet iTunes — consentement via Réglages ou appui volontaire) ---
  const fetchCover = useCallback(async (t) => {
    if (!t || !t.title) return null;
    try {
      const artist = cleanTrackTitle(t.artist);
      // 0.7.25 (retour : « la recherche de pochette ne s effectue pas ») : UNE seule
      // requête échouait souvent (titres de fichiers, featuring, fautes). 3 tentatives :
      // 1) titre nettoyé + artiste  2) titre BRUT du fichier (utile si le nettoyage a
      // retiré un mot-clé utile)  3) artiste seul (au moins la bonne page d'artiste).
      const clean = cleanTrackTitle(t.title) || String(t.title || '').replace(/\.[a-z0-9]{2,4}$/i, '').trim();
      const raw = String(t.title || '').replace(/\.[a-z0-9]{2,4}$/i, '').trim();
      const queries = [];
      if (clean) queries.push((artist ? artist + ' ' : '') + clean);
      if (raw && raw.toLowerCase() !== clean.toLowerCase()) queries.push(raw);
      if (artist && artist.toLowerCase() !== clean.toLowerCase()) queries.push(artist);
      // 0.7.26 (retour : « Florent Pagny alors que j'écoutais du Jungkook ») : l'ancien
      // code acceptait res[0] (LE PREMIER résultat iTunes, n'importe lequel) dès qu'aucun
      // titre ne correspondait, et la requête « artiste seul » renvoyait un morceau au
      // hasard de l'artiste. Désormais : correspondance EXIGÉE sur le titre ET l'artiste ;
      // sinon PAS de pochette (pas d'image vaut mieux qu'une fausse).
      const cT = clean.toLowerCase().slice(0, 12);
      const cA = String(artist || '').toLowerCase().split(' ')[0] || '';
      for (const q0 of queries) {
        const q = encodeURIComponent(q0.slice(0, 80));
        const r = await fetch('https://itunes.apple.com/search?term=' + q + '&entity=song&limit=5');
        const j = await r.json();
        const res = (j && j.results) || [];
        const hit = res.find((x) => (x.trackName || '').toLowerCase().indexOf(cT) >= 0
          && (!cA || (x.artistName || '').toLowerCase().indexOf(cA) >= 0));
        if (hit && hit.artworkUrl100) return hit.artworkUrl100.replace('100x100', '600x600');
      }
      return null;
    } catch (e) {
      // 0.7.15 : une erreur RÉSEAU ne doit plus être confondue avec « pochette absente ».
      const err = new Error(String((e && e.message) || e));
      err.network = true;
      throw err;
    }
  }, []);

  const pickCover = useCallback(async () => {
    if (!DocumentPicker || !FileSystem || !player.track) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
      const a = res && res.assets && res.assets[0];
      if (!a) return;
      const dest = FileSystem.cacheDirectory + 'declic-pochette-' + String(player.track.id) + '-' + Date.now() + '.img';
      await FileSystem.copyAsync({ from: a.uri, to: dest });
      set({ tracks: (S.tracks || []).map((x) => (String(x.id) === String(player.track.id) ? { ...x, coverUri: dest } : x)) });
      setPlayer((p) => ({ ...p, track: { ...p.track, coverUri: dest } }));
    } catch (e) { Alert.alert('Pochette', 'Impossible de charger cette image.'); }
  }, [player.track, S.tracks, set, setPlayer]);

  const onCoverPress = useCallback(() => {
    if (!player.track) return;
    Alert.alert('Pochette du morceau', 'Rechercher la pochette sur Internet (le nom du morceau est envoyé à iTunes) ou choisir une image de ta galerie ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Choisir une image', onPress: pickCover },
      { text: 'Rechercher', onPress: async () => {
        setCoverBusy(true);
        let u = null; let netErr = null;
        try {
          u = await fetchCover(player.track);
          if (!u) {
            // 0.7.16 (retour utilisateur) : les DEUX recherches se font toujours avant le
            // verdict — d'abord titre+artiste, puis titre seul (l'artiste importé est
            // parfois mal reconnu et polluait la requête).
            u = await fetchCover({ ...player.track, artist: '' });
          }
        } catch (e) { netErr = e; }
        setCoverBusy(false);
        if (u) setCoverUrl(u);
        else if (netErr && netErr.network) Alert.alert('Connexion impossible', 'La recherche Internet a échoué : ' + netErr.message + '\n\nVérifie le Wi-Fi ou les données mobiles, puis réessaie.');
        else Alert.alert(
          'Introuvable',
          'Aucune pochette après les deux recherches (titre+artiste, puis titre seul).\n\nTitre : ' + (player.track.title || '?') + '\nArtiste : ' + (player.track.artist || 'inconnu') + '\n\nTu peux choisir une image de ta galerie à la place.'
        );
      } },
    ]);
  }, [player.track, fetchCover, pickCover]);

  useEffect(() => {
    let dead = false;
    setCoverUrl(null);
    if (S.coverLookup && player.track && player.track.title && !player.track.coverUri) {
      fetchCover(player.track).then((u) => { if (!dead && u) setCoverUrl(u); }).catch(() => {});
    }
    return () => { dead = true; };
  }, [player.track, S.coverLookup, fetchCover]);

  // 0.7.15 (retour utilisateur) : quand on change le thème de l'app, la notification
  // média et l'écran de veille suivent la même couleur — en continu, pendant la lecture.
  // 0.7.18 CORRECTIF (retour utilisateur : « la barre de la notification ne prend pas la
  // couleur ») : l'ancien appel n'envoyait que { color } — RNTP REMPLACE alors l'objet
  // entier : colorized et les capabilities étaient perdus à chaque changement de thème
  // (couleur non appliquée + boutons fragilisés). On ré-émet les options COMPLÈTES.
  // Note honnête : sur Android 13+, SI une pochette est affichée, Android peut tirer ses
  // couleurs de l'image et ignorer la nôtre — sans pochette, la teinte du thème s'applique.
  // 0.7.25 (retour : la barre de lecture en notification ne prenait pas la nouvelle
  // couleur du thème) : l'effet exigeait un morceau chargé (!player.track) — la couleur
  // ne s'appliquait donc qu'après une lecture. On ré-émet dès le changement de teinte,
  // sans condition de lecture.
  useEffect(() => {
    if (!TrackPlayer || !TrackPlayer.updateOptions) return;
    TrackPlayer.updateOptions(notifOptions(ui.hue)).catch(() => {});
  }, [ui.hue]);

  // 0.7.26 : génère (une fois par teinte) le PNG UNI de la teinte dans le cache.
  const [tintUri, setTintUri] = useState(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!FileSystem || !FileSystem.writeAsStringAsync || !FileSystem.cacheDirectory || !FileSystem.EncodingType) return;
        const p = FileSystem.cacheDirectory + 'declic-teinte-' + Math.round(ui.hue) + '.png';
        try {
          const info = await FileSystem.getInfoAsync(p);
          if (!info || !info.exists) await FileSystem.writeAsStringAsync(p, tintPngBase64(ui.hue), { encoding: FileSystem.EncodingType.Base64 });
        } catch (e) { return; }
        if (alive) setTintUri(p);
      } catch (e) {}
    })();
    return () => { alive = false; };
  }, [ui.hue]);
  // 0.7.26 : pochette de secours = PNG uni de la teinte — Android teinte la notification
  // d'après l'IMAGE. Ré-émise au changement de pochette, de teinte et de morceau.
  useEffect(() => {
    if (!TrackPlayer || !TrackPlayer.updateNowPlayingMetadata) return;
    const art = coverUrl || tintUri;
    if (!art) return;
    TrackPlayer.updateNowPlayingMetadata({ artwork: art }).catch(() => {});
  }, [coverUrl, tintUri, player.track]);

  function resetAll() {
    Alert.alert('Réinitialiser', 'Effacer réglages, touches et bibliothèque ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Effacer', style: 'destructive', onPress: async () => {
        await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
        setS(DEFAULT_STATE);
        setPlayerState({ track: null, playing: false, progress: 0, sleepMin: 0 });
      } },
    ]);
  }

  useEffect(() => {
    if (ready && bootNote) Alert.alert('Diagnostic démarrage', bootNote);
  }, [ready, bootNote]);

  // Piège fatal : toute erreur JS non attrapée s'AFFICHE ici au lieu de fermer l'app.
  useEffect(() => {
    const notify = () => setFatal(fatalErr ? { ...fatalErr } : null);
    fatalNotifs.push(notify);
    return () => { const i = fatalNotifs.indexOf(notify); if (i >= 0) fatalNotifs.splice(i, 1); };
  }, []);
  if (fatal) {
    return (
      <View style={{ flex: 1, backgroundColor: '#141018', padding: 20, paddingTop: 60 }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: '#ffb4b4', marginBottom: 10 }}>⚠️ Erreur de démarrage (piégée — l'app reste ouverte)</Text>
        <ScrollView style={{ flex: 1 }}>
          <Text style={{ fontSize: 13, color: '#ffe2e2', marginBottom: 12, fontWeight: '600' }}>{fatal.msg}</Text>
          <Text style={{ fontSize: 11, color: '#cfc6da', marginBottom: 14 }}>{fatal.stack}</Text>
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#9ad9b4', marginBottom: 6 }}>Journal de démarrage :</Text>
          <Text style={{ fontSize: 11, color: '#cfc6da', marginBottom: 20 }}>{fatal.log}</Text>
          <Text style={{ fontSize: 12, color: '#8f86a0' }}>Envoie une capture de cet écran à l'assistant : cette erreur est la cause exacte du plantage, elle permet un correctif précis.</Text>
        </ScrollView>
      </View>
    );
  }

  if (!ready) return null;

  const screens = {
    accueil: <AccueilScreen ui={ui} S={S} connected={connected} deviceName={deviceName} openTab={openTab} play={play} />,
    appareil: <AppareilScreen ui={ui} connected={connected} deviceName={deviceName} outputs={outputs} refresh={refreshCasque} busy={casqueBusy} openTab={openTab} bleDiag={bleDiag} runBleDiag={runBleDiag} battery={batt} bonded={bondedDevs} />,
    audio: <AudioScreen ui={ui} S={S} set={set} eqLocked={S.limits.eqLocked} eqInfo={eqInfo} applyEq={applyEq} eqStatus={eqStatus} eqErr={eqErr} onBack={goBackTab} openTab={openTab} onUnlockEq={() => requirePin(() => set((prev) => ({ ...prev, limits: { ...prev.limits, eqLocked: false } })))} />,
    musique: <MusiqueScreen ui={ui} S={S} set={set} player={player} setPlayer={setPlayer} play={play} togglePlay={togglePlay} nextTrack={nextTrack} prevTrack={prevTrack} seekBy={seekBy} seekTo={seekTo} openPlayer={openPlayer} queueAdd={queueAdd} onOpenAudio={() => openTab('audio')} />,
    touches: <TouchesScreen ui={ui} S={S} set={set} requirePin={requirePin} onBack={goBackTab} openTab={openTab} />,
    reglages: <ReglagesScreen ui={ui} S={S} set={set} requirePin={requirePin} onReset={resetAll} openTab={openTab} />,
  };

  const tabs = [
    { id: 'accueil', label: 'Accueil', icon: '🏠' },
    { id: 'musique', label: 'Musique', icon: '🎵' },
    { id: 'appareil', label: 'Appareil', icon: '📱' },
    { id: 'reglages', label: 'Réglages', icon: '⚙️' },
  ];

  return (
    <View style={[st.root, { backgroundColor: ui.g.bg }]}>
      <StatusBar barStyle={ui.dark ? 'light-content' : 'dark-content'} />
      {S.bgOn && S.bgUri ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <ImageBackground source={{ uri: S.bgUri }} style={{ flex: 1 }}>
            <View style={{ flex: 1, backgroundColor: ui.dark ? 'rgba(10,9,8,0.80)' : 'rgba(255,255,255,0.84)' }} />
          </ImageBackground>
        </View>
      ) : null}
      {S.bgGrad > 0 ? (
        LGView ? (
          <LGView
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            locations={S.bgGrad === 3 ? [0, 0.42, 0.55, 1] : [0, 1]}
            colors={
              S.bgGrad === 1
                ? [hsla(ui.hue, 60, 45, ui.dark ? 0.22 : 0.14), 'transparent']
                : S.bgGrad === 2
                ? ['transparent', hsla(ui.hue, 60, 45, ui.dark ? 0.24 : 0.15)]
                : [hsla(ui.hue, 60, 45, ui.dark ? 0.24 : 0.15), 'transparent', 'transparent', hsla(ui.hue, 55, 40, ui.dark ? 0.26 : 0.17)]
            }
          />
        ) : (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '42%', backgroundColor: hsla(ui.hue, 65, 45, ui.dark ? 0.16 : 0.12), opacity: 0.7 }} />
          </View>
        )
      ) : null}
      <SafeAreaView style={{ flex: 1 }}>
        <View style={st.header}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[st.logo, { color: ui.a.text }]}>DÉCLIC</Text>
              <Animated.View style={[st.dot, { backgroundColor: connected ? ui.a.text : ui.g.chip, marginLeft: 8, opacity: connected ? dotPulse : 1 }]} />
            </View>
            <Text style={{ fontSize: 11, color: ui.g.sub }}>
              {connected ? (deviceName || 'Casque') + ' · Connecté' : 'Casque non connecté'}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setDrawerOpen(true)} accessibilityLabel="Menu"
            style={{ width: 38, height: 38, borderRadius: 10, borderWidth: 1, borderColor: ui.g.chip, backgroundColor: ui.g.soft, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 17, color: ui.g.txt }}>☰</Text>
          </TouchableOpacity>
        </View>

        <Animated.View style={{ flex: 1, opacity: tabFade, transform: [{ translateX: tabSlide }] }} {...tabSwipe.panHandlers}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 170 }}>
            {screens[tab]}
          </ScrollView>
        </Animated.View>

        {player.track && (
          <View style={[st.miniPlayer, { backgroundColor: ui.g.c1, borderColor: ui.a.mid, overflow: 'hidden' }]}>
            {LGView ? (
              <LGView pointerEvents="none" style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} colors={[hsla(ui.hue, 40, ui.dark ? 20 : 97, 1), hsla(ui.hue, 40, ui.dark ? 13 : 90, 1)]} />
            ) : null}
            <TouchableOpacity style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }} onPress={openPlayer} accessibilityLabel="Ouvrir le lecteur">
              <View style={[st.miniIcon, { backgroundColor: ui.a.mid }]}>
                <Text style={{ fontSize: 13, color: ui.a.onAccent }}>♪</Text>
              </View>
              <View style={{ flex: 1, marginHorizontal: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: '500', color: ui.g.txt }} numberOfLines={1}>{player.track.title}</Text>
                <View style={[st.progressTrackSm, { backgroundColor: ui.g.chip }]}>
                  <View style={[st.progressFillSm, { width: player.progress + '%', backgroundColor: ui.a.mid }]} />
                </View>
              </View>
            </TouchableOpacity>
            <TouchableOpacity onPress={togglePlay} accessibilityLabel={player.playing ? 'Pause' : 'Lecture'}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 18, color: ui.a.text }}>{player.playing ? '❚❚' : '▶'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={nextTrack} accessibilityLabel="Morceau suivant"
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 16, color: ui.g.sub }}>⏭</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={[st.tabBar, { backgroundColor: ui.g.c2, borderColor: ui.g.line }]}>
          {tabs.map((tb) => (
            <TouchableOpacity key={tb.id} style={st.tabBtn} onPress={() => openTab(tb.id)} accessibilityLabel={'Onglet ' + tb.label}>
              <Text style={{ fontSize: 15, color: tab === tb.id ? ui.a.text : ui.g.icon }}>{tb.icon}</Text>
              <Text style={{ fontSize: 10, color: tab === tb.id ? ui.a.text : ui.g.icon }}>{tb.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Modal visible={playerFull} animationType="slide" onRequestClose={() => setPlayerFull(false)}>
          <PlayerScreen ui={ui} player={player} onClose={() => setPlayerFull(false)} togglePlay={togglePlay} nextTrack={nextTrack} prevTrack={prevTrack} seekBy={seekBy} seekTo={seekTo} queue={S.tracks.filter((t) => t.url)} onJump={jumpTo} coverUrl={coverUrl} onCoverPress={onCoverPress} coverBusy={coverBusy} />
        </Modal>

        <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
          <TouchableOpacity activeOpacity={1} onPress={() => setDrawerOpen(false)} style={st.modalBg}>
            <View style={[st.drawer, { backgroundColor: ui.g.c1, borderColor: ui.g.line }]}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: ui.a.text, marginBottom: 14 }}>DÉCLIC</Text>
              {[
                { id: 'accueil', icon: '🏠', label: 'Accueil' },
                { id: 'musique', icon: '🎵', label: 'Musique' },
                { id: 'appareil', icon: '📱', label: 'Appareil' },
                { id: 'audio', icon: '🎚', label: 'Son & égaliseur' },
                { id: 'touches', icon: '🎛', label: 'Touches' },
                { id: 'reglages', icon: '⚙️', label: 'Réglages' },
              ].map((it) => (
                <TouchableOpacity key={it.id} onPress={() => { setDrawerOpen(false); openTab(it.id); }}
                  style={[st.rowBetween, { paddingVertical: 10 }]}>
                  <Text style={{ fontSize: 14, color: tab === it.id ? ui.a.text : ui.g.txt }}>{it.icon}  {it.label}</Text>
                  <Text style={{ color: ui.g.sub, fontSize: 16 }}>›</Text>
                </TouchableOpacity>
              ))}
            </View>
          </TouchableOpacity>
        </Modal>

        <Modal visible={!!pinPrompt} transparent animationType="fade" onRequestClose={() => setPinPrompt(null)}>
          <View style={st.modalBg}>
            <View style={[st.modalCard, { backgroundColor: ui.g.c1, borderColor: ui.g.line }]}>
              <Text style={{ fontSize: 15, color: ui.g.txt, marginBottom: 12 }}>
                {pinPrompt && pinPrompt.mode === 'set' ? 'Choisis un PIN (4 chiffres)' : 'Entre ton PIN'}
              </Text>
              <TextInput
                value={pinInput}
                onChangeText={(v) => setPinInput(v.replace(/[^0-9]/g, '').slice(0, 4))}
                keyboardType="numeric"
                secureTextEntry
                style={[st.pinInput, { borderColor: ui.g.chip, color: ui.g.txt }]}
              />
              <View style={[st.chipWrap, { justifyContent: 'center', marginTop: 14 }]}>
                <AccentButton ui={ui} onPress={confirmPin} style={{ paddingHorizontal: 24 }}>
                  Valider
                </AccentButton>
                <TouchableOpacity onPress={() => setPinPrompt(null)} style={{ padding: 12 }}>
                  <Text style={{ fontSize: 13, color: ui.g.sub }}>Annuler</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppComponent />
    </ErrorBoundary>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { fontSize: 17, fontWeight: '700', letterSpacing: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  // 0.7.16 (retour utilisateur : « arrondis un peu les bords ») — rayons augmentés.
  card: { borderWidth: 1, borderRadius: 22, padding: 14, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  drawer: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 272, paddingTop: 56, paddingHorizontal: 18, borderRightWidth: 1 },
  secHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5 },
  rowStart: { flexDirection: 'row', alignItems: 'center' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, marginRight: 6, marginBottom: 6 },
  accentBtn: { borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  iconBox: { width: 42, height: 42, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pillBtn: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  plusBtn: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  playBtn: { width: 48, height: 48, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
  dashedBtn: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 16, paddingVertical: 12, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, marginBottom: 8 },
  stepRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 6, borderWidth: 1 },
  stepIdx: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  addBox: { borderWidth: 1, borderRadius: 16, padding: 10, marginVertical: 10 },
  grid2: { flexDirection: 'row', flexWrap: 'wrap' },
  gridBtn: { width: '48%', borderWidth: 1, borderRadius: 14, paddingHorizontal: 8, paddingVertical: 7, marginRight: '4%', marginBottom: 6 },
  grid7: { flexDirection: 'row', flexWrap: 'wrap' },
  swatch: { width: 48, height: 48, borderRadius: 24, marginRight: 8, marginBottom: 8, alignItems: 'center', justifyContent: 'center' },
  dayBtn: { flex: 1, paddingVertical: 7, borderRadius: 12, alignItems: 'center', marginRight: 4 },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden', marginVertical: 6 },
  progressFill: { height: 8, borderRadius: 4 },
  progressTrackSm: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 4 },
  progressFillSm: { height: 4, borderRadius: 2 },
  miniPlayer: { position: 'absolute', bottom: 66, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', borderRadius: 22, borderWidth: 1, padding: 10 },
  miniIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  // 0.7.15 : bande de navigation réduite (retour utilisateur : elle empiétait sur le lecteur).
  tabBar: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', borderTopWidth: 1, paddingTop: 5, paddingBottom: 12 },
  tabBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: 16, marginHorizontal: 4 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { borderRadius: 22, borderWidth: 1, padding: 20, width: '100%', maxWidth: 340 },
  pinInput: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 22, textAlign: 'center', letterSpacing: 8 },
});
