// Shared storage for recorded takes -- the one thing record.js
// (capture, on index.html) and manage.html (list/mute/delete) need to
// agree on. Neither owns this file; it's a small, explicit contract
// between the two, kept in IndexedDB since that's the only place a
// static site with no backend can durably hold Blobs.
//
// The original vocal stem (bateau_vocals.mp3) gets a row here too --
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
  const DB_NAME = 'karaoke-bateau';
  const STORE = 'recordings';
  const INSTRUMENTAL_URL = 'bateau_instrumental.mp3';
  const VOCALS_ID = 'vocals';
  const VOCALS_URL = 'bateau_vocals.mp3';
  // Must match VOCAL_OFFSET in index.html's own inline script -- both
  // describe the same fixed asset, duplicated because index.html and
  // manage.html are separate pages/windows with no shared JS state.
  const VOCALS_OFFSET = 17.9356 + 16.5089; // 34.4445 -- see index.html's own VOCAL_OFFSET comment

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
      row = { id: VOCALS_ID, builtin: true, muted: true, offset: VOCALS_OFFSET, createdAt: 0 };
      await put(row);
    }
    return row;
  }

  return { VOCALS_ID, VOCALS_URL, VOCALS_OFFSET, INSTRUMENTAL_URL, getAll, put, remove, getTotalDuration, ensureVocalsRow };
})();
