// Diagnostic BLE — module pur, testé en CI (tests/run.js)
// Phase 0.7 : collecter la structure GATT du casque (services/caractéristiques).
// C'est la matière première pour identifier le service constructeur (ANC, modes…).

function baseUuid(u) {
  const s = String(u || '').toLowerCase().replace(/-/g, '');
  if (s.length === 32 && s.startsWith('0000') && s.endsWith('00001000800000805f9b34fb')) return s.slice(4, 8);
  return s;
}

// Services GATT standardisés (Bluetooth SIG) — le reste est "constructeur"
const SERVICES = {
  '1800': 'Accès générique',
  '1801': 'GATT (service)',
  '180a': 'Infos appareil',
  '180d': 'Capteur cardiaque',
  '180f': 'Batterie',
  '110b': 'Audio A2DP (sink)',
  '1108': 'Audio A2DP (source)',
  '110e': 'Télécommande A/V (AVRCP)',
  '1843': 'Audio (BLE)',
  'fe2c': 'Google Fast Pair',
};
const CHARS = {
  '2a00': 'Nom de l\'appareil',
  '2a19': 'Niveau de batterie',
  '2a29': 'Nom du fabricant',
  '2a24': 'Modèle',
  '2a26': 'Version firmware',
  '2a37': 'Mesure cardiaque',
  '2a05': 'Changements de service',
};

function labelService(u) { return SERVICES[baseUuid(u)] || null; }
function labelChar(u) { return CHARS[baseUuid(u)] || null; }
function shortUuid(u) {
  const b = baseUuid(u);
  return b.length === 4 ? b : String(u || '').toLowerCase();
}

// services: [{ uuid, chars: [{ uuid, props: [] }] }], values: { charUuid: 'valeur lue' }
function buildReport(deviceName, services, values) {
  const vals = values || {};
  let vendorCount = 0;
  const lines = ['Rapport BLE — ' + (deviceName || 'casque') + ' (Déclic 0.7)', ''];
  (services || []).forEach((sv) => {
    const lab = labelService(sv.uuid);
    if (!lab) vendorCount++;
    lines.push('Service ' + shortUuid(sv.uuid) + (lab ? ' — ' + lab : ' — CONSTRUCTEUR (inconnu)'));
    (sv.chars || []).forEach((c) => {
      const cl = labelChar(c.uuid);
      const read = vals[c.uuid] != null ? ' = ' + vals[c.uuid] : '';
      lines.push('  · ' + shortUuid(c.uuid) + (cl ? ' — ' + cl : '') + (c.props && c.props.length ? ' [' + c.props.join(', ') + ']' : '') + read);
    });
  });
  lines.push('');
  lines.push(vendorCount + ' service(s) constructeur à étudier pour ANC/modes.');
  return lines.join('\n');
}

module.exports = { baseUuid, labelService, labelChar, shortUuid, buildReport };
