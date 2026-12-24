// Lecture des tags audio (ID3) — module pur, testé en CI (tests/run.js)
// But : titre/artiste réels depuis le FICHIER avant toute recherche Internet.
// Supporte : ID3v2.2/2.3/2.4 (TIT2/TPE1, encodages latin1/UTF-16/UTF-8) et ID3v1.

function b64ToBytes(b64) {
  const CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out = [];
  let buf = 0, bits = 0;
  for (let i = 0; i < b64.length; i++) {
    const c = CH.indexOf(b64[i]);
    if (c < 0) continue;
    buf = (buf << 6) | c;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return out;
}

function decodeText(bytes, enc) {
  if (enc === 1 || enc === 2) {
    let le = false;
    let s = 0;
    if (bytes[0] === 0xff && bytes[1] === 0xfe) { le = true; s = 2; }
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) { le = false; s = 2; }
    let out = '';
    for (let i = s; i + 1 < bytes.length; i += 2) {
      const code = le ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1];
      if (code === 0) break;
      out += String.fromCharCode(code);
    }
    return out;
  }
  if (enc === 3) {
    // UTF-8
    let out = '';
    let i = 0;
    while (i < bytes.length) {
      const b = bytes[i];
      if (b === 0) break;
      if (b < 0x80) { out += String.fromCharCode(b); i += 1; }
      else if (b < 0xe0) { out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f)); i += 2; }
      else if (b < 0xf0) {
        out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f));
        i += 3;
      } else {
        const cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
        const off = cp - 0x10000;
        out += String.fromCharCode(0xd800 + (off >> 10), 0xdc00 + (off & 0x3ff));
        i += 4;
      }
    }
    return out;
  }
  // 0 : ISO-8859-1
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0) break;
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function syncsafe(b, i) {
  return ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f);
}
function plain32(b, i) {
  return (b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3];
}

// bytes = debut du fichier (au moins l'entete ID3)
function parseId3v2(bytes) {
  try {
    if (bytes.length < 10) return {};
    if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return {}; // 'ID3'
    const ver = bytes[3];
    const flags = bytes[5];
    const total = syncsafe(bytes, 6);
    let off = 10;
    if (flags & 0x40) { // entete etendue
      if (ver === 4) off += syncsafe(bytes, off);
      else off += plain32(bytes, off) + 4;
    }
    const end = Math.min(10 + total, bytes.length);
    const res = {};
    while (off + 10 <= end) {
      const id = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const size = ver === 4 ? syncsafe(bytes, off + 4) : plain32(bytes, off + 4);
      if (size <= 0 || off + 10 + size > end) break;
      const body = bytes.slice(off + 10, off + 10 + size);
      if (id === 'TIT2' || id === 'TT2') res.title = decodeText(body.slice(1), body[0]).trim();
      else if (id === 'TPE1' || id === 'TP1') res.artist = decodeText(body.slice(1), body[0]).trim();
      off += 10 + size;
    }
    return res;
  } catch (e) { return {}; }
}

// bytes = 128 derniers octets du fichier
function parseId3v1(bytes) {
  try {
    if (!bytes || bytes.length < 128) return {};
    if (bytes[0] !== 0x54 || bytes[1] !== 0x41 || bytes[2] !== 0x47) return {}; // 'TAG'
    const str = (from, len) => {
      let s = '';
      for (let i = from; i < from + len; i++) {
        if (bytes[i] === 0) break;
        s += String.fromCharCode(bytes[i]);
      }
      return s.trim();
    };
    return { title: str(3, 30), artist: str(33, 30) };
  } catch (e) { return {}; }
}

// headB64 : 64 premiers Ko du fichier en base64 ; tailB64 : 128 derniers octets en base64
function readAudioTags(headB64, tailB64) {
  const res = {};
  try {
    if (headB64) Object.assign(res, parseId3v2(b64ToBytes(headB64)));
  } catch (e) {}
  try {
    if (tailB64) {
      const v1 = parseId3v1(b64ToBytes(tailB64));
      if (v1.title && !res.title) res.title = v1.title;
      if (v1.artist && !res.artist) res.artist = v1.artist;
    }
  } catch (e) {}
  return res;
}

// Nettoyage d'un nom de fichier pour la recherche de pochette
function cleanTrackTitle(s) {
  return String(s || '')
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/\d{4}[-_.]\d{1,2}[-_.]\d{1,2}/g, ' ')
    .replace(/_+/g, ' ')
    .replace(/^\s*(track|piste|audio)[\s\-_.]*(\d{1,3})\b/i, '')
    .replace(/^\s*\d{1,3}[\s\-_.]+/, '')
    .replace(/\b(?:19|20)\d{2,6}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = { b64ToBytes, decodeText, parseId3v2, parseId3v1, readAudioTags, cleanTrackTitle };
