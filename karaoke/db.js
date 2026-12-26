// Shared storage for recorded takes -- the one thing record.js
// (capture, on index.html) and manage.html (list/mute/delete) need to
// agree on. Neither owns this file; it's a small, explicit contract
// between the two, kept in IndexedDB since that's the only place a
// static site with no backend can durably hold Blobs.
//
// Part of the shared /karaoke/ engine, loaded by two different
// documents that need two different things from it:
//  - index.html (the top-level song page) defines window.KARAOKE_CONFIG
//    itself, inline, before this script loads.
//  - manage.html is a separate document (almost always an iframe, see
//    record.js) that never gets a KARAOKE_CONFIG of its own -- it reads
//    window.parent's instead, same-origin access being exactly what
//    makes that possible.
// KARAOKE_OWNER is whichever of the two actually HAS it -- SONG_BASE
// (the actual song's own folder, not necessarily this script's own
// /karaoke/ location) is read off that same window's location.
// INSTRUMENTAL_URL/VOCALS_URL (below) are config-relative filenames,
// only ever meaningful resolved against it, which is why
// getTotalDuration() prefixes them with it rather than using them
// bare the way this file used to.
const KARAOKE_OWNER = window.KARAOKE_CONFIG ? window : window.parent;
const SONG_BASE = new URL('.', KARAOKE_OWNER.location.href).pathname;

// Filenames themselves are deliberately NOT part of KARAOKE_CONFIG --
// read straight off the song page's own <audio id="audio">/
// <audio id="vocalAudio"> elements (same reasoning as karaoke.js's own
// audio/vocalAudio lookup), available on KARAOKE_OWNER.document
// whether this script is running inside the song page itself or
// inside manage.html's iframe (same-origin access to window.parent).
function songAudioSrc(elementId) {
  return KARAOKE_OWNER.document.getElementById(elementId)?.getAttribute('src') || '';
}

// The original vocal stem (#vocalAudio's own src) gets a row here too --
// 'vocals', builtin:true, not deletable -- so manage.html can list and
// mute it exactly like any take, with the same persisted flag. What's
// NOT part of this contract is #muteVocal, index.html's own on-page
// control: that's a separate, in-session-only master toggle (see
// vocalsMasterMuted in index.html) that never reads or writes this
// row, and this row never drives it either -- two independent
// controls that both affect the same audio, not one shared flag
// wearing two faces (that way lay several very real bugs).
//
// A take's (and the original's) offset is only meaningful against the
// song's total duration, and that total IS shared, read-only context
// both sides need: index.html already has it (it has the actual
// <audio> element), but manage.html is a separate page/iframe with no
// access to that -- getTotalDuration() below is the one shared way to
// ask, instead of manage.html hardcoding the instrumental's filename
// itself and loading it independently.
window.KaraokeDB = (() => {
  const config = KARAOKE_OWNER.KARAOKE_CONFIG || {};
  // karaoke-<id>, not a single global name -- every song sharing this
  // same engine would otherwise collide in the SAME browser's own
  // IndexedDB, which is scoped per-origin, not per-page-path.
  const DB_NAME = `karaoke-${config.id || 'default'}`;
  const STORE = 'recordings';
  const INSTRUMENTAL_URL = SONG_BASE + songAudioSrc('audio');
  const VOCALS_ID = 'vocals';
  const VOCALS_URL = SONG_BASE + songAudioSrc('vocalAudio');
  // Must match config.vocalOffset (index.html's own inline config) --
  // both describe the same fixed asset, read from the same source now
  // rather than two independently hardcoded numbers that used to have
  // to be kept in sync by hand.
  const VOCALS_OFFSET = config.vocalOffset || 0;

  function getTotalDuration() {
    return new Promise(resolve => {
      const a = new Audio();
      a.preload = 'metadata';
      a.addEventListener('loadedmetadata', () => resolve(a.duration));
      a.addEventListener('error', () => resolve(0));
      a.src = INSTRUMENTAL_URL;
    });
  }

  let dbPromise = null;
  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  // manage.html's own reset button -- closes this page's own connection
  // first (an open connection blocks deleteDatabase() from ever firing)
  // and clears dbPromise so a later open() reopens a fresh, empty database
  // instead of returning the now-deleted one. Resolving on onblocked too,
  // not just onsuccess: index.html (the parent page, a separate document)
  // loads this same db.js and holds its OWN open connection manage.html
  // has no way to reach/close -- without this, the delete request just
  // sits blocked forever and the await above it never returns (confirmed
  // live: every call after it silently never ran). The reload that follows
  // this call closes that connection, letting the already-queued deletion
  // actually finish moments later -- we just don't wait around for it.
  async function deleteDatabase() {
    if (dbPromise) (await dbPromise).close();
    dbPromise = null;
    return new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onblocked = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function store(mode) {
    const db = await open();
    return db.transaction(STORE, mode).objectStore(STORE);
  }

  function wrap(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function getAll() {
    return wrap(await (await store('readonly')).getAll());
  }

  async function put(record) {
    return wrap(await (await store('readwrite')).put(record));
  }

  async function remove(id) {
    return wrap(await (await store('readwrite')).delete(id));
  }

  // Creates the built-in row on whichever page touches the store
  // first; a no-op once it exists.
  async function ensureVocalsRow() {
    const all = await getAll();
    let row = all.find(r => r.id === VOCALS_ID);
    if (!row) {
      row = { id: VOCALS_ID, builtin: true, muted: false, offset: VOCALS_OFFSET, createdAt: 0 };
      await put(row);
    }
    return row;
  }

  return { SONG_BASE, VOCALS_ID, VOCALS_URL, VOCALS_OFFSET, INSTRUMENTAL_URL, getAll, put, remove, getTotalDuration, ensureVocalsRow, deleteDatabase };
})();
