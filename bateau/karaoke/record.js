// "Record yourself" feature -- entirely optional add-on, deliberately
// kept out of the main inline <script> in index.html. It talks to the
// page only through window.Karaoke (play/pause/on/addVocalTrack/...)
// and window.KaraokeDB (db.js) -- never by id into index.html's own
// elements or closures, except to find .play-container (to drop its
// own arm toggle into, stacked right above #playBtn -- same
// horizontal center, same size as the play/pause glyph itself, see
// .rec-arm-square's own CSS; the manage button is its own fixed edge
// handle instead, see .rec-manage-handle below, not here at all).
// That's what makes this droppable at zero cost: delete this file,
// db.js, record.css, manage.html and the handful of tags that
// reference them -- nothing else needs to change.
//
// This file does NOT draw anything -- index.html's own
// renderVocalWaveforms() is the one and only place any vocal track's
// waveform gets drawn, the original included. The only thing this
// file contributes per take is decoded peaks data, handed over via
// window.Karaoke.setVocalTrackWaveform(); index.html does the rest.
//
// index.html's own #muteVocal (a master toggle over every vocal
// track's audibility -- see vocalsMasterMuted there) is deliberately
// orthogonal to everything this file does, including the 'vocals' row
// in db.js: that row only ever reflects manage.html's own "Original" checkbox, read back here and applied via
// window.Karaoke.setVocalTrackMuted('vocals', ...) below. Muting the
// original on-page and muting it in manage.html are two independent
// controls that happen to both feed the same mix, never two views
// onto one shared flag -- that conflation was the source of several
// real bugs before this split existed.
//
// Deliberately NOT a record button: arming only requests the mic and
// lights the indicator. Capture itself starts the moment the page's
// own (single) play button actually starts playback, and ends the
// moment it pauses or the track ends -- window.Karaoke.on('play'/
// 'pause'/'ended') are the same native <audio> events regardless of
// who pressed play, so this never needs to press play itself.
(() => {
  'use strict';

  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder)) return;
  if (!window.Karaoke || !window.KaraokeDB) return;

  const playContainer = document.querySelector('.play-container');
  const playBtnEl = document.getElementById('playBtn');
  if (!playContainer || !playBtnEl) return;

  const armBtn = document.createElement('button');
  armBtn.className = 'rec-arm-btn';
  armBtn.type = 'button';
  armBtn.setAttribute('aria-pressed', 'false');
  armBtn.setAttribute('aria-label', 'Activer l’enregistrement pour la prochaine lecture');
  armBtn.title = 'Enregistrer ma voix à la prochaine lecture';
  armBtn.innerHTML = '<span class="rec-arm-square" aria-hidden="true"></span>';
  playContainer.insertBefore(armBtn, playBtnEl);

  // Chrome-tab juggling (named windows, window.open reuse, window.name
  // surviving navigation...) turned out to be more trouble than it's
  // worth for what's really just "show the manager over this page."
  // A Bootstrap offcanvas + iframe sidesteps all of it: no tab identity
  // to track, no stale reference, no interaction with manage.html's own
  // "Retour au karaoké" link -- that link still works exactly as
  // before for anyone who opens manage.html directly/in its own tab,
  // which remains fully supported, just no longer this button's job.
  // Bootstrap itself is loaded by index.html, not here -- it's also
  // the only thing #reverbBtn's own menu runs on, so it's a hard
  // dependency of the core page now rather than something this
  // optional file injects (and used to, at a different, incompatible
  // major version -- two at once on one page was a real conflict, not
  // just redundant bytes).

  const manageOffcanvasEl = document.createElement('div');
  manageOffcanvasEl.className = 'offcanvas offcanvas-end rec-manage-offcanvas';
  manageOffcanvasEl.id = 'recManageOffcanvas';
  manageOffcanvasEl.tabIndex = -1;
  manageOffcanvasEl.setAttribute('aria-hidden', 'true');
  manageOffcanvasEl.setAttribute('aria-labelledby', 'recManageOffcanvasLabel');
  manageOffcanvasEl.setAttribute('data-bs-theme', 'dark'); // closer to this page's own ink/parchment look than Bootstrap's default light offcanvas
  manageOffcanvasEl.innerHTML = `
    <div class="offcanvas-header">
      <h5 class="offcanvas-title w-100" id="recManageOffcanvasLabel">Gérer mes enregistrements
        <a type="button" class="btn btn-outline-secondary float-end me-2" href="guide-enregistrement.html" target="guide-enregistrement" title="Guide : s'enregistrer" aria-label="Guide : s'enregistrer">?</a>
      </h5>
      <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Fermer"></button>
    </div>
    <div class="offcanvas-body p-0">
      <iframe class="rec-manage-iframe" title="Gérer mes enregistrements"></iframe>
    </div>
  `;
  document.body.appendChild(manageOffcanvasEl);
  const manageIframe = manageOffcanvasEl.querySelector('.rec-manage-iframe');
  // Loaded lazily on first open, not eagerly at page load -- manage.html
  // decodes every unmuted take's waveform on its own load, work worth
  // skipping entirely for a visit that never opens the manager. Once
  // loaded it stays loaded across repeated opens (the offcanvas only
  // hides it), so reopening doesn't lose whatever state manage.html
  // itself holds -- except when a new take was saved since the last
  // load, which it has no way of knowing about on its own (it only
  // reads storage once, at its own load time): manageNeedsReload, set
  // in onRecorderStopped, forces exactly that one case to reload instead.
  let manageNeedsReload = false;
  manageOffcanvasEl.addEventListener('show.bs.offcanvas', () => {
    if (!manageIframe.src) {
      manageIframe.src = 'manage.html';
    } else if (manageNeedsReload) {
      // Setting .src to the same string it already resolves to is a
      // no-op in every browser -- it has to see the URL actually
      // change to navigate again. .reload() doesn't have that problem,
      // and works here since manage.html is same-origin.
      manageIframe.contentWindow.location.reload();
    }
    manageNeedsReload = false;
  });

  // A plain edge tab, not a toolbar icon -- .rec-manage-handle itself
  // is full viewport height and transparent, fixed over everything
  // else (including the offcanvas/its backdrop, see its own CSS for
  // the z-index reasoning -- deliberately kept reachable while open,
  // rather than left to vanish under the panel it controls), but
  // pointer-events:none: it claims no real screen space of its own
  // (nothing to click except the button inside, which opts back in),
  // rather than reserving a visible strip the way a real sidebar rail
  // would. Both the chevron and the gear/chevron order flip to
  // reflect which way the offcanvas would move if clicked right now
  // ("‹⚙" closed -- reveal -- vs "⚙›" open -- hide), not a fixed glyph.
  const manageHandle = document.createElement('div');
  manageHandle.className = 'rec-manage-handle';

  const manageBtn = document.createElement('button');
  manageBtn.type = 'button';
  manageBtn.className = 'rec-manage-btn';
  manageBtn.title = 'Gérer mes enregistrements';
  manageBtn.setAttribute('aria-label', 'Gérer mes enregistrements');
  manageBtn.setAttribute('data-bs-toggle', 'offcanvas');
  manageBtn.setAttribute('data-bs-target', '#recManageOffcanvas');
  manageBtn.innerHTML = `
    <svg class="rec-manage-chevron" aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><use href="svg/icons.svg#chevron-left"></use></svg>
    <svg class="rec-manage-gear" aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><use href="svg/icons.svg#icon-gear"></use></svg>
  `;
  // Both from the shared svg/icons.svg sprite (see its own comment) --
  // not a copy: a <use> pointing at an external .svg file is shared by
  // every consumer, unlike the plain #id form (same-document only),
  // which is why index.html/manage.html/guide-enregistrement.html
  // don't carry their own inline symbol defs for any of this either.
  const manageChevronUse = manageBtn.querySelector('.rec-manage-chevron use');

  manageHandle.appendChild(manageBtn);
  document.body.appendChild(manageHandle);
  manageOffcanvasEl.addEventListener('shown.bs.offcanvas', () => {
    manageChevronUse.setAttribute('href', 'svg/icons.svg#chevron-right');
    manageBtn.classList.add('rec-manage-btn--open');
  });
  manageOffcanvasEl.addEventListener('hidden.bs.offcanvas', () => {
    manageChevronUse.setAttribute('href', 'svg/icons.svg#chevron-left');
    manageBtn.classList.remove('rec-manage-btn--open');
  });

  async function decodePeaks(blob, numBuckets) {
    const arrayBuffer = await blob.arrayBuffer();
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    let buffer;
    try {
      buffer = await ctx.decodeAudioData(arrayBuffer);
    } finally {
      ctx.close();
    }
    const data = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / numBuckets));
    const peaks = new Array(numBuckets);
    for (let b = 0; b < numBuckets; b++) {
      let min = 0, max = 0;
      const start = b * step;
      for (let i = 0; i < step; i++) {
        const v = data[start + i] || 0;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      peaks[b] = [min, max];
    }
    return { peaks, duration: buffer.duration };
  }

  function decodeAndSupplyWaveform(id, blob) {
    decodePeaks(blob, 200).then(({ peaks, duration }) => {
      window.Karaoke.setVocalTrackWaveform(id, { type: 'peaks', peaks, duration });
    });
  }

  // Independent on/off switches -- trimming and normalizing are two
  // separate concerns sharing one decode pass, not one feature, so
  // either can be tried/suspended without the other.
  const TRIM_ENABLED = true;
  // Re-enabled, but no longer by baking a gain into each take's own
  // stored file -- that was the problem: normalizing a take against
  // only its OWN level flattens its loudness relative to every OTHER
  // take, erasing a difference that might be entirely intentional.
  // Instead this file only ever MEASURES a take's RMS (below) and
  // hands it to addVocalTrack(); index.html is the one that turns a
  // whole set of takes' RMS values into a single shared gain -- see
  // recomputeNormalizeGain() there. Turning this off just means no
  // RMS is ever supplied, so that computation naturally no-ops.
  //
  // RMS, not peak: peak-matching only guarantees the single loudest
  // sample lines up, which says nothing about how loud everything else
  // sounds. A mastered instrumental (compressed/limited) has a small
  // gap between its peak and its average level; a raw, uncompressed
  // vocal take has a much bigger one -- matching peaks still left a
  // take sounding quieter overall, since most of it sits well under
  // that single loudest instant. Matching RMS instead -- the signal's
  // overall energy -- is what actually makes two takes feel equally
  // loud. The tradeoff: RMS-driven gain can push an occasional loud
  // moment past 0dBFS even when the average is right where it should
  // be, which is what the limiter in index.html's own per-track chain
  // (see addVocalTrack there) exists to catch.
  const NORMALIZE_ENABLED = true;

  // A fixed dB cutoff (tried at -50, then -40) kept failing because
  // the actual "silent" lead-in/tail doesn't sit at one predictable
  // absolute level take to take -- if anything is applying gain
  // control (the browser despite being asked not to, or the OS below
  // it, which this page can't reach or even detect), the room-noise
  // floor itself gets boosted, by a different amount each time.
  // Instead, this measures THIS recording's own quiet baseline -- a
  // low percentile of windowed RMS, robust against a few loud windows
  // (singing, the stop-button click) skewing it -- and sets the
  // cutoff relative to that, so it adapts to whatever gain reality
  // this particular take was captured under.
  const WINDOW_SECONDS = 0.02; // 20ms
  const NOISE_FLOOR_PERCENTILE = 0.15;
  const SILENCE_MARGIN = 3; // "silent" = within 3x the estimated floor
  const MIN_SILENCE_THRESHOLD = 0.003; // never more sensitive than ~-50dBFS
  const MAX_SILENCE_THRESHOLD = 0.15; // never so lax a uniformly-quiet take gets eaten whole

  // The RMS (root-mean-square) of a stretch of samples across every
  // channel at once -- one number standing in for "how loud this
  // sounds overall", as opposed to a single peak sample. Shared by
  // trimAndNormalize (a fresh take, over its own just-trimmed region)
  // and migrateRmsForRow (an existing stored take, over the whole
  // thing -- it was trimmed when it was first saved).
  function measureRms(channels, start, end) {
    let sumSquares = 0, count = 0;
    for (let c = 0; c < channels.length; c++) {
      for (let i = start; i < end; i++) {
        sumSquares += channels[c][i] * channels[c][i];
        count++;
      }
    }
    return Math.sqrt(sumSquares / Math.max(1, count));
  }

  // Runs right after a take is captured: trims leading/trailing
  // silence and measures what's left's RMS (never bakes a gain into
  // the file itself -- see NORMALIZE_ENABLED's own comment above for
  // why). Returns a new WAV blob (simplest way to hand back edited PCM
  // without a re-encoding library), how much was trimmed off the front
  // (callers must add it to the take's own offset, or playback will
  // drift out of sync with where it was really sung), and the
  // measured RMS (null if NORMALIZE_ENABLED is off).
  async function trimAndNormalize(blob) {
    const arrayBuffer = await blob.arrayBuffer();
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    let buffer;
    try {
      buffer = await ctx.decodeAudioData(arrayBuffer);
    } finally {
      ctx.close();
    }

    const channels = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
    const length = buffer.length;

    let start = 0;
    let end = length;
    if (TRIM_ENABLED) {
      const windowSize = Math.max(1, Math.round(buffer.sampleRate * WINDOW_SECONDS));
      const windowCount = Math.ceil(length / windowSize);
      const windowRms = new Array(windowCount);
      for (let w = 0; w < windowCount; w++) {
        const wStart = w * windowSize;
        const wEnd = Math.min(length, wStart + windowSize);
        let sumSquares = 0, count = 0;
        for (let c = 0; c < channels.length; c++) {
          for (let i = wStart; i < wEnd; i++) {
            sumSquares += channels[c][i] * channels[c][i];
            count++;
          }
        }
        windowRms[w] = Math.sqrt(sumSquares / Math.max(1, count));
      }
      const sortedRms = [...windowRms].sort((a, b) => a - b);
      const noiseFloor = sortedRms[Math.floor(sortedRms.length * NOISE_FLOOR_PERCENTILE)] || 0;
      const threshold = Math.min(MAX_SILENCE_THRESHOLD, Math.max(MIN_SILENCE_THRESHOLD, noiseFloor * SILENCE_MARGIN));

      let startWindow = 0;
      while (startWindow < windowCount && windowRms[startWindow] <= threshold) startWindow++;
      let endWindow = windowCount;
      while (endWindow > startWindow && windowRms[endWindow - 1] <= threshold) endWindow--;

      start = startWindow * windowSize;
      end = Math.min(length, endWindow * windowSize);
      // Nothing above the threshold anywhere (armed but never actually
      // sung into) -- keep the whole, silent clip rather than collapsing
      // it to zero length.
      if (start >= end) { start = 0; end = length; }
    }

    const rms = NORMALIZE_ENABLED ? measureRms(channels, start, end) : null;

    const trimmedLength = end - start;
    const wavBlob = encodeWav(channels, start, trimmedLength, buffer.sampleRate);
    return { blob: wavBlob, leadingTrimmedSeconds: start / buffer.sampleRate, rms };
  }

  function encodeWav(channels, start, length, sampleRate) {
    const numChannels = channels.length;
    const blockAlign = numChannels * 2; // 16-bit samples
    const dataSize = length * blockAlign;
    const arrayBuffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(arrayBuffer);

    const writeString = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < length; i++) {
      for (let c = 0; c < numChannels; c++) {
        const sample = Math.max(-1, Math.min(1, channels[c][start + i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }

  // Backfills rms for a take stored before this measurement existed
  // (or before NORMALIZE_ENABLED was ever true) -- no re-recording
  // needed, since the measurement only ever needs the take's own
  // already-stored, already-trimmed audio. Measured over the whole
  // blob (not re-trimmed): trimming already happened once, when this
  // row was first saved. Fire-and-forget from syncTracksFromStorage;
  // updates both the live track (so it counts toward
  // recomputeNormalizeGain right away) and the stored row (so this
  // never has to run again for the same take).
  async function migrateRmsForRow(row) {
    const arrayBuffer = await row.blob.arrayBuffer();
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    let buffer;
    try {
      buffer = await ctx.decodeAudioData(arrayBuffer);
    } finally {
      ctx.close();
    }
    const channels = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
    row.rms = measureRms(channels, 0, buffer.length);
    await KaraokeDB.put(row);
    window.Karaoke.addVocalTrack(row.id, { offset: row.offset, muted: row.muted, rms: row.rms });
  }

  // ---- loads the original's + saved takes' mute state (first run)
  // and reconciles mute/delete changes made in manage.html (every run
  // after) -- mute toggles and deletions there only ever touch
  // IndexedDB, never this page directly, so something here has to
  // re-read it. Re-running this on every page load would be enough on
  // its own (and still is, for manage.html opened in its own separate
  // tab), but the offcanvas never reloads this page at all, so without
  // this it would look like manage.html's mute/delete simply doesn't
  // do anything. 'hidden.bs.offcanvas' -- closing the panel -- is the
  // natural point to call it again.
  //
  // setVocalTrackMuted('vocals', ...) below only ever reflects what
  // manage.html's own "Original" checkbox says -- it never
  // reads or writes #muteVocal's state, and #muteVocal never reads or
  // writes this row either (see vocalsMasterMuted in index.html, and
  // this row's own comment in db.js). Two independent controls. ----
  const knownTakeIds = new Set();
  const decodedTakeIds = new Set(); // which ids already got a setVocalTrackWaveform call

  async function syncTracksFromStorage() {
    const vocalsRow = await KaraokeDB.ensureVocalsRow();
    window.Karaoke.setVocalTrackMuted('vocals', vocalsRow.muted);

    const rows = await KaraokeDB.getAll();
    const currentIds = new Set();

    rows.filter(r => r.blob).forEach(r => {
      currentIds.add(r.id);
      if (!knownTakeIds.has(r.id)) {
        knownTakeIds.add(r.id);
        // r.rms is undefined for a take saved before this ever existed
        // (peak-based, or no measurement at all) -- addVocalTrack
        // treats a missing rms as "don't count this one", same as this
        // file passing none at all. migrateRmsForRow (below) backfills
        // it from the take's own already-stored, already-trimmed blob,
        // no re-recording needed.
        window.Karaoke.addVocalTrack(r.id, { url: URL.createObjectURL(r.blob), offset: r.offset, muted: r.muted, rms: r.rms });
        if (typeof r.rms !== 'number') migrateRmsForRow(r);
      } else {
        window.Karaoke.setVocalTrackMuted(r.id, r.muted);
      }

      // Decoding is real work, so it's deferred until a take is first
      // found both known-unmuted and undecoded, rather than done
      // eagerly for everything (including takes that stay muted).
      if (!r.muted && !decodedTakeIds.has(r.id)) {
        decodedTakeIds.add(r.id);
        decodeAndSupplyWaveform(r.id, r.blob);
      }
    });

    // Deletions made in manage.html.
    knownTakeIds.forEach(id => {
      if (currentIds.has(id)) return;
      knownTakeIds.delete(id);
      decodedTakeIds.delete(id);
      window.Karaoke.removeVocalTrack(id);
    });
  }

  syncTracksFromStorage();
  manageOffcanvasEl.addEventListener('hidden.bs.offcanvas', syncTracksFromStorage);

  let armed = false;
  let recording = false;
  let mediaStream = null;
  let recorder = null;
  let chunks = [];
  let takeStartTime = 0;

  function pickMimeType() {
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    for (const type of candidates) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(type)) return type;
    }
    return '';
  }

  async function arm() {
    try {
      // Plain {audio: true} lets the browser default to its own
      // voice-chat constraints -- echo cancellation, noise
      // suppression, auto gain -- all tuned for two-way VoIP, where
      // there's a speaker to cancel and a call to keep intelligible
      // over a bad connection. None of that applies to a single mic
      // recording a singer with nothing else playing back through it,
      // and in practice it's exactly what makes a take sound thin,
      // pumping, or muffled -- turning it off is the standard fix.
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      // These are a request, not a guarantee -- the browser (or the OS
      // below it, entirely outside what this page can reach) may still
      // apply its own gain control regardless. Logged so it's possible
      // to actually confirm, rather than guess, whether autoGainControl
      // really did end up off for this mic.
      const settings = mediaStream.getAudioTracks()[0]?.getSettings();
      if (settings) console.log('mic track settings:', settings);
    } catch (err) {
      return; // permission denied / no mic -- stays disarmed
    }
    armed = true;
    armBtn.setAttribute('aria-pressed', 'true');
  }

  function disarm() {
    // While a recording is still in flight, only ask the recorder to
    // stop -- recorder.stop() is asynchronous (it still has to flush/
    // encode the tail of the buffer), and releasing the raw mic track
    // in the same tick cuts the hardware feed before that finishes,
    // producing an abrupt discontinuity (an audible click/pop) right
    // at the cut point. onRecorderStopped() calls disarm() again once
    // the 'stop' event actually fires (unless it was a scrub, see its
    // own comment) -- recording is false by then, so this falls into
    // the else branch and releases the mic at a point that's
    // genuinely safe to.
    if (recording) {
      stopCapture();
    } else {
      if (mediaStream) mediaStream.getTracks().forEach(t => t.stop());
      mediaStream = null;
    }
    armed = false;
    armBtn.setAttribute('aria-pressed', 'false');
  }

  // index.html's own scrubStart/scrubEnd (dispatched on the same
  // <audio> window.Karaoke.on() listens on either way) bracket a
  // pause+resume pair that's expected to resume right away -- moving
  // the playhead, not actually stopping to do something else.
  // Distinguishing the two matters because the native 'pause' event
  // below looks identical regardless: without this, scrubbing during
  // a take would hit the exact same one-take-per-arm-cycle auto-
  // disarm (see onRecorderStopped()) that's there to stop a real
  // pause from silently starting another take later, dropping the
  // mic for the rest of the song over a single playhead nudge.
  let scrubbing = false;
  window.Karaoke.on('scrubStart', () => { scrubbing = true; });
  window.Karaoke.on('scrubEnd', () => { scrubbing = false; });

  // Captured at the moment recording actually stops, not read again
  // later inside onRecorderStopped() -- recorder.stop() is async, and
  // a quick scrub (a single click, not a drag) can easily run its own
  // beginScrub()/stepTo()/endScrub() start-to-finish, flipping
  // `scrubbing` back to false, before the recorder's own 'stop' event
  // ever fires.
  let stoppedForScrub = false;

  armBtn.addEventListener('click', () => { armed ? disarm() : arm(); });

  function startCapture() {
    const mimeType = pickMimeType();
    // Left unset, some browsers default a voice-oriented MediaRecorder
    // to a noticeably low bitrate -- 128kbps is comfortably
    // transparent for opus/aac at a voice/singing sample rate.
    const options = mimeType ? { mimeType, audioBitsPerSecond: 128000 } : { audioBitsPerSecond: 128000 };
    recorder = new MediaRecorder(mediaStream, options);
    chunks = [];
    recorder.addEventListener('dataavailable', e => { if (e.data && e.data.size) chunks.push(e.data); });
    recorder.addEventListener('stop', onRecorderStopped);
    takeStartTime = window.Karaoke.getCurrentTime();
    recorder.start();
    recording = true;
    armBtn.classList.add('rec-recording');
  }

  function stopCapture() {
    recording = false;
    armBtn.classList.remove('rec-recording');
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }

  // Always-on: gated by `armed`/`recording`, not added/removed per
  // take, since capture is now driven entirely by the page's own
  // playback lifecycle rather than by anything this file starts.
  window.Karaoke.on('play', () => { if (armed && !recording) startCapture(); });
  window.Karaoke.on('pause', () => {
    if (recording) {
      stoppedForScrub = scrubbing;
      stopCapture();
    }
  });
  window.Karaoke.on('ended', () => { if (recording) stopCapture(); });

  async function onRecorderStopped() {
    const mimeType = recorder.mimeType || 'audio/webm';
    const rawBlob = new Blob(chunks, { type: mimeType });
    chunks = [];
    if (rawBlob.size) {
      const { blob, leadingTrimmedSeconds, rms } = (TRIM_ENABLED || NORMALIZE_ENABLED)
        ? await trimAndNormalize(rawBlob).catch(() => ({ blob: rawBlob, leadingTrimmedSeconds: 0, rms: null }))
        : { blob: rawBlob, leadingTrimmedSeconds: 0, rms: null };
      const offset = takeStartTime + leadingTrimmedSeconds;
      const id = `rec-${Date.now()}`;
      const row = { id, builtin: false, blob, mimeType: blob.type, offset, muted: false, createdAt: Date.now(), rms };
      await KaraokeDB.put(row);
      knownTakeIds.add(id);
      decodedTakeIds.add(id);
      window.Karaoke.addVocalTrack(id, { url: URL.createObjectURL(blob), offset, muted: false, rms });
      decodeAndSupplyWaveform(id, blob);
      manageNeedsReload = true;
    }
    // One take per arm cycle -- avoids silently re-recording every
    // later play -- EXCEPT when this stop was just a scrub: playback
    // resuming right after is still the same singing attempt, not a
    // later, separate one, so staying armed lets the next 'play'
    // start a fresh take for the resumed segment instead of silently
    // dropping the mic for the rest of the song.
    if (!stoppedForScrub) disarm();
    stoppedForScrub = false;
  }
})();
