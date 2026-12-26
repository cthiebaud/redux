// "Record yourself" feature. Talks to the page only through window.Karaoke
// and window.KaraokeDB (db.js), plus #playContainer (where it drops its own
// arm button, gated below) and .readout-col in <footer> (where its manage
// button lives, always, just above the phase-table readout) -- the share
// button lives in manage.html instead, driven through window.KaraokeRecord
// (same-origin iframe, like window.parent.Karaoke). Dropping this file,
// db.js, record.css, manage.html and their tags removes the whole
// capability (manage button included) -- but as long as this file IS
// loaded, the manage button/offcanvas (viewing/managing ALREADY recorded
// takes) is always present; only the recording-specific half below
// (arm/capture/share, needing live mic access) is gated behind the
// RECORD_PREF_KEY preference (manage.html's own "Activer l'enregistrement"
// checkbox) -- see its own comment just below.
//
// This file does NOT draw anything -- index.html's renderVocalWaveforms()
// is the one place any vocal track's waveform gets drawn; this only hands
// over decoded peaks via window.Karaoke.setVocalTrackWaveform().
//
// index.html's own #muteVocal (vocalsMasterMuted) is orthogonal to
// everything here, including the 'vocals' row in db.js (manage.html's own
// "Original" checkbox, applied via setVocalTrackMuted('vocals', ...)) --
// two independent controls feeding the same mix, not two views of one flag.
//
// Deliberately NOT a record button: arming only requests the mic. Capture
// starts/stops with the page's own single play button, via window.Karaoke.on().
(() => {
  'use strict';

  if (!window.KaraokeDB) return;

  // Shared with manage.html's own checkbox -- that's the actual on/off
  // switch now. ?record=1/on/true/<non-zero number> or ?record=0/off/false,
  // if present, just WRITES that value into the persisted preference (so a
  // shareable link can still flip it) -- the gate further below always
  // reads the persisted value, never the param directly, so toggling the
  // checkbox has the exact same effect this param used to have alone.
  // Takes effect on this page's NEXT load, same as the param did before --
  // toggling the checkbox from the (already open, same-origin) offcanvas
  // doesn't retroactively add the arm button without a reload.
  const RECORD_PREF_KEY = 'recordingEnabled';
  const RECORD_PARAM = new URLSearchParams(location.search).get('record');
  if (RECORD_PARAM !== null) {
    const truthy = !['0', 'off', 'false'].includes(RECORD_PARAM) && Number(RECORD_PARAM) !== 0;
    localStorage.setItem(RECORD_PREF_KEY, truthy ? '1' : '0');
  }

  const SONG = window.KARAOKE_CONFIG || {};
  const ENGINE_BASE = '/karaoke/'; // this script's own install path, not the song page's
  const ICON_SPRITE = window.KARAOKE_ICON_SPRITE || 'icons.svg'; // single switch point lives in karaoke.js

  // ---- Manage button + offcanvas: ALWAYS present, independent of
  // ?record= -- viewing/deleting/muting already-recorded takes needs no
  // live mic access, so it isn't gated behind the same param as the
  // recording-specific half further below. ----

  // Bootstrap offcanvas + iframe, not window.open/named tabs: no tab
  // identity to track, and manage.html's own "Retour au karaoké" link
  // keeps working for anyone who opens it directly too.
  const manageOffcanvasEl = document.createElement('div');
  manageOffcanvasEl.className = 'offcanvas offcanvas-end rec-manage-offcanvas';
  manageOffcanvasEl.id = 'recManageOffcanvas';
  manageOffcanvasEl.tabIndex = -1;
  manageOffcanvasEl.setAttribute('aria-hidden', 'true');
  manageOffcanvasEl.setAttribute('aria-labelledby', 'recManageOffcanvasLabel');
  manageOffcanvasEl.innerHTML = `
    <div class="offcanvas-header">
      <h5 class="offcanvas-title w-100" id="recManageOffcanvasLabel">Réglages
        <a type="button" class="btn btn-outline-secondary float-end me-2" href="${ENGINE_BASE}guide-enregistrement.html" target="guide-enregistrement" title="Guide : s'enregistrer" aria-label="Guide : s'enregistrer">?</a>
      </h5>
      <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Fermer"></button>
    </div>
    <div class="offcanvas-body p-0">
      <iframe class="rec-manage-iframe" title="Réglages"></iframe>
    </div>
  `;
  document.body.appendChild(manageOffcanvasEl);
  const manageIframe = manageOffcanvasEl.querySelector('.rec-manage-iframe');
  // Loaded lazily on first open, stays loaded across repeated opens.
  // manageNeedsReload (set in onRecorderStopped) forces a reload only when
  // a new take was saved since the last load.
  let manageNeedsReload = false;
  manageOffcanvasEl.addEventListener('show.bs.offcanvas', () => {
    if (!manageIframe.src) {
      manageIframe.src = `${ENGINE_BASE}manage.html`;
    } else if (manageNeedsReload) {
      manageIframe.contentWindow.location.reload();
    }
    manageNeedsReload = false;
  });

  const manageBtn = document.createElement('button');
  manageBtn.id = 'recManageBtn';
  manageBtn.type = 'button';
  manageBtn.className = 'btn rec-manage-btn';
  manageBtn.title = 'Réglages';
  manageBtn.setAttribute('aria-label', 'Réglages');
  manageBtn.setAttribute('data-bs-toggle', 'offcanvas');
  manageBtn.setAttribute('data-bs-target', '#recManageOffcanvas');
  manageBtn.innerHTML = `
    <span class="rec-manage-icon-viewport">
      <span class="rec-manage-icon-group">
        <svg class="rec-manage-chevron rec-manage-chevron--left" aria-hidden="true" viewBox="0 0 16 16">
          <use href="${ENGINE_BASE}svg/${ICON_SPRITE}#chevron-left"></use>
        </svg>
        <svg class="rec-manage-icon" aria-hidden="true" viewBox="0 0 16 16">
          <use href="${ENGINE_BASE}svg/${ICON_SPRITE}#icon-gear"></use>
        </svg>
        <svg class="rec-manage-chevron rec-manage-chevron--right" aria-hidden="true" viewBox="0 0 16 16">
          <use href="${ENGINE_BASE}svg/${ICON_SPRITE}#chevron-right"></use>
        </svg>
      </span>
    </span>
  `;

  // Lives in <footer>'s .readout-col, not #playContainer -- inserted as
  // the FIRST child so it renders just above the phase-table readout
  // (that column's own flex-direction:column + justify-content:flex-end
  // packs the two together, both right-aligned -- see karaoke.css).
  const readoutCol = document.querySelector('.readout-col');
  readoutCol.insertBefore(manageBtn, readoutCol.firstChild);
  manageOffcanvasEl.addEventListener('shown.bs.offcanvas', () => {
    manageBtn.classList.add('rec-manage-btn--open');
  });
  manageOffcanvasEl.addEventListener('hidden.bs.offcanvas', () => {
    manageBtn.classList.remove('rec-manage-btn--open');
  });

  // Kept here, not in karaoke.js's global keyboard manager: this button
  // only exists when record.js is loaded at all. Always wired, regardless
  // of ?record=, matching the manage button's own always-present status.
  document.addEventListener('keydown', e => {
    if (e.code === 'KeyA') manageBtn.click();
  });

  // ---- Everything below this point is the recording-specific half of
  // the feature (arm/capture/share). Unlike the manage button/offcanvas
  // above, it stays conditional on RECORD_PREF_KEY (manage.html's own
  // checkbox) -- but that check is no longer a one-time gate here: this
  // whole half now ALWAYS initializes (functions/listeners only, no side
  // effects -- getUserMedia itself is only ever requested from arm(),
  // which nothing calls on its own), and #recArmBtn's own presence in the
  // DOM is what's toggled live instead, by applyArmVisibility() below.
  // That's what actually makes "disabled" mean anything: arm()/disarm()
  // are themselves only ever reachable by clicking (or KeyR-clicking) a
  // button that isn't there while disabled.
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder)) return;
  if (!window.Karaoke) return;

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
  armBtn.innerHTML = `<svg class="rec-arm-square" aria-hidden="true"><use href="${ENGINE_BASE}svg/${ICON_SPRITE}#icon-record"></use></svg>`;

  // Inserted/removed live, not just once at load -- manage.html's own
  // checkbox lives in a same-origin iframe, so writing RECORD_PREF_KEY
  // there fires a native 'storage' event on THIS window automatically
  // (storage events fire on every other same-origin browsing context,
  // never the one that made the write) -- no postMessage needed.
  function applyArmVisibility() {
    const enabled = localStorage.getItem(RECORD_PREF_KEY) === '1';
    if (enabled && !armBtn.isConnected) playContainer.insertBefore(armBtn, playBtnEl);
    else if (!enabled && armBtn.isConnected) armBtn.remove();
  }
  applyArmVisibility();
  window.addEventListener('storage', e => {
    if (e.key === RECORD_PREF_KEY) applyArmVisibility();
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

  const TRIM_ENABLED = true;
  // Only ever MEASURES a take's RMS -- index.html turns a whole set of
  // takes' RMS into one shared gain (recomputeNormalizeGain), so a quiet
  // take never gets baked-in gain that would flatten it relative to others.
  const NORMALIZE_ENABLED = true;

  // Silence threshold is relative to THIS take's own measured noise floor
  // (a low percentile of windowed RMS), not a fixed dB cutoff -- the
  // "silent" baseline varies take to take depending on gain control
  // upstream of this page, which it can't detect or reach.
  const WINDOW_SECONDS = 0.02; // 20ms
  const NOISE_FLOOR_PERCENTILE = 0.15;
  const SILENCE_MARGIN = 3; // "silent" = within 3x the estimated floor
  const MIN_SILENCE_THRESHOLD = 0.003; // never more sensitive than ~-50dBFS
  const MAX_SILENCE_THRESHOLD = 0.15; // never so lax a uniformly-quiet take gets eaten whole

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

  // Trims leading/trailing silence and measures the kept region's RMS
  // (never bakes a gain into the file -- see NORMALIZE_ENABLED). Returns a
  // new WAV blob, how much was trimmed off the front (callers must add it
  // to the take's own offset), and the measured RMS.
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
      if (start >= end) { start = 0; end = length; } // armed but never sung into -- keep the whole clip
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

  // Backfills rms for a take stored before this measurement existed --
  // measured over the whole (already-trimmed) stored blob, no re-recording
  // needed. Fire-and-forget from syncTracksFromStorage.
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

  // ---- shareBtn: mixes the instrumental with every unmuted take offline
  // (OfflineAudioContext), encodes to MP3 (lamejs), opens WhatsApp. Gain
  // math duplicates index.html's own applyBalance()/recomputeNormalizeGain()
  // -- can't call into them, those close over that file's own private state. ----
  const PREF_PREFIX = `karaoke-${SONG.id || 'default'}:`; // must match karaoke.js's own PREF_PREFIX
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

  // lamejs wants fixed-size blocks, not a whole buffer at once -- which
  // also forces a periodic yield (setTimeout, not a microtask) so the
  // progress bar/Cancel can actually run during the slow part of the mixdown.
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

  // Renders instrumental + every unmuted take (read fresh from KaraokeDB)
  // through the same per-track dry+limiter+reverb-send chain index.html's
  // live graph uses.
  async function renderMixdown({ onProgress, isCancelled } = {}) {
    const allRows = await KaraokeDB.getAll();
    const takeRows = allRows.filter(r => r.id !== KaraokeDB.VOCALS_ID);
    const shareableRows = takeRows.filter(r => r.blob && !r.muted);
    if (!shareableRows.length) return null;

    // Fixed, not the system default: MP3 only supports 32/44.1/48kHz, and
    // ConvolverNode.buffer throws unless its buffer is already at the
    // context's exact rate (unlike AudioBufferSourceNode, which resamples).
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
        if (reverbSendGain) dryGain.connect(reverbSendGain); // tap dryGain, not source -- post balance/normalizeGain
        source.start(Math.max(0, row.offset));
      }

      onProgress?.(0.06);
      if (isCancelled?.()) return null;
      const rendered = await offlineCtx.startRendering();
      onProgress?.(0.08);
      if (isCancelled?.()) return null;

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

  // navigator.canShare({files}) says "could accept a file", not "will
  // WhatsApp be on the share sheet" -- true on desktop Chrome too, where
  // WhatsApp Desktop isn't registered on the OS share sheet at all. Mobile
  // only; desktop falls through to the wa.me+download flow below either way.
  function isLikelyMobile() {
    if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') return navigator.userAgentData.mobile;
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  // Three outcomes, not a boolean: a deliberate share-sheet cancel
  // (AbortError) must not silently fall through to opening wa.me.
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
    // English, not French -- whoever's singing may not read French, but
    // this line is read by Christophe.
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

  // Gate in front of startShareMixdown() (below) -- shown only when the
  // Original row is still audible, since the mixdown never includes it
  // (see refreshShareButtonState()'s own comment): without this, what
  // gets shared could silently mismatch what the user's currently
  // actually hearing. "Continuer sans le texte original" mutes it for
  // REAL (KaraokeDB + window.Karaoke.setVocalTrackMuted, the exact same
  // persistence manage.html's own mute toggle uses) -- not just for this
  // one shared file -- which is why it's offered as the primary action,
  // not a quiet default. Every string here is phrased to sidestep
  // tu/vous entirely (no second-person verb at all), not just to avoid
  // picking one.
  const shareConfirmModalEl = document.createElement('div');
  shareConfirmModalEl.className = 'modal rec-share-confirm-modal';
  shareConfirmModalEl.id = 'recShareConfirmModal';
  shareConfirmModalEl.tabIndex = -1;
  shareConfirmModalEl.setAttribute('aria-hidden', 'true');
  shareConfirmModalEl.setAttribute('aria-labelledby', 'recShareConfirmModalTitle');
  shareConfirmModalEl.innerHTML = `
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title" id="recShareConfirmModalTitle">Texte original dans le mix</h5>
        </div>
        <div class="modal-body">
          <p>Le mix contient le texte original. Est-ce intentionnel ?</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Annuler</button>
          <button type="button" class="btn btn-outline-secondary" id="recShareConfirmContinue" data-bs-dismiss="modal">Continuer avec le texte original</button>
          <button type="button" class="btn btn-primary" id="recShareConfirmMuteAndContinue" data-bs-dismiss="modal">Continuer sans le texte original</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(shareConfirmModalEl);
  const shareConfirmModal = new bootstrap.Modal(shareConfirmModalEl);
  document.getElementById('recShareConfirmContinue').addEventListener('click', startShareMixdown);
  document.getElementById('recShareConfirmMuteAndContinue').addEventListener('click', async () => {
    const rows = await KaraokeDB.getAll();
    const vocalsRow = rows.find(r => r.id === KaraokeDB.VOCALS_ID);
    if (vocalsRow) {
      vocalsRow.muted = true;
      await KaraokeDB.put(vocalsRow);
      window.Karaoke.setVocalTrackMuted(vocalsRow.id, true);
      // manage.html's own mute toggle for this row (if the offcanvas
      // happens to be open right now) would otherwise show stale
      // (unmuted) state until its next fresh load.
      if (manageIframe.src) manageIframe.contentWindow.location.reload();
    }
    startShareMixdown();
  });

  // The actual entry point (exposed via window.KaraokeRecord, below, and
  // the KeyS shortcut) -- gates on the Original row's mute state before
  // handing off to startShareMixdown().
  async function beginShareFlow() {
    const rows = await KaraokeDB.getAll();
    const vocalsRow = rows.find(r => r.id === KaraokeDB.VOCALS_ID);
    if (vocalsRow && !vocalsRow.muted) {
      shareConfirmModal.show();
      return;
    }
    startShareMixdown();
  }

  // Cancel (close button/backdrop/Escape, all funneling through
  // 'hidden.bs.modal') actually stops the encode via isCancelled, not just
  // hides the dialog over still-running work.
  async function startShareMixdown() {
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
      if (result === 'aborted') { sendBtn.disabled = false; return; } // let them try again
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

  // manage.html owns the actual share button now (it's only shown there,
  // and only when there's at least one personal track) -- this is just the
  // shared title/enabled state it reads via window.KaraokeRecord, computed
  // the same way whether or not manage.html happens to be open right now.
  // Always enabled -- the Original-row-still-audible case is a confirm
  // dialog now (beginShareFlow(), above), not a disabled button; the
  // "nothing to share" case is handled by startShareMixdown() itself
  // (its own "Plus rien à partager" message), not by disabling here.
  let shareState = { disabled: false, title: 'Partager mon karaoké par WhatsApp' };

  async function refreshShareButtonState() {
    const rows = await KaraokeDB.getAll();
    const hasShareable = rows.some(r => r.id !== KaraokeDB.VOCALS_ID && r.blob && !r.muted);
    shareState = {
      disabled: false,
      title: hasShareable ? 'Partager mon karaoké par WhatsApp' : 'Enregistre au moins une prise pour pouvoir partager',
    };
    return shareState;
  }

  // Read by manage.html (same-origin iframe) to render/enable its own
  // share button and trigger the mixdown-and-send flow.
  window.KaraokeRecord = Object.freeze({
    beginShareFlow,
    refreshShareState: refreshShareButtonState,
  });

  // Loads original/takes' mute state on first run, and reconciles
  // mute/delete changes made in manage.html on 'hidden.bs.offcanvas' --
  // IndexedDB is the only thing the offcanvas ever touches directly.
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
        window.Karaoke.addVocalTrack(r.id, { url: URL.createObjectURL(r.blob), offset: r.offset, muted: r.muted, rms: r.rms });
        if (typeof r.rms !== 'number') migrateRmsForRow(r);
      } else {
        window.Karaoke.setVocalTrackMuted(r.id, r.muted);
      }

      if (!r.muted && !decodedTakeIds.has(r.id)) {
        decodedTakeIds.add(r.id);
        decodeAndSupplyWaveform(r.id, r.blob);
      }
    });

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
      // Voice-chat constraints (echo cancellation etc.) make a solo singer
      // sound thin/pumping/muffled -- turn them off.
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const settings = mediaStream.getAudioTracks()[0]?.getSettings();
      if (settings) console.log('mic track settings:', settings); // a request, not a guarantee -- logged to confirm
    } catch (err) {
      return; // permission denied / no mic -- stays disarmed
    }
    armed = true;
    armBtn.setAttribute('aria-pressed', 'true');
  }

  function disarm() {
    // Only ask the recorder to stop while recording -- releasing the mic
    // track in the same tick would cut the hardware feed before the
    // recorder's own tail finishes encoding (an audible click).
    // onRecorderStopped() calls disarm() again once 'stop' actually fires.
    if (recording) {
      stopCapture();
    } else {
      if (mediaStream) mediaStream.getTracks().forEach(t => t.stop());
      mediaStream = null;
    }
    armed = false;
    armBtn.setAttribute('aria-pressed', 'false');
  }

  // scrubStart/scrubEnd (index.html) distinguish a scrub-pause (expected to
  // resume right away) from a real pause -- without this, scrubbing during
  // a take would trigger the one-take-per-arm-cycle auto-disarm below.
  let scrubbing = false;
  window.Karaoke.on('scrubStart', () => { scrubbing = true; });
  window.Karaoke.on('scrubEnd', () => { scrubbing = false; });

  // Captured at the moment recording stops, not re-read later: a quick
  // scrub can flip `scrubbing` back to false before recorder.stop()'s own
  // async 'stop' event fires.
  let stoppedForScrub = false;

  armBtn.addEventListener('click', () => { armed ? disarm() : arm(); });

  function startCapture() {
    const mimeType = pickMimeType();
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
      refreshShareButtonState();
    }
    // One take per arm cycle, except when this stop was just a scrub --
    // playback resuming right after is the same singing attempt, not a
    // later, separate one.
    if (!stoppedForScrub) disarm();
    stoppedForScrub = false;
  }

  // Kept here, not in karaoke.js's global keyboard manager: these buttons
  // only exist when ?record= is enabled (KeyA/manageBtn's own shortcut is
  // registered separately, above, since that button is always present).
  document.addEventListener('keydown', e => {
    switch (e.code) {
      case 'KeyR': if (armBtn.isConnected) armBtn.click(); break;
      case 'KeyS': beginShareFlow(); break;
    }
  });
})();
