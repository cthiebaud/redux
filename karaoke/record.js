// "Record yourself" feature -- entirely optional add-on, deliberately
// kept out of the main inline <script> in index.html. It talks to the
// page only through window.Karaoke (play/pause/on/addVocalTrack/...)
// and window.KaraokeDB (db.js) -- never by id into index.html's own
// elements or closures, except to find #playContainer (index.html's
// own id -- not a handle of this file's own) and drop its own
// arm/manage/share trio into it, stacked below #playBtn -- same
// horizontal center, same size as the play/pause glyph itself, see
// .rec-arm-square's own CSS. That's what makes this droppable at zero cost: delete this
// file, db.js, record.css, manage.html and the handful of tags that
// reference them -- nothing else needs to change.
//
// Part of the shared /karaoke/ engine now, not copied per song -- ENGINE_BASE
// below is the one place that knows this file's own install path, so
// every reference to another engine file (manage.html, the icon
// sprite, the reverb IRs) goes through it rather than a bare relative
// path, which would otherwise resolve against whatever SONG's page
// happens to have loaded this script, not this file's own location.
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

  const SONG = window.KARAOKE_CONFIG || {}; // index.html's own inline
    // config -- always already set by the time this runs (loaded
    // after it, see index.html's own <script> order), the one place
    // this file reads anything content-specific from (the song's own
    // title, below -- nothing else here needs it).

  const ENGINE_BASE = '/karaoke/'; // absolute, not relative -- this
    // script's own install path, same regardless of which song's page
    // loaded it. manage.html lives here too now, but doesn't need this
    // page's own folder passed to it explicitly: same-origin iframes
    // can read window.parent.location/.KARAOKE_CONFIG directly, which
    // is exactly what its own script does instead.

  const playContainer = document.getElementById('playContainer');
  const playBtnEl = document.getElementById('playBtn');
  if (!playContainer || !playBtnEl) return;

  const armBtn = document.createElement('button');
  armBtn.id = 'recArmBtn';
  armBtn.className = 'btn rec-arm-btn';
  armBtn.type = 'button';
  armBtn.setAttribute('aria-pressed', 'false');
  armBtn.setAttribute('aria-label', 'Activer l’enregistrement pour la prochaine lecture');
  armBtn.title = 'Enregistrer ma voix à la prochaine lecture';
  armBtn.innerHTML = `<svg class="rec-arm-square" aria-hidden="true"><use href="${ENGINE_BASE}svg/icons.svg#icon-record"></use></svg>`;
  playContainer.insertBefore(armBtn, playBtnEl);

  // Same column as armBtn above (both centered by .play-container's
  // own CSS) and #playBtn, stacked right below it -- which, since
  // .play-row sits flush against <main>'s own bottom edge, lands this
  // just above <footer> (#muteInstrumental's row) for free, no
  // separate positioning of its own needed. Real title/aria-label/
  // enabled state set by refreshShareButtonState() further down, once
  // KaraokeDB is known rather than guessed at creation time.
  const shareBtn = document.createElement('button');
  shareBtn.id = 'recShareBtn';
  shareBtn.type = 'button';
  shareBtn.className = 'btn rec-share-btn';
  shareBtn.disabled = true;
  shareBtn.innerHTML = `<svg aria-hidden="true"><use href="${ENGINE_BASE}svg/icons.svg#icon-share"></use></svg>`;
  playContainer.appendChild(shareBtn);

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
  manageOffcanvasEl.className = 'offcanvas offcanvas-start rec-manage-offcanvas';
  manageOffcanvasEl.id = 'recManageOffcanvas';
  manageOffcanvasEl.tabIndex = -1;
  manageOffcanvasEl.setAttribute('aria-hidden', 'true');
  manageOffcanvasEl.setAttribute('aria-labelledby', 'recManageOffcanvasLabel');
  manageOffcanvasEl.innerHTML = `
    <div class="offcanvas-header">
      <h5 class="offcanvas-title w-100" id="recManageOffcanvasLabel">Gérer mes enregistrements
        <a type="button" class="btn btn-outline-secondary float-end me-2" href="${ENGINE_BASE}guide-enregistrement.html" target="guide-enregistrement" title="Guide : s'enregistrer" aria-label="Guide : s'enregistrer">?</a>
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
      manageIframe.src = `${ENGINE_BASE}manage.html`; // its own script
        // reads window.parent.KARAOKE_CONFIG/.location for everything
        // per-song it needs -- see manage.html's own top comment
    } else if (manageNeedsReload) {
      // Setting .src to the same string it already resolves to is a
      // no-op in every browser -- it has to see the URL actually
      // change to navigate again. .reload() doesn't have that problem,
      // and works here since manage.html is same-origin.
      manageIframe.contentWindow.location.reload();
    }
    manageNeedsReload = false;
  });

  // #playContainer -- same column as armBtn/shareBtn above (not
  // #iconRail, index.html's own OTHER .play-container instance, where
  // this used to live): the offcanvas now opens from the left
  // (offcanvas-start above, was offcanvas-end), matching the fact that
  // what opens it lives on the page's own left edge now too, not its
  // right -- #playContainer, appended last, stacks below shareBtn the
  // same way armBtn/shareBtn already stack below #playBtn (plain DOM
  // order inside its own flex-direction:column).
  //
  // The gear itself never moves -- three equal flex slots in
  // .rec-manage-icon-wrap (chevron-left/gear/chevron-right, all three
  // --rec-manage-glyph-sized, see its own CSS), always all three
  // reserving their own space whether or not a given chevron is
  // actually visible right now, with the gear in the fixed MIDDLE slot
  // -- which is also the wrap's own dead center, so it sits on the
  // exact same shared vertical centerline as .rec-arm-square/
  // #recShareBtn's own svg above it, in every state. A former version
  // instead slid a 3-glyph "‹⚙›" strip through a 2-glyph clipping
  // window to reveal whichever adjacent pair matched the open/closed
  // state -- which necessarily moved the GEAR too (left half of the
  // window at rest, right half once open), off that shared centerline
  // in one direction or the other depending on state. Reserving both
  // chevron slots at all times, even the hidden one, rather than
  // collapsing the wrap down to the gear alone, is also what gives
  // #recManageBtn's own box (and so its own :focus-visible outline,
  // see karaoke.css) a real, in-flow width spanning whichever chevron
  // is currently showing -- an earlier position:absolute version had
  // the same visible chevron, but outside the button's own actual box,
  // so neither its outline nor its own hit-testing ever reached it.
  // Only opacity (not layout) toggles which chevron actually shows --
  // see .rec-manage-btn--open's own CSS.
  const manageBtn = document.createElement('button');
  manageBtn.id = 'recManageBtn';
  manageBtn.type = 'button';
  manageBtn.className = 'btn rec-manage-btn';
  manageBtn.title = 'Gérer mes enregistrements';
  manageBtn.setAttribute('aria-label', 'Gérer mes enregistrements');
  manageBtn.setAttribute('data-bs-toggle', 'offcanvas');
  manageBtn.setAttribute('data-bs-target', '#recManageOffcanvas');
  manageBtn.innerHTML = `
    <span class="rec-manage-icon-wrap">
      <svg class="rec-manage-chevron rec-manage-chevron--left" aria-hidden="true" viewBox="0 0 16 16">
        <use href="${ENGINE_BASE}svg/icons.svg#chevron-left"></use>
      </svg>
      <svg class="rec-manage-icon" aria-hidden="true" viewBox="0 0 16 16">
        <use href="${ENGINE_BASE}svg/icons.svg#icon-gear"></use>
      </svg>
      <svg class="rec-manage-chevron rec-manage-chevron--right" aria-hidden="true" viewBox="0 0 16 16">
        <use href="${ENGINE_BASE}svg/icons.svg#chevron-right"></use>
      </svg>
    </span>
  `;

  playContainer.appendChild(manageBtn);
  manageOffcanvasEl.addEventListener('shown.bs.offcanvas', () => {
    manageBtn.classList.add('rec-manage-btn--open');
  });
  manageOffcanvasEl.addEventListener('hidden.bs.offcanvas', () => {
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

  // ---- shareBtn: mixes the instrumental with every currently
  // unmuted take, offline (OfflineAudioContext, not index.html's own
  // real-time graph -- nothing here can reach that, and it wouldn't
  // give an exportable file anyway), encodes the result as MP3
  // (lamejs, loaded alongside db.js/record.js -- see index.html's own
  // script tags), and opens a WhatsApp chat to send it. The gain math
  // below is a plain duplicate of index.html's own applyBalance()/
  // recomputeNormalizeGain() -- not a call into either: those close
  // over index.html's own vocalBalanceGain/vocalTracks, private to
  // that inline script, so this re-derives the same numbers from the
  // same localStorage keys/row fields instead, same reasoning as
  // decodePeaks above duplicating index.html's own bucketing. ----
  const PREF_PREFIX = `karaoke-${SONG.id || 'default'}:`; // must match
    // karaoke.js's own PREF_PREFIX -- same localStorage keys, read from
    // two different files
  const NONE_PRESET = '';
  const DEFAULT_REVERB_PRESET = 'Masonic Lodge';

  function readBalanceValue() {
    try {
      const v = Number(localStorage.getItem(PREF_PREFIX + 'balance'));
      return Number.isFinite(v) ? v : 50;
    } catch (err) {
      return 50;
    }
  }

  function readReverbPreset() {
    try {
      return localStorage.getItem(PREF_PREFIX + 'reverbPreset') ?? DEFAULT_REVERB_PRESET;
    } catch (err) {
      return DEFAULT_REVERB_PRESET;
    }
  }

  function floatTo16BitPCM(float32) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  // lamejs wants 16-bit PCM in fixed-size blocks, not a whole
  // AudioBuffer at once -- which also happens to be the hook this
  // needs anyway: encoding a multi-minute song is the slow part of
  // the whole mixdown (seconds, not the render's own sub-second
  // cost), so it has to yield periodically rather than run as one
  // long synchronous loop, or neither the progress bar nor a Cancel
  // click could ever get a chance to actually run while it's going.
  // setTimeout, not just awaiting a resolved promise: a microtask
  // yield never lets the browser repaint or dispatch a queued click
  // either, so it wouldn't actually fix either problem.
  async function encodeMp3(audioBuffer, { onProgress, isCancelled } = {}) {
    const stereo = audioBuffer.numberOfChannels > 1;
    const encoder = new lamejs.Mp3Encoder(stereo ? 2 : 1, audioBuffer.sampleRate, 128);
    const left = floatTo16BitPCM(audioBuffer.getChannelData(0));
    const right = stereo ? floatTo16BitPCM(audioBuffer.getChannelData(1)) : null;
    const blockSize = 1152;
    const yieldEveryBlocks = 50; // ~1.3s of audio per yield at 44100Hz
    const totalBlocks = Math.ceil(left.length / blockSize);
    const chunks = [];
    let block = 0;
    for (let i = 0; i < left.length; i += blockSize) {
      const l = left.subarray(i, i + blockSize);
      const buf = stereo
        ? encoder.encodeBuffer(l, right.subarray(i, i + blockSize))
        : encoder.encodeBuffer(l);
      if (buf.length) chunks.push(buf);
      block++;
      if (block % yieldEveryBlocks === 0) {
        onProgress?.(block / totalBlocks);
        await new Promise(resolve => setTimeout(resolve, 0));
        if (isCancelled?.()) return null;
      }
    }
    const tail = encoder.flush();
    if (tail.length) chunks.push(tail);
    onProgress?.(1);
    return new Blob(chunks, { type: 'audio/mpeg' });
  }

  // Renders the instrumental + every currently unmuted take (read
  // fresh from KaraokeDB, not cached -- this can run a while after
  // the button was clicked, by which point manage.html could have
  // changed things) through the same signal path index.html's own
  // live graph uses -- see addVocalTrack there for the per-take
  // dry+limiter+reverb-send chain this mirrors, and applyBalance()/
  // recomputeNormalizeGain() for the gain math. Returns null if
  // nothing currently qualifies, or if isCancelled() turns true
  // partway through -- the render itself (startRendering) is a
  // fraction of a second regardless of song length, so onProgress
  // only bothers covering decode (a fixed small slice) and the encode
  // that follows (the one part actually worth showing progress for --
  // see encodeMp3).
  async function renderMixdown({ onProgress, isCancelled } = {}) {
    const allRows = await KaraokeDB.getAll();
    const takeRows = allRows.filter(r => r.id !== KaraokeDB.VOCALS_ID);
    const shareableRows = takeRows.filter(r => r.blob && !r.muted);
    if (!shareableRows.length) return null;

    // Fixed, not left at the hardware/system default: MP3 doesn't
    // support 96kHz as an input rate (32000/44100/48000 only, and
    // decodeAudioData resamples to whatever rate its OWN context was
    // created at, which can silently be 96kHz on a system whose
    // current audio device reports that). Decoding at this rate from
    // the very start, rather than resampling afterwards, also
    // sidesteps a second, stricter problem: ConvolverNode.buffer
    // (unlike AudioBufferSourceNode.buffer, which resamples on
    // mismatch automatically) throws NotSupportedError if its buffer
    // isn't ALREADY at the exact rate of the context it's used in.
    const RENDER_SAMPLE_RATE = 44100;
    const decodeCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: RENDER_SAMPLE_RATE });
    try {
      const instrumentalBuffer = await fetch(KaraokeDB.INSTRUMENTAL_URL)
        .then(r => r.arrayBuffer())
        .then(data => decodeCtx.decodeAudioData(data));
      onProgress?.(0.03);
      if (isCancelled?.()) return null;

      const balanceValue = readBalanceValue();
      const t = balanceValue / 100;
      const eased = Math.acos(1 - 2 * t) / Math.PI;
      const angle = eased * (Math.PI / 2);
      const instrumentalGain = Math.sin(angle);
      const vocalGain = Math.cos(angle);

      const channels = [];
      for (let c = 0; c < instrumentalBuffer.numberOfChannels; c++) channels.push(instrumentalBuffer.getChannelData(c));
      let sumSquares = 0, count = 0;
      for (const data of channels) {
        for (let i = 0; i < data.length; i++) { sumSquares += data[i] * data[i]; count++; }
      }
      const targetRms = Math.sqrt(sumSquares / count);
      // Every known take counts toward maxRms, muted or not -- same as
      // index.html's own recomputeNormalizeGain(), which has no reason
      // to treat a merely-muted take's measured level any differently
      // than an audible one's.
      const maxRms = takeRows.reduce((max, r) => (typeof r.rms === 'number' && r.rms > max ? r.rms : max), 0);
      const normalizeGain = maxRms > 0 ? targetRms / maxRms : 1;

      const reverbPreset = readReverbPreset();
      const reverbEnabled = reverbPreset !== NONE_PRESET;
      const reverbBuffer = reverbEnabled
        ? await fetch(`${ENGINE_BASE}IMreverbs/${encodeURIComponent(reverbPreset)}.wav`)
            .then(r => r.arrayBuffer())
            .then(data => decodeCtx.decodeAudioData(data))
        : null;

      const renderLength = Math.ceil(instrumentalBuffer.duration * RENDER_SAMPLE_RATE);
      const offlineCtx = new OfflineAudioContext(2, renderLength, RENDER_SAMPLE_RATE);

      const instrumentalSource = offlineCtx.createBufferSource();
      instrumentalSource.buffer = instrumentalBuffer;
      const instrumentalGainNode = offlineCtx.createGain();
      instrumentalGainNode.gain.value = instrumentalGain;
      instrumentalSource.connect(instrumentalGainNode);
      instrumentalGainNode.connect(offlineCtx.destination);
      instrumentalSource.start(0);

      let reverbSendGain = null;
      if (reverbEnabled) {
        const convolver = offlineCtx.createConvolver();
        convolver.buffer = reverbBuffer;
        const reverbWetGain = offlineCtx.createGain();
        reverbWetGain.gain.value = 1;
        reverbSendGain = offlineCtx.createGain();
        reverbSendGain.gain.value = 1;
        reverbSendGain.connect(convolver);
        convolver.connect(reverbWetGain);
        reverbWetGain.connect(offlineCtx.destination);
      }

      for (const row of shareableRows) {
        const buffer = await decodeCtx.decodeAudioData(await row.blob.arrayBuffer());
        const source = offlineCtx.createBufferSource();
        source.buffer = buffer;
        const dryGain = offlineCtx.createGain();
        dryGain.gain.value = vocalGain * normalizeGain;
        const limiter = offlineCtx.createDynamicsCompressor();
        limiter.threshold.value = -1;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.1;
        source.connect(dryGain);
        dryGain.connect(limiter);
        limiter.connect(offlineCtx.destination);
        // Tap dryGain, not source -- see index.html's own
        // wireVocalTrackAudio comment: tapping before vocalGain/
        // normalizeGain are applied would leave the reverb at full
        // volume regardless of either.
        if (reverbSendGain) dryGain.connect(reverbSendGain);
        source.start(Math.max(0, row.offset));
      }

      onProgress?.(0.06);
      if (isCancelled?.()) return null;
      const rendered = await offlineCtx.startRendering();
      onProgress?.(0.08);
      if (isCancelled?.()) return null;

      // Encoding dominates the total time (seconds, vs. well under one
      // for everything above), so it gets nearly the whole bar --
      // rescaled into the 0.08..1 slice left for it here.
      return await encodeMp3(rendered, {
        onProgress: frac => onProgress?.(0.08 + frac * 0.92),
        isCancelled,
      });
    } finally {
      decodeCtx.close();
    }
  }

  function setShareProgress(fraction) {
    const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
    const bar = document.getElementById('recShareModalProgress');
    bar.style.width = pct + '%';
    bar.setAttribute('aria-valuenow', String(pct));
  }

  const WHATSAPP_PHONE = '393755042951'; // Christophe Thiebaud, +39 375 50 42 951

  // navigator.canShare({files}) answers "could this API accept a
  // file", not "will WhatsApp actually be among the targets it then
  // offers" -- true on desktop Chrome too, where the resulting share
  // sheet is the OS's own (AirDrop/Mail/Messages/...) and WhatsApp
  // Desktop isn't registered on it at all, confirmed live: it broke
  // the one thing this button promises ("send to WhatsApp") the
  // first time this ran without the mobile check below. On mobile,
  // where WhatsApp DOES reliably show up on the native share sheet
  // with the file already attached, this is worth keeping -- the
  // desktop fallback further down is identical either way, so gating
  // like this only ever adds a win, never a regression.
  function isLikelyMobile() {
    if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') return navigator.userAgentData.mobile;
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  // Hands the file straight to WhatsApp via the native share sheet on
  // mobile -- the one way to skip the manual download-then-attach
  // dance this feature otherwise can't avoid (wa.me never supports
  // attaching a file through its own link, on any platform). Three
  // distinct outcomes, not a boolean: a deliberate back-out of the
  // share sheet (AbortError) must NOT silently fall through to
  // opening wa.me behind the user's back the way "unsupported"
  // correctly does -- it should just hand control back to them.
  async function shareFileNatively(blob, filename) {
    if (!(isLikelyMobile() && navigator.canShare && navigator.share)) return 'unsupported';
    const file = new File([blob], filename, { type: 'audio/mpeg' });
    if (!navigator.canShare({ files: [file] })) return 'unsupported';
    try {
      await navigator.share({
        files: [file],
        title: `${SONG.title} — karaoké`,
        text: `Here's my karaoke recording of "${SONG.title}".`,
      });
      return 'shared';
    } catch (err) {
      return (err && err.name === 'AbortError') ? 'aborted' : 'unsupported';
    }
  }

  function openWhatsAppChat(blob, filename) {
    // English, not French like the rest of this page -- whoever's
    // singing may not read French, but this line is read by
    // Christophe instead. Plain text only: WhatsApp's own wa.me ->
    // api.whatsapp.com redirect was found (while testing this) to
    // mangle at least one emoji tried here into U+FFFD -- their bug,
    // confirmed by checking the pre-redirect wa.me request, which
    // already had it right.
    window.open(
      `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(
        `Here's my karaoke recording of "${SONG.title}" -- I just downloaded the audio file (${filename}), can you attach it here?`
      )}`,
      '_blank',
      'noopener'
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // A genuine bootstrap.Modal() instance, not a hand-rolled show/hide
  // -- unlike manage.html (CSS only, no JS bundle loaded there, which
  // is where this feature used to live), index.html already loads
  // Bootstrap's full bundle for #reverbBtn's own dropdown and the
  // manage offcanvas above, so there's no reason not to use the real
  // thing here too.
  const shareModalEl = document.createElement('div');
  shareModalEl.className = 'modal rec-share-modal';
  shareModalEl.id = 'recShareModal';
  shareModalEl.tabIndex = -1;
  shareModalEl.setAttribute('aria-hidden', 'true');
  shareModalEl.setAttribute('aria-labelledby', 'recShareModalTitle');
  shareModalEl.innerHTML = `
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title" id="recShareModalTitle">Vérifie avant d'envoyer</h5>
        </div>
        <div class="modal-body">
          <p id="recShareModalHint">Préparation du fichier audio…</p>
          <div class="progress" id="recShareModalProgressWrap">
            <div class="progress-bar" id="recShareModalProgress" role="progressbar" style="width: 0%" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100"></div>
          </div>
          <audio controls id="recShareModalAudio" class="rec-share-audio-pending w-100 mt-3"></audio>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="recShareModalCancel" data-bs-dismiss="modal">Annuler</button>
          <button type="button" class="btn btn-primary" id="recShareModalSend" disabled>Envoyer par WhatsApp</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(shareModalEl);
  const shareModal = new bootstrap.Modal(shareModalEl);

  // Opens the modal the instant shareBtn is clicked, then drives it
  // through two phases in place: a progress bar while renderMixdown()
  // runs, then (once there's a real file) the preview player + an
  // enabled Send. Cancel (like the modal's own close button, backdrop
  // click, or Escape -- all funnel through the one 'hidden.bs.modal'
  // event below) stays live the whole time and actually stops the
  // encode (see isCancelled, threaded through to encodeMp3's own
  // loop) rather than merely hiding the dialog on top of still-
  // running work.
  async function beginShareFlow() {
    const hint = document.getElementById('recShareModalHint');
    const progressWrap = document.getElementById('recShareModalProgressWrap');
    const audioEl = document.getElementById('recShareModalAudio');
    const sendBtn = document.getElementById('recShareModalSend');

    let cancelled = false;
    let blob = null;
    let blobUrl = null;
    const filename = `${SONG.id || 'karaoke'}-karaoke-${Date.now()}.mp3`;

    function onHidden() {
      cancelled = true;
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = null;
      sendBtn.removeEventListener('click', onSend);
      shareModalEl.removeEventListener('hidden.bs.modal', onHidden);
    }
    async function onSend() {
      sendBtn.disabled = true;
      const result = await shareFileNatively(blob, filename);
      if (result === 'shared') { shareModal.hide(); return; }
      if (result === 'aborted') { sendBtn.disabled = false; return; } // let them try again, don't force the fallback on them
      openWhatsAppChat(blob, filename);
      shareModal.hide();
    }

    shareModalEl.addEventListener('hidden.bs.modal', onHidden);
    sendBtn.addEventListener('click', onSend);

    hint.textContent = 'Préparation du fichier audio…';
    progressWrap.hidden = false;
    setShareProgress(0);
    audioEl.classList.add('rec-share-audio-pending');
    sendBtn.disabled = true;
    shareModal.show();

    try {
      blob = await renderMixdown({
        onProgress: setShareProgress,
        isCancelled: () => cancelled,
      });
      if (cancelled) return;
      if (!blob) {
        hint.textContent = 'Plus rien à partager : toutes les prises ont été coupées ou supprimées entre-temps.';
        progressWrap.hidden = true;
        return;
      }

      progressWrap.hidden = true;
      hint.textContent = "Voici exactement le fichier qui sera envoyé à Christophe par WhatsApp.";
      blobUrl = URL.createObjectURL(blob);
      audioEl.src = blobUrl;
      audioEl.classList.remove('rec-share-audio-pending');
      sendBtn.disabled = false;
    } catch (err) {
      if (cancelled) return;
      console.error('Échec du mixage pour le partage :', err);
      hint.textContent = 'Désolé, la préparation du fichier audio a échoué.';
      progressWrap.hidden = true;
    } finally {
      refreshShareButtonState();
    }
  }

  shareBtn.addEventListener('click', beginShareFlow);

  // The shared mixdown never includes the original vocal stem (see
  // renderMixdown) -- so if it's currently audible on the karaoke
  // page, the file this button would send is quieter/different from
  // what's actually being listened to right now. Rather than explain
  // that in a wall of text, the button stays disabled (with the
  // reason in its tooltip) until the Original row in "Gérer mes
  // enregistrements" is muted too -- whoever's sharing is led there
  // by the same mute toggle they already know, not a separate
  // control. Re-run from syncTracksFromStorage() below, the one place
  // that already re-reads KaraokeDB after anything manage.html did.
  async function refreshShareButtonState() {
    const rows = await KaraokeDB.getAll();
    const vocalsRow = rows.find(r => r.id === KaraokeDB.VOCALS_ID);
    const hasShareable = rows.some(r => r.id !== KaraokeDB.VOCALS_ID && r.blob && !r.muted);
    const originalAudible = vocalsRow ? !vocalsRow.muted : false;
    shareBtn.disabled = !hasShareable || originalAudible;
    shareBtn.title = originalAudible
      ? 'Coupe d’abord la voix originale dans « Gérer mes enregistrements » : le fichier partagé ne la contient jamais, pour correspondre exactement à ce que tu entends'
      : !hasShareable
        ? 'Enregistre au moins une prise pour pouvoir partager'
        : 'Partager mon karaoké par WhatsApp';
    shareBtn.setAttribute('aria-label', shareBtn.title);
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

    await refreshShareButtonState();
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
      // A fresh take is the other moment (besides syncTracksFromStorage,
      // which only runs at load and on offcanvas close) this button's
      // eligibility can change -- new, unmuted, not yet known to it.
      refreshShareButtonState();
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

  // ---- keyboard shortcuts for this file's own three controls, kept
  // here rather than in karaoke.js's own global keyboard manager:
  // armBtn/shareBtn/manageBtn only exist when record.js is actually
  // loaded (see this file's own top comment -- dropping it, db.js,
  // record.css and manage.html is meant to cost nothing elsewhere), so
  // this listener has to be equally droppable, not a dependency
  // karaoke.js would otherwise need to guard against. Each key just
  // forwards to the same click() already wired above -- armBtn's own
  // disabled state (no mic permission), shareBtn's own (nothing
  // shareable yet), and manageBtn's offcanvas toggle all apply exactly
  // as they would from an actual click, nothing duplicated here.
  document.addEventListener('keydown', e => {
    switch (e.code) {
      case 'KeyR': armBtn.click(); break;
      case 'KeyS': shareBtn.click(); break;
      case 'KeyA': manageBtn.click(); break;
    }
  });
})();
