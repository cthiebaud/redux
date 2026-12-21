// The shared karaoke engine's own script -- every song's own index.html
// loads this (see its own <head>/<script> tags) instead of carrying a
// copy of this JS itself. Reads window.KARAOKE_CONFIG (defined by the
// song's own inline <script>, before this loads) for everything content
// -- the lyric lines, the quatrain/phase structure, the song's own bar
// timing calibration, its vocal-stem offset, its own id (for a
// per-song localStorage prefix) and title (for the share feature, see
// record.js). Audio file paths are deliberately NOT part of that
// config: this reads them straight off the <audio id="audio">/
// <audio id="vocalAudio"> elements' own src, already in each song's
// markup for the browser to use anyway, rather than duplicating the
// same two filenames a second time in a config object.
const KARAOKE_CONFIG = window.KARAOKE_CONFIG || {};
const ENGINE_BASE = '/karaoke/'; // absolute, not relative -- this
  // script's own install path, same regardless of which song's page
  // loaded it (that page's own folder -- where this script's own
  // per-song asset references resolve, being plain JS, not this
  // stylesheet's own url()s -- is a different thing entirely, and
  // needs no equivalent constant: a plain relative string already
  // resolves correctly against the page, wherever this script itself
  // happens to be hosted).

  // .facet .text (the cylinder's own lyric display) is the only
  // consumer of 'Bodoni Moda' -- during the vamp (bars 1-8) that
  // element's text is always '', so the browser never actually needs
  // to render a glyph in it, meaning the font's own first real fetch
  // wouldn't happen until bar 9 (the first bar with real text) needs
  // it for the first time. Forcing that fetch here instead, at load
  // time, well before anyone can reach bar 9, avoids that one-time
  // network+parse cost landing audibly on the first sung line.
  document.fonts.load("500 48px 'Bodoni Moda'");

  // #themeToggleBtn -- window.KaraokeTheme itself (current()/system()/
  // toggle()) is defined in <head> (see its own comment there), long
  // before this button exists to wire a handler onto; this is just
  // that wiring. The icon shown is always the TARGET of a click, not
  // the current theme (a sun while dark -- click for light; a moon
  // while light -- click for dark) -- see icons.svg's own comment on
  // icon-sun/icon-moon. Resynced on every system-level change too
  // (mq's own 'change' here, a separate listener from <head>'s own --
  // both react to the same event, one setting data-bs-theme, this one
  // just redrawing the icon from current(), which already accounts for
  // whether a forced choice is masking that system change or not).
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  function updateThemeToggleIcon() {
    const dark = window.KaraokeTheme.current() === 'dark';
    const label = dark ? 'Passer en mode clair' : 'Passer en mode sombre';
    themeToggleBtn.querySelector('use').setAttribute('href', `${ENGINE_BASE}svg/icons.svg#icon-${dark ? 'sun' : 'moon'}`);
    themeToggleBtn.title = label;
    themeToggleBtn.setAttribute('aria-label', label);
  }
  updateThemeToggleIcon();
  themeToggleBtn.addEventListener('click', () => {
    window.KaraokeTheme.toggle();
    updateThemeToggleIcon();
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateThemeToggleIcon);

  // The 100 lines of lyric text, in order -- what each of the
  // cylinder's own facets actually display, one per bar/step (see
  // barInfo() below). Entirely this song's own content.
  const LINES = KARAOKE_CONFIG.lines || [];

  // KARAOKE_CONFIG.sections: [from, to, phase] triples, this song's own
  // quatrain->phase assignment (e.g. [1, 1, 'vamp'] -- quatrain 1 is
  // held/vamp) -- expanded here into a plain quatrain-number lookup,
  // the only form the rest of this file actually needs.
  const QUATRAIN_PHASE = {};
  (KARAOKE_CONFIG.sections || []).forEach(([from, to, phase]) => {
    for (let q = from; q <= to; q++) QUATRAIN_PHASE[q] = phase;
  });

  // The position readout (#phaseTable) is static markup -- a fixed
  // quatrain/verse/bar table -- updated in place by setting these two
  // cells' text, not by rebuilding any HTML. (It used to be a third,
  // Section, column too -- dropped as more puzzling than useful; the
  // phase/section itself still drives the body background and
  // timeline gradient colors, see phaseToVar's other call sites.)

  // The overall verse number, counting straight through the poem (not
  // reset per quatrain) -- quatrain 15's 4th verse is verse 60 (14 full
  // quatrains before it, times 4, plus 4).
  function verseNumber(info) {
    return (info.quatrain - 1) * 4 + info.verseInQuatrain;
  }

  function renderPhaseTable(info, bar) {
    quatrainCellEl.textContent = info.quatrain ? info.quatrain : '—';
    verseCellEl.textContent = info.quatrain ? verseNumber(info) : '—';
    barCellEl.textContent = (bar < 1 || bar > TOTAL_BARS) ? '—' : bar; // not a counted bar (see stepTo/NAV_MIN/MAX_BAR)
  }

  // This song's own bar grid -- see KARAOKE_CONFIG's own comment (in
  // the song's index.html) for what each one means.
  const INTRO_BARS = KARAOKE_CONFIG.introBars;
  const TEXT_START_BAR = KARAOKE_CONFIG.textStartBar;
  const OUTRO_START = TEXT_START_BAR + LINES.length;
  const TOTAL_BARS = OUTRO_START + 3;

  // Calibrated from the real file, not a theoretical bpm value -- see
  // KARAOKE_CONFIG.bar1Time/lastBarTime's own comment for how. Derived
  // from this song's own real TOTAL_BARS (not a hardcoded bar count),
  // so a different song's own different bar grid still computes the
  // right per-bar duration from the same two measured timestamps.
  const BAR1_TIME = KARAOKE_CONFIG.bar1Time;
  const SECONDS_PER_BAR = (KARAOKE_CONFIG.lastBarTime - BAR1_TIME) / (TOTAL_BARS - 1);

  function barStartTime(bar) {
    return BAR1_TIME + (bar - 1) * SECONDS_PER_BAR;
  }

  // ---- extending the bar grid into the pre-roll and outro tail, so
  // every reachable position -- however it's reached (dragging, nav
  // buttons, cylinder wheel/swipe, or just playing through) -- is one
  // bar-length step from the next, with only the very first and very
  // last (necessarily -- they're bounded by the audio itself, not by
  // this song's bar grid) possibly shorter. The grid formula above
  // already extends fine to bar numbers outside 1..TOTAL_BARS; these
  // just mark where it has to stop and hand off to the audio's own
  // t=0/t=duration instead of the next (nonexistent) full bar. ----

  // How far before bar 1 the grid still fits a full extra bar: with
  // this song's fixed BAR1_TIME/SECONDS_PER_BAR, barStartTime(0) is
  // ~2.78s -- always > 0 -- so there's always exactly one such bar, and
  // NAV_MIN (one more step back, forced to the true t=0) is constant.
  const NAV_MIN = -1;

  // The symmetric extent after TOTAL_BARS depends on audio.duration, so
  // it's computed once that's known (see updateBarRange()) -- these are
  // just its initial, pre-metadata fallback values (matching the old,
  // un-extended behavior until then).
  let MAX_BAR = TOTAL_BARS;
  let NAV_MAX = TOTAL_BARS;
  let HAS_END_BOUNDARY = false;

  function timeForBar(bar) {
    if (bar === NAV_MIN) return 0;
    if (HAS_END_BOUNDARY && bar === NAV_MAX) return audio.duration;
    return barStartTime(bar);
  }

  function barAtTime(t) {
    // Clamped at NAV_MIN, not NAV_MAX: the latter (like the old bar 0
    // before this grid extended past it) is a real, held state reached
    // only by crossing it, continuously, in time -- the 0->1 style
    // transition fires exactly when the audio reaches that real
    // timestamp, not whenever play() happened to be clicked. NAV_MAX
    // itself -- a single instant, not a span of time anything can be
    // "at" on the way past -- is never produced by this formula; reach
    // it explicitly instead (stepTo(NAV_MAX), or see seekFromClientX()).
    const bar = Math.floor((t - BAR1_TIME) / SECONDS_PER_BAR) + 1;
    return Math.max(NAV_MIN, Math.min(MAX_BAR, bar));
  }

  function barInfo(bar) {
    if (bar <= INTRO_BARS) return { phase: 'intro', text: '' };
    if (bar >= OUTRO_START) return { phase: 'outro', text: '' };
    // q1's vamp, before its own text starts.
    if (bar < TEXT_START_BAR) return { phase: 'vamp', text: '' };
    const lineIndex = bar - TEXT_START_BAR; // 0-based into LINES
    const quatrain = Math.floor(lineIndex / 4) + 1;
    const verseInQuatrain = (lineIndex % 4) + 1;
    return {
      phase: QUATRAIN_PHASE[quatrain],
      text: LINES[lineIndex],
      quatrain,
      verseInQuatrain,
    };
  }

  // ---- phase-table nav buttons: for each column, the bars are grouped
  // into contiguous runs sharing the same value ("segments") -- e.g. all
  // of quatrain 7's bars are one segment, all of Outro is one segment,
  // every single bar is (trivially) its own segment for the Bar column
  // itself. "Previous/next" for a column jumps to the START of the
  // segment before/after the one containing the current bar; falls back
  // to the very start/end of the audio once there's no such segment left
  // (see navTo()). Built once -- the phase/quatrain/verse structure is
  // static, not something that changes during playback. ----
  function buildSegments(keyOf) {
    const segments = [];
    let prevKey;
    for (let bar = 0; bar <= TOTAL_BARS; bar++) {
      const key = keyOf(bar);
      if (bar === 0 || key !== prevKey) segments.push({ key, start: bar });
      prevKey = key;
    }
    return segments;
  }

  const NAV_SEGMENTS = {
    quatrain: buildSegments(bar => barInfo(bar).quatrain ?? null),
    verse: buildSegments(bar => { const info = barInfo(bar); return info.quatrain ? verseNumber(info) : null; }),
    bar: buildSegments(bar => bar),
    // One segment per contiguous run of the same phase -- several
    // quatrains sharing one phase (KARAOKE_CONFIG.sections' own [from,
    // to, phase] triples) collapse into a single section here, unlike
    // the quatrain column above which stops at every quatrain boundary
    // regardless of phase. Used by the section nav shortcut (Cmd+
    // Left/Right) below, not by any on-screen button.
    section: buildSegments(bar => barInfo(bar).phase),
  };

  // Index (within `segments`) of the segment containing `bar` -- the
  // last one whose start isn't past it yet.
  function segmentIndexFor(segments, bar) {
    let idx = 0;
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].start <= bar) idx = i; else break;
    }
    return idx;
  }

  // The start bar of the segment one step before/after (dir = -1/+1)
  // the one `bar` is currently in, for the given column -- or null if
  // there isn't one (already in the first/last segment).
  function adjacentSegmentStart(col, bar, dir) {
    const segments = NAV_SEGMENTS[col];
    const idx = segmentIndexFor(segments, bar) + dir;
    return idx < 0 || idx >= segments.length ? null : segments[idx].start;
  }

  // ---- step model: one step per bar, PLUS one extra blank step
  // inserted between quatrains (an empty line / pause before each new
  // quatrain's first verse). The drum already turns through blank
  // steps during the intro (bars 1-8), so it lands q1's first verse
  // exactly on bar 9 with no special-casing needed. ----
  const STEPS = [];
  const BAR_TO_STEP = new Array(TOTAL_BARS + 1).fill(0);
  {
    let step = 0;
    for (let bar = 1; bar <= TOTAL_BARS; bar++) {
      const info = barInfo(bar);
      if (info.quatrain && info.verseInQuatrain === 1 && info.quatrain > 1) {
        STEPS.push({ text: null });
        step++;
      }
      BAR_TO_STEP[bar] = step;
      STEPS.push(info);
      step++;
    }
  }
  const TOTAL_STEPS = STEPS.length;

  // Generalizes BAR_TO_STEP[bar] (only ever populated for 1..TOTAL_BARS
  // above) down through bar 0 and the rest of the pre-roll, and up past
  // TOTAL_BARS through the outro tail (see NAV_MIN/MAX_BAR) -- each one
  // further past either end is just one more step, same direction
  // (updateCylinder() already renders any step outside [0, TOTAL_STEPS)
  // as a blank facet, which is exactly what bar 0 -- one step behind bar
  // 1 -- already relied on to make 0->1 an ordinary single-step
  // transition, not a special case).
  function stepForBar(bar) {
    if (bar < 1) return BAR_TO_STEP[1] - (1 - bar);
    if (bar > TOTAL_BARS) return BAR_TO_STEP[TOTAL_BARS] + (bar - TOTAL_BARS);
    return BAR_TO_STEP[bar];
  }

  const quatrainCellEl = document.getElementById('quatrainCell');
  const verseCellEl = document.getElementById('verseCell');
  const barCellEl = document.getElementById('barCell');
  const scrub = document.getElementById('scrub');
  const playBtn = document.getElementById('playBtn');
  const playBtnUse = playBtn.querySelector('use');
  const cylinderEl = document.getElementById('cylinder');

  scrub.min = NAV_MIN;
  scrub.max = TOTAL_BARS; // widened once the real extent is known, see updateBarRange()

  // ---- the N-sided (tunable) drum ----
  const N = 12;              // number of facets around the cylinder - tunable
  const UNIT = 360 / N;      // degrees between adjacent facets
  const HALF = N / 2;
  const PERSPECTIVE = 4200;  // keep in sync with the CSS `perspective` on main - large, to keep the inherent scale/shear side-effects of translateZ gentle
  document.documentElement.style.setProperty('--persp', PERSPECTIVE + 'px');

  // FACET_H (the vertical slot each facet occupies - i.e. the spacing
  // between consecutive verses) and RADIUS (the drum's apothem, derived
  // from it) both start as placeholders; updateCylinderGeometry() below
  // sets their real values before anything reads them.
  let FACET_H = 150;
  let RADIUS = FACET_H / (2 * Math.tan(Math.PI / N));
  const FACET_H_RATIO = 3.2; // facet slot height as a multiple of the computed font size

  // ---- uniform font size: computed from the longest of all 100 lines,
  // so every facet uses the exact same size (never per-line) - and FACET_H
  // with it, so the vertical rhythm between verses stays proportional to
  // that size instead of a fixed px value that only looked right at
  // whatever viewport width it was tuned against. ----
  function computeUniformFontSize() {
    // Step 1: how wide the single longest of the 100 lines renders at
    // an arbitrary reference size (100px) -- a plain flat measurement,
    // no 3D transform involved yet.
    const probe = document.createElement('div');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.whiteSpace = 'nowrap';
    probe.style.fontFamily = "'Bodoni Moda', Georgia, serif";
    probe.style.fontWeight = '500';
    probe.style.letterSpacing = '0.01em';
    probe.style.fontSize = '100px';
    document.body.appendChild(probe);
    let widestLineAt100px = 0;
    for (const line of LINES) {
      probe.textContent = line;
      widestLineAt100px = Math.max(widestLineAt100px, probe.scrollWidth);
    }
    document.body.removeChild(probe);

    // Step 2: how much room that longest line actually has to fit
    // into -- the viewport, minus .facet's own padding-left (reserved
    // for .play-container, see its CSS -- read back here rather than
    // recomputing that same formula a second time, so this stays
    // correct even if that CSS changes again later), minus a fixed
    // margin on the right so even the longest line doesn't touch
    // that edge either.
    const leftReservedForPlayButton = parseFloat(getComputedStyle(document.querySelector('.facet')).paddingLeft) || 0;
    const rightMargin = window.innerWidth * 0.09;
    const availableWidth = window.innerWidth - leftReservedForPlayButton - rightMargin;

    // Step 3: scale the 100px reference so the longest line fits
    // exactly that available width.
    const fontSizeBeforePerspective = 100 * (availableWidth / widestLineAt100px);

    // Step 4: the front-facing facet sits at translateZ(RADIUS), which
    // under `perspective` renders it ~frontScale times BIGGER than
    // the flat measurement above -- shrink the font by that same
    // factor up front, so it lands back on the size from step 3 once
    // that magnification applies, instead of overflowing past it.
    const frontScale = PERSPECTIVE / (PERSPECTIVE - RADIUS);
    return fontSizeBeforePerspective / frontScale;
  }

  // Font size and FACET_H/RADIUS are mutually dependent (font size is
  // compensated using RADIUS; FACET_H, and so RADIUS, should track font
  // size) - a couple of fixed-point passes converge it (PERSPECTIVE is
  // far bigger than RADIUS, so each pass only nudges the other slightly).
  function updateCylinderGeometry() {
    let size;
    for (let i = 0; i < 3; i++) {
      size = computeUniformFontSize();
      FACET_H = size * FACET_H_RATIO;
      RADIUS = FACET_H / (2 * Math.tan(Math.PI / N));
    }
    document.documentElement.style.setProperty('--uniform-size', size + 'px');
    facets.forEach(f => {
      f.el.style.height = FACET_H + 'px';
      f.el.style.marginTop = (-FACET_H / 2) + 'px';
    });
  }

  const facets = [];
  for (let slot = 0; slot < N; slot++) {
    const el = document.createElement('div');
    el.className = 'facet';
    const text = document.createElement('div');
    text.className = 'text';
    el.appendChild(text);
    cylinderEl.appendChild(el);
    facets.push({ slot, el, text, lastD: null });
  }

  let lastRenderedStep = null;

  // instant: a click/tap computes its target bar directly and should
  // land there with no animation at all, near or far -- unlike a
  // drag/swipe, which only ever moves the cylinder one step at a time
  // (see applyGestureDelta and seekFromClientX's own continuous
  // pointermove calls) and is left alone, animating exactly as before.
  // Forces every facet's transition off for this update the same way
  // an individual facet's own wrap-snap already does below, just
  // unconditionally rather than only for the facets that actually
  // wrapped.
  function updateCylinder(step, { instant = false } = {}) {
    const stepDelta = lastRenderedStep === null ? null : step - lastRenderedStep;
    facets.forEach((f) => {
      const raw = ((f.slot - step) % N + N) % N;
      const d = raw >= HALF ? raw - N : raw;
      // A facet only needs to snap (skip its animation) if it actually
      // crossed the back of the drum - i.e. the modular wrap kicked in.
      // Comparing plain, unwrapped arithmetic against the real (wrapped)
      // d tells them apart regardless of how big a step this is (1 unit
      // normally, 2 at a quatrain boundary, or an arbitrary scrub jump).
      const naiveD = (f.lastD === null || stepDelta === null) ? d : f.lastD - stepDelta;
      const wrapped = instant || f.lastD === null || naiveD !== d;
      const targetStep = step + d;
      const info = (targetStep >= 0 && targetStep < TOTAL_STEPS) ? STEPS[targetStep] : { text: null };
      const absD = Math.abs(d);

      if (wrapped) f.el.style.transition = 'none';
      // negative angle: rotation reads bottom-to-top (next verse rises
      // up from below into front; past verses continue rising above).
      f.el.style.transform = `rotateX(${-d * UNIT}deg) translateZ(${RADIUS}px)`;
      f.el.style.opacity = d === 0 ? 1 : Math.max(0, 1 - (absD / HALF) * 0.92);
      f.el.style.filter = d === 0 ? 'none' : `blur(${Math.min(absD * 1.1, 4.5)}px) brightness(${Math.max(1 - absD * 0.13, 0.3)})`;
      f.el.classList.toggle('is-front', d === 0);
      f.text.textContent = (info && info.text) || '';

      if (wrapped) {
        void f.el.offsetWidth; // force reflow before re-enabling transition
        requestAnimationFrame(() => { f.el.style.transition = ''; });
      }
      f.lastD = d;
    });
    lastRenderedStep = step;
  }

  let currentBar = 0;

  // Every phase (intro/vamp/sequence/climax/outro) has its own
  // same-named CSS custom property (see :root) -- intro/outro used to
  // both borrow --ink instead of having a color of their own, back
  // when neither was meant to tint anything (see .bg-tint's own
  // comment). Kept as the one named conversion point from here to
  // there, even though it's a plain pass-through now, rather than
  // inlining `var(--${phase})` at each call site -- if intro/outro
  // ever need to borrow a shared color again, this is the one place
  // that would change.
  function phaseToVar(phase) {
    return phase;
  }

  // instant: stepTo's own option, passed straight through to
  // updateCylinder -- see its own comment.
  function render(bar, { instant = false } = {}) {
    currentBar = bar;
    const info = barInfo(bar);
    document.getElementById('bgTint').style.backgroundColor = `var(--${phaseToVar(info.phase)})`;
    renderPhaseTable(info, bar);
    updateNavButtons();
    scrub.value = bar;

    // Crossing a quatrain boundary advances by 2 steps (the inserted
    // blank included) instead of 1 - a normal CSS transition already
    // covers that in the same duration as a single step, so it reads as
    // one bigger rotation, not two separate stops.
    updateCylinder(stepForBar(bar), { instant });
  }

  const audio = document.getElementById('audio');
  let playing = false;
  let followHandle = null;

  // ---- vocal tracks: one Map holds every sung layer -- the original
  // stem, seeded below at VOCAL_OFFSET, and, once an outside script
  // calls window.Karaoke.addVocalTrack() (see the API object near the
  // end of this file), any number of additional takes -- synced,
  // muted, and drawn by exactly the same code regardless of which.
  // The one place the original is special: deletable:false, enforced
  // in removeVocalTrack() below; every other property and behavior is
  // uniform. VOCAL_OFFSET itself is where the original (pre-trim) vocal
  // stem's own t=0 lines up against the instrumental's own timeline --
  // see KARAOKE_CONFIG.vocalOffset's own comment (in the song's
  // index.html) for how this song's own value was derived.
  const VOCAL_OFFSET = KARAOKE_CONFIG.vocalOffset || 0;
  const VOCAL_DRIFT_TOLERANCE = 0.15; // seconds; independent <audio> elements can drift
  const vocalAudio = document.getElementById('vocalAudio');
  const vocalWaveformMaskEl = document.getElementById('vocalWaveformMask');
  // Detached -- never appended anywhere, drawn into purely to build
  // #vocalWaveformMask's own mask-image (see renderVocalWaveforms()),
  // the same role waveform_vocal.png's own static file plays for
  // #instrumentalWaveformImg, just generated on the fly instead of
  // being a file on disk (an arbitrary number of tracks at arbitrary
  // offsets isn't something one static asset could represent). Drawing
  // code only ever paints alpha/coverage into this -- never a color --
  // so nothing here needs to know --voice-wave/-dim or the live theme
  // at all; that's CSS's job now, on the element actually shown.
  const vocalWaveformCanvas = document.createElement('canvas');
  vocalWaveformCanvas.width = 1200;
  vocalWaveformCanvas.height = 32;
  const vocalTracks = new Map(); // id -> { el, offset, muted, deletable, waveform }
  // muted:false here isn't "audible by default" -- it's "no per-track
  // mute of its own, ever" (nothing outside this page can address the
  // original by id to set one), left entirely to vocalsMasterMuted
  // below for its actual audibility.
  vocalTracks.set('vocals', { el: vocalAudio, offset: VOCAL_OFFSET, muted: false, deletable: false, waveform: null });

  const vocalWaveformImage = new Image();
  vocalWaveformImage.onload = () => {
    const t = vocalTracks.get('vocals');
    if (t) { t.waveform = { type: 'image', img: vocalWaveformImage }; renderVocalWaveforms(); }
  };
  vocalWaveformImage.src = 'waveform_vocal.png';

  // #instrumentalWaveformImg's own mask-image -- a fixed-convention
  // per-song filename, same role waveform_vocal.png's own src (just
  // above) plays for the vocal row -- set here, not in karaoke.css:
  // an external stylesheet's own url() resolves against ITS location
  // (this engine's own /karaoke/), not whichever song's page loads it,
  // but a plain string set from JS resolves against the PAGE instead,
  // same as vocalWaveformImage.src just above -- so this is the one
  // place that can use a bare relative filename and have it actually
  // reach each song's own copy of the file.
  const instrumentalMaskUrl = 'url(waveform_instrumental.png)';
  const instrumentalWaveformImgEl = document.getElementById('instrumentalWaveformImg');
  instrumentalWaveformImgEl.style.maskImage = instrumentalMaskUrl;
  instrumentalWaveformImgEl.style.webkitMaskImage = instrumentalMaskUrl;

  // Several of this page's own on-screen preferences -- the committed
  // reverb preset and #muteVocal, among others below -- persist across
  // a reload via localStorage,
  // through these two tiny helpers. Wrapped in try/catch since it can
  // throw in some private-browsing modes; if it does, the page still
  // works, just without remembering either. Deliberately NOT the
  // IndexedDB store from db.js -- that's the recordings contract
  // between record.js and manage.html, with no business holding
  // unrelated page preferences.
  const PREF_PREFIX = `karaoke-${KARAOKE_CONFIG.id || 'default'}:`; // same
    // id db.js's own DB_NAME uses -- keeps every song's own preferences
    // (and recordings) apart in the same browser's shared localStorage/
    // IndexedDB, which are scoped per-origin, not per-page-path.
  function readStoredBool(key, fallback) {
    try {
      const v = localStorage.getItem(PREF_PREFIX + key);
      return v === null ? fallback : v === 'true';
    } catch (err) {
      return fallback;
    }
  }
  function writeStoredBool(key, value) {
    try {
      localStorage.setItem(PREF_PREFIX + key, String(value));
    } catch (err) {
      // ignore -- the preference just won't survive a reload this time
    }
  }
  function readStoredNumber(key, fallback) {
    try {
      const v = localStorage.getItem(PREF_PREFIX + key);
      const n = v === null ? NaN : Number(v);
      return Number.isFinite(n) ? n : fallback;
    } catch (err) {
      return fallback;
    }
  }
  function writeStoredNumber(key, value) {
    try {
      localStorage.setItem(PREF_PREFIX + key, String(value));
    } catch (err) {
      // ignore -- the preference just won't survive a reload this time
    }
  }
  function readStoredString(key, fallback) {
    try {
      const v = localStorage.getItem(PREF_PREFIX + key);
      return v === null ? fallback : v;
    } catch (err) {
      return fallback;
    }
  }
  function writeStoredString(key, value) {
    try {
      localStorage.setItem(PREF_PREFIX + key, value);
    } catch (err) {
      // ignore -- the preference just won't survive a reload this time
    }
  }

  // #bgImageToggleBtn/#bgTintToggleBtn (index.html's own markup, right
  // after #themeToggleBtn in #iconRail) -- show/hide .bg-image (the
  // photo) and the tint system over it independently. Light mode only
  // for now: dark mode's own look isn't part of this pass. One shared
  // helper, not two near-duplicate wirings -- hide/show are plain
  // callbacks, not a single element + display toggle, since the two
  // buttons don't suppress their own target(s) the same way (see
  // bgTintToggleBtn's own call below). Same aria-pressed convention as
  // #muteVocal/#muteInstrumental (true means the suppressing action is
  // engaged, i.e. hidden here, muted there), and the same "label/icon
  // is always the TARGET of a click" convention #themeToggleBtn's own
  // comment explains -- unlike that button's own sun/moon pair, these
  // two don't swap icons on click (icon-image/icon-tint stay put;
  // aria-pressed is the only state signal, see these buttons' own CSS)
  // since there's no sensible "image, but hidden" or "rainbow, but
  // hidden" drawing to swap to. visible defaults to true (shown) -- the
  // behavior before either toggle existed, so a first visit with
  // nothing stored yet changes nothing.
  function wireVisibilityToggle(btnId, prefKey, hide, show, labelToHide, labelToShow) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    function apply(visible) {
      (visible ? show : hide)();
      btn.setAttribute('aria-pressed', String(!visible));
      const label = visible ? labelToHide : labelToShow;
      btn.title = label;
      btn.setAttribute('aria-label', label);
    }
    let visible = readStoredBool(prefKey, true);
    apply(visible);
    btn.addEventListener('click', () => {
      visible = !visible;
      writeStoredBool(prefKey, visible);
      apply(visible);
    });
  }
  const bgImageEl = document.querySelector('.bg-image');
  wireVisibilityToggle('bgImageToggleBtn', 'bgImageVisible',
    () => { bgImageEl.style.display = 'none'; },
    () => { bgImageEl.style.display = ''; },
    'Masquer l’image de fond', 'Afficher l’image de fond');

  // #timelineMap is part of the same tint system as #bgTint (same
  // mix-blend-mode:color + --tint-opacity technique, see its own CSS
  // comment) -- toggling "the tint" off has to suppress both, not just
  // #bgTint, or the section-color map would keep showing a tint this
  // button claims to have turned off. opacity:0, not display:none, on
  // #timelineMap specifically: unlike #bgTint (purely decorative,
  // pointer-events:none already), #timelineMap is still the
  // click/drag-to-seek control (cursor:pointer, touch-action:none, see
  // its own CSS) -- display:none would take that interaction away too,
  // which hiding its own tint was never meant to do.
  const bgTintEl = document.getElementById('bgTint');
  // Not a shared const: #timelineMap already has its own module-level
  // timelineMapEl further down (its click/drag-to-seek wiring) -- a
  // plain lookup inside each callback here instead of a second
  // same-named binding, which const wouldn't allow redeclaring anyway.
  wireVisibilityToggle('bgTintToggleBtn', 'bgTintVisible',
    () => { bgTintEl.style.display = 'none'; document.getElementById('timelineMap').style.opacity = '0'; },
    () => { bgTintEl.style.display = ''; document.getElementById('timelineMap').style.opacity = ''; },
    'Masquer la teinte', 'Afficher la teinte');

  // ---- reverb bus, shared by every sung track including the original
  // -- the original vocal stem's own reverb used to be baked into the
  // source recording itself, on at least one song this engine first
  // shipped with (bounced from a DAW vocal bus already carrying its
  // own convolution); routed through this exact same live send like
  // any other take instead, so the
  // #reverbBtn menu actually controls what's heard on it too instead
  // of a second, fixed reverb stacking underneath. One shared
  // convolver + send gain: #reverbBtn's menu (next to #muteVocal/
  // "Texte" -- it only ever applies to the sung tracks, so it lives
  // right where those are controlled, not floating somewhere
  // unconnected to them) flips the
  // send (and picks what feeds it) for every extra track at once, not
  // per track. The impulse response is a real recorded space, not a
  // generated noise burst -- one of IMreverbs/*.wav (Voxengo's free
  // IR library, see IMreverbs/license.txt -- "royalty-free for any
  // purpose, including commercial usage"), decoded once per menu
  // choice and reused by every track that ever connects to
  // reverbSendGain. ----
  const vocalAudioCtx = new (window.AudioContext || window.webkitAudioContext)();

  // Exactly the .wav basenames under IMreverbs/ and their durations
  // (read from each file's own header, once, offline) -- there's no
  // directory listing available to a static page, so this is a plain
  // duplicate of what's on disk rather than something read at runtime.
  // Sorted short to long: that order is the menu's own order too.
  const REVERB_PRESETS = [
    ['Direct Cabinet N1', 0.02], ['Direct Cabinet N2', 0.04],
    ['Direct Cabinet N4', 0.04], ['Direct Cabinet N3', 0.09],
    ['Deep Space', 0.16], ['Bottle Hall', 0.64], ['Small Drum Room', 0.76],
    ['Chateau de Logne, Outside', 0.88], ['Highly Damped Large Room', 0.95],
    ['Trig Room', 1.05], ['In The Silo Revised', 1.08],
    ['Small Prehistoric Cave', 1.10], ['Nice Drum Room', 1.12],
    ['Masonic Lodge', 1.21], ['Ruby Room', 1.26], ['Greek 7 Echo Hall', 1.27],
    ['Narrow Bumpy Space', 1.28], ['Block Inside', 1.42],
    ['Cement Blocks 1', 1.50], ['Rays', 1.99],
    ['French 18th Century Salon', 2.00], ['Five Columns', 2.01],
    ['Scala Milan Opera Hall', 2.01], ['Cement Blocks 2', 2.17],
    ['In The Silo', 2.59], ['Vocal Duo', 3.00], ['Musikvereinsaal', 3.00],
    ['On a Star', 3.50], ['Parking Garage', 3.73],
    ['Right Glass Triangle', 4.00], ['Conic Long Echo Hall', 4.00],
    ['Going Home', 4.00], ['Five Columns Long', 4.00],
    ['Derlon Sanctuary', 4.00], ['Large Bottle Hall', 4.00],
    ['Large Long Echo Hall', 4.00], ['Large Wide Echo Hall', 4.00],
    ['St Nicolaes Church', 7.99],
  ];
  const NONE_PRESET = ''; // the menu's own "Pas de réverb." item -- reverb off
  const DEFAULT_REVERB_PRESET = 'Masonic Lodge';

  const reverbConvolver = vocalAudioCtx.createConvolver();
  const reverbMenu = document.getElementById('reverbMenu');
  // Hover/focus on an item previews it live (including while playing --
  // that's the whole point, a quick A/B by ear) without touching the
  // actually-committed choice below; mouseenter/mouseleave don't
  // bubble, so these go on each button itself rather than one
  // delegated listener the way the click handler further down is.
  function addReverbMenuItem(value, label) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dropdown-item';
    btn.textContent = label;
    btn.dataset.reverb = value;
    btn.addEventListener('mouseenter', () => previewReverb(value));
    btn.addEventListener('focus', () => previewReverb(value));
    btn.addEventListener('mouseleave', endReverbPreview);
    btn.addEventListener('blur', endReverbPreview);
    li.appendChild(btn);
    reverbMenu.appendChild(li);
  }
  function addReverbMenuDivider() {
    const li = document.createElement('li');
    li.innerHTML = '<hr class="dropdown-divider">';
    reverbMenu.appendChild(li);
  }
  addReverbMenuItem(NONE_PRESET, 'Pas de réverb.');
  addReverbMenuDivider();
  for (const [name, duration] of REVERB_PRESETS) {
    addReverbMenuItem(name, `${name} — ${duration.toFixed(2).replace('.', ',')} s`);
  }

  const reverbBtn = document.getElementById('reverbBtn');
  const reverbSendGain = vocalAudioCtx.createGain();
  const reverbWetGain = vocalAudioCtx.createGain();
  reverbWetGain.gain.value = 1; // fixed mix level while engaged -- noticeable, not drowning
  reverbSendGain.connect(reverbConvolver);
  reverbConvolver.connect(reverbWetGain);
  reverbWetGain.connect(vocalAudioCtx.destination);

  // Shared by the original stem below and by addVocalTrack() further
  // down for every take after it -- dry (through a limiter) straight
  // to the destination, plus a send into reverbSendGain. Must run
  // exactly once per <audio> element (createMediaElementSource()
  // throws on a second call for the same one). The limiter only ever
  // does real work for a take whose normalizeGain pushed it toward
  // 0dBFS (see recomputeNormalizeGain) -- harmless, inaudible overhead
  // for the original, which never gets that gain.
  //
  // The send taps dryGain, not source directly -- dryGain is where
  // syncVocalTracks actually applies the balance slider/normalizeGain
  // (see its own gain = vocalBalanceGain * normalizeGain), so tapping
  // after it means the wet signal rides down with the dry one as
  // balance moves toward the music; tapping straight off source would
  // leave the reverb at full, un-attenuated volume even with the
  // vocal side of the balance all the way down.
  function wireVocalTrackAudio(el) {
    const source = vocalAudioCtx.createMediaElementSource(el);
    const dryGain = vocalAudioCtx.createGain();
    const limiter = vocalAudioCtx.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.1;
    source.connect(dryGain);
    dryGain.connect(limiter);
    limiter.connect(vocalAudioCtx.destination);
    dryGain.connect(reverbSendGain);
    return dryGain;
  }
  vocalTracks.get('vocals').dryGain = wireVocalTrackAudio(vocalAudio);

  // Decoded impulse responses, kept around once fetched -- a hover
  // preview that's already cached applies instantly (no network/decode
  // delay breaking the "quick A/B by ear" the whole feature is for),
  // and repeatedly previewing the same handful of candidates (the
  // realistic way anyone actually compares them) only ever pays the
  // fetch/decode cost once each.
  const reverbBufferCache = new Map();
  function getReverbBuffer(name) {
    if (reverbBufferCache.has(name)) return Promise.resolve(reverbBufferCache.get(name));
    return fetch(`${ENGINE_BASE}IMreverbs/${encodeURIComponent(name)}.wav`)
      .then(r => r.arrayBuffer())
      .then(data => vocalAudioCtx.decodeAudioData(data))
      .then(buffer => { reverbBufferCache.set(name, buffer); return buffer; });
  }

  // Drives the actual audio graph toward one preset -- NONE_PRESET just
  // cuts reverbSendGain (whatever's already in reverbConvolver.buffer,
  // if anything, is simply left unused), any preset name both opens
  // the send and decodes/applies that preset's impulse response.
  // Shared by committing a choice and merely previewing one -- it has
  // no opinion on which this call is, so it never touches .active or
  // localStorage itself (see commitReverbSelection for that). Guarded
  // by a token against a slow fetch from an already-abandoned preview
  // landing after a newer hover (or a commit) has moved on.
  let reverbGraphToken = 0;
  function applyReverbToGraph(name) {
    const enabled = name !== NONE_PRESET;
    reverbBtn.classList.toggle('reverb-off', !enabled);
    const now = vocalAudioCtx.currentTime;
    reverbSendGain.gain.cancelScheduledValues(now);
    reverbSendGain.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.03); // short ramp, avoids a click
    if (!enabled) return;
    const token = ++reverbGraphToken;
    getReverbBuffer(name).then(buffer => {
      if (token === reverbGraphToken) reverbConvolver.buffer = buffer;
    });
  }

  // The actually-selected preset -- what a hover preview reverts back
  // to once it ends, and the only thing ever persisted to localStorage.
  let committedReverbPreset = null;
  function commitReverbSelection(name) {
    applyReverbToGraph(name);
    for (const item of reverbMenu.querySelectorAll('.dropdown-item')) {
      const active = item.dataset.reverb === name;
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
    committedReverbPreset = name;
    writeStoredString('reverbPreset', name);
  }

  // No debounce here on purpose, after trying one: it gated the fetch
  // itself behind a delay meant to spare a fast sweep from firing a
  // fetch per item it merely passed over, but that meant every *first*
  // preview of a given preset was audible only once the pointer held
  // still past both that delay and the fetch/decode it then gated --
  // in practice, no noticeable preview at all. Nothing preloads the
  // other 37 presets to compensate, either: these files are small
  // (mostly well under a megabyte, same origin) and getReverbBuffer's
  // own cache already makes a repeat hover of anything instant, so
  // fetching only what's actually hovered, when it's hovered, is
  // enough without loading an asset nobody asked to hear yet.
  function previewReverb(name) {
    applyReverbToGraph(name);
  }
  function endReverbPreview() {
    applyReverbToGraph(committedReverbPreset);
  }

  // Delegated, not one listener per item -- 39 entries, one list,
  // reverbMenu never changes after the loop above so this never needs
  // rebinding. Bootstrap's own dropdown JS (data-bs-toggle="dropdown"
  // on #reverbBtn, in the markup) handles opening/closing/positioning
  // entirely on its own; this only reacts to the resulting click.
  // click does bubble (unlike the per-item mouseenter/focus above),
  // so this one stays delegated.
  reverbMenu.addEventListener('click', (e) => {
    const item = e.target.closest('.dropdown-item');
    if (item) commitReverbSelection(item.dataset.reverb);
  });
  commitReverbSelection(readStoredString('reverbPreset', DEFAULT_REVERB_PRESET));

  // #muteVocal's own state: a master switch over every vocal track at
  // once, original included -- orthogonal to any track's own t.muted
  // (which, for a track manage.html knows about, is that page's own
  // business entirely; the original's t.muted above is simply always
  // false, having no other source). Gates audio for every track
  // (OR'd with each one's own t.muted below) and dims the whole
  // waveform canvas, but never decides WHICH tracks get drawn into it
  // -- that's t.muted alone, in renderVocalWaveforms.
  let vocalsMasterMuted = true;

  // #balanceSlider's own output -- how much of the vocal group's own
  // volume survives, independent of any track's own mute or
  // vocalsMasterMuted (set in applyBalance() below, alongside
  // instrumentalBalanceGain for the symmetric instrumental side).
  let vocalBalanceGain = 1;

  // Normalizes a *set* of takes against each other, not any one take
  // against only itself: every non-original track gets the SAME gain,
  // derived from whichever one is loudest, so a take that's quieter on
  // purpose stays quieter relative to the others -- only the
  // collection's overall RMS gets brought to a consistent level.
  // Takes with no known rms (made before this measurement existed)
  // simply don't count toward that max -- migrateRmsForRow in record.js
  // backfills those in the background, each one triggering this again
  // via addVocalTrack once it resolves. Recomputed whenever the set
  // changes -- addVocalTrack/removeVocalTrack below -- or once
  // normalizeTargetRms itself finishes measuring (also below).
  //
  // RMS (the signal's overall energy), not peak: peak-matching only
  // guarantees the single loudest sample lines up, which says nothing
  // about how loud everything else sounds -- a mastered instrumental
  // (compressed/limited) has a small gap between its peak and its
  // average level, a raw vocal take has a much bigger one, so matching
  // peaks still left a take sounding quieter overall. No ceiling on
  // the resulting gain either (an earlier version capped it at +20dB,
  // specifically to avoid ever clipping) -- instead, the limiter in
  // each extra track's own chain (see addVocalTrack) catches whatever
  // the gain pushes past 0dBFS, which only an occasional loud moment
  // should ever actually hit if the RMS match itself is right.
  let normalizeTargetRms = 0.2; // a reasonable guess, used only until the real measurement below resolves
  fetch(audio.src) // the <audio> element's own (already-resolved,
    // absolute) src -- not a literal filename, which would just be
    // this song's own content duplicated a second time for no reason

    .then(r => r.arrayBuffer())
    .then(data => vocalAudioCtx.decodeAudioData(data))
    .then(buffer => {
      const channels = [];
      for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
      let sumSquares = 0, count = 0;
      for (const data of channels) {
        for (let i = 0; i < data.length; i++) { sumSquares += data[i] * data[i]; count++; }
      }
      normalizeTargetRms = Math.sqrt(sumSquares / count);
      recomputeNormalizeGain();
    });
  function recomputeNormalizeGain() {
    let maxRms = 0;
    vocalTracks.forEach((t, id) => {
      if (id === 'vocals' || typeof t.rms !== 'number') return;
      if (t.rms > maxRms) maxRms = t.rms;
    });
    const gain = maxRms > 0 ? normalizeTargetRms / maxRms : 1;
    vocalTracks.forEach((t, id) => {
      if (id === 'vocals') return;
      t.normalizeGain = gain;
    });
  }

  // The one function that keeps every vocal track -- the original
  // included -- positioned, playing or paused, and muted correctly,
  // in lockstep with the main audio element. This is the only call
  // play(), pause(), stepTo(), followAudio(), and seekTo() make for
  // vocal tracks, regardless of how many exist; there's no separate
  // per-track entry point for any of them to reach for instead.
  function syncVocalTracks(forceSeek) {
    vocalTracks.forEach(t => {
      const local = audio.currentTime - t.offset;
      const within = local >= 0 && local < (t.el.duration || Infinity);
      t.el.muted = t.muted || vocalsMasterMuted || !within;
      // t.dryGain, where it exists (every track but the original --
      // see addVocalTrack), is a real Web Audio GainNode: unlike
      // t.el.volume, which HTMLMediaElement caps at 1 regardless of
      // what's assigned, a GainNode's own gain has no such ceiling, so
      // this is the only lever that can actually amplify a take whose
      // raw RMS came out quiet -- normalizeGain can compute well
      // above 1 (recomputeNormalizeGain has no ceiling on it), and
      // routing it through .volume instead silently threw away
      // anything past unity. Every track (including the original, see
      // wireVocalTrackAudio) has a dryGain now, so the .volume branch
      // only remains as a defensive fallback.
      const gain = vocalBalanceGain * (t.normalizeGain ?? 1);
      if (t.dryGain) t.dryGain.gain.value = gain;
      else t.el.volume = Math.min(1, gain);
      if (!within) {
        if (!t.el.paused) t.el.pause();
        return;
      }
      if (!isScrubbing && (forceSeek || Math.abs(t.el.currentTime - local) > VOCAL_DRIFT_TOLERANCE)) {
        t.el.currentTime = local;
      }
      // .currentTime's own getter reflects the assignment above
      // immediately, but the browser's actual seek (locating/decoding
      // from the new position) is asynchronous -- .seeking stays true
      // until it genuinely finishes. Calling .play() while it's still
      // true doesn't error, but the track's own audible start winds up
      // delayed by however long that seek takes to settle, which can
      // be most of a bar for a track that's just been dragged/clicked
      // far across the song: the instrumental (played natively, no
      // seek of its own happening here) starts on time, this one
      // doesn't, and the two come in audibly out of sync. Waiting for
      // 'seeked' -- only once per track at a time, since followAudio
      // calls this every frame and would otherwise stack up a
      // redundant listener on each one while a single seek is still
      // settling -- calls .play() only once the position it reports
      // is also the position it's actually AT.
      if (playing && t.el.paused) {
        if (t.el.seeking) {
          if (!t.awaitingSeekToPlay) {
            t.awaitingSeekToPlay = true;
            t.el.addEventListener('seeked', () => {
              t.awaitingSeekToPlay = false;
              if (playing) t.el.play();
            }, { once: true });
          }
        } else {
          t.el.play();
        }
      }
      if (!playing && !t.el.paused) t.el.pause();
    });
  }

  // The one function that draws the vocal row's waveform -- every
  // track NOT individually muted (by whatever controls its own
  // t.muted -- manage.html, for a track it knows about) at its own
  // offset, as a fraction of the instrumental's total duration: the
  // image loaded above for the original, or whatever peaks data an
  // outside script supplied via setVocalTrackWaveform() for anything
  // else. Draws plain opaque shapes onto vocalWaveformCanvas (an
  // in-memory canvas, never shown itself -- see its own declaration) --
  // the actual fill color never matters here, only where each track
  // leaves the canvas transparent vs not, because the ONLY thing this
  // function's own output is used for is #vocalWaveformMask's own
  // mask-image, right at the end: a live CSS background-color shows
  // through wherever this left any alpha, so --voice-wave/-dim and the
  // current theme are its problem, not this function's. One real
  // consequence: waveform_vocal.png (the original's own image) has its
  // own baked-in color, same as waveform_instrumental.png (see
  // #instrumentalWaveformImg's own CSS) -- past versions of this
  // function had to actively discard it (a source-in composite step);
  // this one doesn't, since only that file's own alpha channel ever
  // reaches the mask, its RGB is simply never looked at.
  function renderVocalWaveforms() {
    const total = audio.duration;
    const ctx = vocalWaveformCanvas.getContext('2d');
    ctx.clearRect(0, 0, vocalWaveformCanvas.width, vocalWaveformCanvas.height);
    if (total) {
      vocalTracks.forEach(t => {
        if (t.muted || !t.waveform || !t.el.duration) return;
        const x0 = (t.offset / total) * vocalWaveformCanvas.width;
        const x1 = ((t.offset + t.el.duration) / total) * vocalWaveformCanvas.width;
        const w = Math.max(1, x1 - x0);
        ctx.globalAlpha = 0.55;
        if (t.waveform.type === 'image') {
          ctx.drawImage(t.waveform.img, x0, 0, w, vocalWaveformCanvas.height);
        } else if (t.waveform.type === 'peaks') {
          const peaks = t.waveform.peaks;
          const iw = Math.max(1, Math.round(w));
          const mid = vocalWaveformCanvas.height / 2;
          ctx.fillStyle = '#000'; // opaque -- any color works, see this
            // function's own top comment; black is as arbitrary as any other
          for (let i = 0; i < iw; i++) {
            const [min, max] = peaks[Math.min(peaks.length - 1, Math.floor((i / iw) * peaks.length))];
            const y1 = mid + min * mid;
            const y2 = mid + max * mid;
            ctx.fillRect(x0 + i, y1, 1, Math.max(1, y2 - y1));
          }
        }
        ctx.globalAlpha = 1;
      });
    }
    // toDataURL(), not a direct canvas-to-canvas/CSS link -- mask-image
    // needs a URL, and this (an in-memory, off-DOM canvas) has no src
    // of its own the way an <img> would. Cheap enough to redo on every
    // call (a 1200x32 PNG encode) -- this only ever runs on discrete
    // events (a track's waveform arriving, one added/removed/muted),
    // never per-frame.
    const maskUrl = `url(${vocalWaveformCanvas.toDataURL()})`;
    vocalWaveformMaskEl.style.maskImage = maskUrl;
    vocalWaveformMaskEl.style.webkitMaskImage = maskUrl;
  }

  // ---- mute buttons: a plain, independent on/off per track, not a
  // mutually-exclusive "solo" -- with only two tracks (instrumental,
  // and every vocal track together), solo's one real advantage (hear
  // just one of several in a single click) doesn't apply; independent
  // mutes reach every combination in at most two clicks anyway, and
  // have simpler, more predictable state (clicking one never silently
  // changes another). Initial state: instrumental audible, original
  // vocal muted. ----
  let instrumentalMuted = false;
  let instrumentalBalanceGain = 1; // #balanceSlider's own output -- see vocalBalanceGain's twin comment above, and applyBalance() below
  const muteInstrumentalBtn = document.getElementById('muteInstrumental');
  const muteVocalBtn = document.getElementById('muteVocal');

  // Speaker-on / speaker-muted icons (#icon-audible/#icon-muted in the
  // sprite up top) hint at the effect (what you will actually hear)
  // without spelling out "mute" redundantly alongside it.
  function applyInstrumentalMuteState() {
    audio.muted = instrumentalMuted;
    audio.volume = instrumentalBalanceGain;
    muteInstrumentalBtn.setAttribute('aria-pressed', String(instrumentalMuted));
    muteInstrumentalBtn.querySelector('.mute-icon use').setAttribute('href', instrumentalMuted ? `${ENGINE_BASE}svg/icons.svg#icon-muted` : `${ENGINE_BASE}svg/icons.svg#icon-audible`);
    muteInstrumentalBtn.classList.toggle('muted', instrumentalMuted);
    document.getElementById('instrumentalWaveformImg').classList.toggle('muted', instrumentalMuted);
  }

  // #balanceSlider's own handler -- the one function that sets both
  // sides' gains, via a constant-power curve (sin/cos: sin²+cos²=1,
  // so total power stays flat across the whole range) rather than a
  // plain linear split, which would otherwise dip a real -3dB in
  // total loudness exactly at the midpoint, where both tracks are
  // present at once. value: 0 (bottom) = all vocal, 100 (top) = all
  // instrumental, 50 = equal power either side.
  const balanceSlider = document.getElementById('balanceSlider');
  const instrumentalWaveformEl = document.getElementById('instrumentalWaveformImg').closest('.waveform');
  const vocalWaveformEl = vocalWaveformMaskEl.closest('.waveform');
  const BASE_WAVE_HEIGHT = 32; // px -- .waveform's own former fixed height
  function applyBalance(value) {
    const t = value / 100;
    // On :root, matching --play-y/--footer-height/--stage-offset's own
    // home (see updatePlayY()) rather than introducing a different
    // pattern just for this one -- read by .balance-thumb's own CSS.
    // Same t also drives the gains below, not a separate readout of
    // the slider's own value.
    document.documentElement.style.setProperty('--balance-t', t);
    // Equal-power again (angle = eased*pi/2; sin/cos) -- sin(angle)^2 +
    // cos(angle)^2 = 1 always, for ANY angle, so remapping *which*
    // angle a given slider position produces can't reintroduce the
    // linear version's -3dB midpoint dip no matter what the remap
    // looks like. That freedom is what eased below uses: plain
    // (angle = t*pi/2) has zero slope exactly at each extreme (that's
    // what flattened the back half of the travel, per the linear A/B
    // just before this); eased is its own arc-cosine inverse,
    // engineered so the slope is *infinite* at t=0 and t=1 instead and
    // passes through the same (0, 0.5, 1) points, so the middle is
    // unaffected and full strength on either side now arrives with the
    // fastest change of the whole travel instead of the slowest.
    const eased = Math.acos(1 - 2 * t) / Math.PI;
    const angle = eased * (Math.PI / 2);
    instrumentalBalanceGain = Math.sin(angle);
    vocalBalanceGain = Math.cos(angle);
    applyInstrumentalMuteState();
    syncVocalTracks(false);
    // Reinforces the same curve visually: gain 0 -> 0px, gain 1/sqrt(2)
    // (both tracks at equal power, i.e. the slider untouched) -> this
    // row's own normal 32px, gain 1 (this side alone) -> 32*sqrt(2)px.
    // Linear in gain because sqrt(2) is exactly the reciprocal of the
    // 1/sqrt(2) gain the equal-power midpoint already produces -- no
    // separate curve or arbitrary "swollen" ratio needed.
    instrumentalWaveformEl.style.setProperty('--wave-height', `${instrumentalBalanceGain * BASE_WAVE_HEIGHT * Math.SQRT2}px`);
    vocalWaveformEl.style.setProperty('--wave-height', `${vocalBalanceGain * BASE_WAVE_HEIGHT * Math.SQRT2}px`);
    // Same two gains, read by #instrumentalWaveformImg/#vocalWaveformMask's
    // own background-color (see either one's CSS) -- plain 0..1, not
    // the *Math.SQRT2 height already is, since color-mix()'s own
    // percentage argument is exactly the fraction of --music-wave/
    // --voice-wave wanted, no further scaling. Set on the SAME .waveform
    // container --wave-height already is (custom properties inherit),
    // not on #instrumentalWaveformImg/#vocalWaveformMask directly --
    // one setProperty each, like --wave-height's own.
    instrumentalWaveformEl.style.setProperty('--instrumental-gain', instrumentalBalanceGain);
    vocalWaveformEl.style.setProperty('--vocal-gain', vocalBalanceGain);
    writeStoredNumber('balance', value);
  }
  // A range input can't physically resist the cursor, so the "magnet"
  // is simulated instead: any raw drag position within this many steps
  // of center gets overridden back to exactly 50, both the applied
  // value and the thumb's own displayed position. Dragging slowly
  // through that zone keeps landing back on 50 every time, which reads
  // as the slider sticking at center, until the raw position finally
  // clears the zone and it releases to track the cursor again.
  const BALANCE_SNAP_RANGE = 4;
  balanceSlider.addEventListener('input', () => {
    let value = Number(balanceSlider.value);
    if (Math.abs(value - 50) <= BALANCE_SNAP_RANGE) {
      value = 50;
      balanceSlider.value = 50;
    }
    applyBalance(value);
  });

  // The one function that mutes/unmutes a specific vocal track by id
  // -- what manage.html's own mute toggles drive, directly (same-
  // origin iframe, see its own applyMuted()) rather than waiting for
  // record.js's syncTracksFromStorage() to notice on the next
  // offcanvas close. Works the same for 'vocals' as for any recorded
  // take -- t.muted is read generically in syncVocalTracks()/
  // renderVocalWaveforms() regardless of which track it belongs to --
  // orthogonal to vocalsMasterMuted (see setVocalsMasterMuted below),
  // which is index.html's own separate, all-tracks-at-once switch. No
  // storage/persistence involved on this page's part either way --
  // whatever adds a track (e.g. record.js, for recorded takes) or
  // manage.html (for 'vocals') manages its own persistence however it
  // likes; this page neither knows nor cares.
  function setVocalTrackMuted(id, muted) {
    const t = vocalTracks.get(id);
    if (!t) return;
    t.muted = muted;
    syncVocalTracks(false);
    renderVocalWaveforms();
  }

  // #muteVocal's own handler -- the one function that changes
  // vocalsMasterMuted, the master switch over every vocal track's
  // audibility (see its own declaration above) and over the whole
  // waveform's own dimming, uniformly, regardless of how many tracks
  // exist or what any one of them's own t.muted says.
  function setVocalsMasterMuted(muted) {
    vocalsMasterMuted = muted;
    muteVocalBtn.setAttribute('aria-pressed', String(muted));
    muteVocalBtn.querySelector('.mute-icon use').setAttribute('href', muted ? `${ENGINE_BASE}svg/icons.svg#icon-muted` : `${ENGINE_BASE}svg/icons.svg#icon-audible`);
    document.getElementById('vocalHeaderCell').classList.toggle('muted', muted);
    vocalWaveformMaskEl.classList.toggle('muted', muted); // swaps
      // --voice-wave for --voice-wave-dim (see its own CSS) -- live CSS
      // now, same as #instrumentalWaveformImg.muted, not something that
      // needs the SHAPE (renderVocalWaveforms()) redrawn to take effect:
      // muting never changes which tracks are in the mask, just the
      // color painted through it, which --wave-height (the balance
      // slider's own, separate effect) is untouched by either way.
    syncVocalTracks(false);
    writeStoredBool('vocalsMasterMuted', muted);
  }

  muteInstrumentalBtn.addEventListener('click', () => { instrumentalMuted = !instrumentalMuted; applyInstrumentalMuteState(); });
  muteVocalBtn.addEventListener('click', () => { setVocalsMasterMuted(!vocalsMasterMuted); });
  applyInstrumentalMuteState();
  setVocalsMasterMuted(readStoredBool('vocalsMasterMuted', true)); // true matches the markup's own default aria-pressed="true"
  balanceSlider.value = readStoredNumber('balance', 50); // 50 matches the markup's own default value="50"
  applyBalance(Number(balanceSlider.value));

  // ---- waveform layout: position the instrumental's waveform image
  // (always the one track, no multi-layer concept here) across the
  // full row; the vocal row's own waveform is renderVocalWaveforms()
  // above, covering every track at once. ----
  function layoutWaveforms() {
    const total = audio.duration;
    if (!total) return;
    // Individual properties, not .cssText -- that replaces the whole
    // inline style attribute, which would silently wipe out anything
    // else set on this same element (e.g. a display:none from an
    // outside script) the next time loadedmetadata fires.
    const instrumentalImg = document.getElementById('instrumentalWaveformImg').style;
    instrumentalImg.left = '0%';
    instrumentalImg.width = '100%';
  }
  audio.addEventListener('loadedmetadata', layoutWaveforms);
  audio.addEventListener('loadedmetadata', renderVocalWaveforms);
  vocalAudio.addEventListener('loadedmetadata', renderVocalWaveforms);
  audio.addEventListener('loadedmetadata', layoutTimelineMap);

  // Widens MAX_BAR/NAV_MAX/HAS_END_BOUNDARY (see their declarations)
  // once the real audio length is known: as many extra full-bar-length
  // steps as fit past TOTAL_BARS, plus one final short one (NAV_MAX) if
  // there's enough of a remainder left to be worth its own step.
  function updateBarRange() {
    if (!audio.duration) return;
    let bar = TOTAL_BARS;
    while (barStartTime(bar + 1) <= audio.duration) bar++;
    MAX_BAR = bar;
    HAS_END_BOUNDARY = (audio.duration - barStartTime(MAX_BAR)) > 0.05;
    NAV_MAX = HAS_END_BOUNDARY ? MAX_BAR + 1 : MAX_BAR;
    scrub.max = NAV_MAX;
  }
  audio.addEventListener('loadedmetadata', updateBarRange);

  const tracksEl = document.querySelector('.tracks');

  // Just the number .playhead's CSS (--pct, see its own margin-left)
  // and .bg-image's own object-position (--bg-pan-x, see its CSS) turn
  // into a position -- no geometry read here at all, unlike the former
  // pixel-measured --bg-pan/translateX this replaced: object-position
  // is already relative to whatever overflow object-fit:cover produces
  // (none, on a wide viewport; real left/right overflow, on a narrow
  // one), so this only ever has to say WHERE along that (0%..100%),
  // never how much of it there actually is. On :root, not .tracks (a
  // plain query away from .bg-image, a sibling of it, not an ancestor
  // -- custom properties only inherit down the tree they're set in).
  // 100% - progress, not progress directly, to keep the same right-
  // to-left sense the old pixel version had: progress 0 (song start)
  // shows this axis' own right edge, progress 1 (song end) its left.
  function updatePlayhead() {
    const progress = audio.duration ? audio.currentTime / audio.duration : 0;
    tracksEl.style.setProperty('--pct', progress);
    document.documentElement.style.setProperty('--bg-pan-x', `${(1 - progress) * 100}%`);
  }

  // ---- timeline map: a static, horizontal section map (one color per
  // phase, each spanning its own real time range) behind both waveform
  // rows -- unlike the page/body background, this doesn't change as
  // playback progresses; it shows the whole song's structure at a
  // glance. The trailing tail after the last bar inherits that bar's
  // (outro) phase, same as barInfo() already does for bar >= OUTRO_START. ----
  function buildTimelineGradient() {
    const total = audio.duration;
    if (!total) return null;
    const segments = [];
    let segStart = 0;
    let segPhase = phaseToVar(barInfo(0).phase);
    for (let bar = 1; bar <= TOTAL_BARS; bar++) {
      const t = barStartTime(bar);
      const phase = phaseToVar(barInfo(bar).phase);
      if (phase !== segPhase) {
        segments.push({ start: segStart, end: t, phase: segPhase });
        segStart = t;
        segPhase = phase;
      }
    }
    segments.push({ start: segStart, end: total, phase: segPhase });
    const stops = [];
    segments.forEach(seg => {
      const color = `var(--${seg.phase})`;
      stops.push(`${color} ${(seg.start / total * 100).toFixed(3)}%`, `${color} ${(seg.end / total * 100).toFixed(3)}%`);
    });
    return `linear-gradient(to right, ${stops.join(', ')})`;
  }

  // .readout (the quatrain/verse/bar table) lives in .tracks' own
  // grid by default -- a column of its own between the waveforms and
  // its own last column now (see .tracks .readout's own CSS) --
  // joining .title in <header> instead only on mobile portrait, the
  // one case narrow enough that .tracks can't spare it that column.
  // This only moves the one existing #phaseTable element back and
  // forth between <header> and .tracks as that media query starts/
  // stops matching -- not a toggle of anything else, and not a clone:
  // there's only ever one, so its own ids (#quatrainCell etc.) stay
  // meaningful wherever it currently lives.
  const MOBILE_PORTRAIT_QUERY = '(aspect-ratio <= 1) and (max-width: 480px)';
  function updateReadoutPlacement() {
    const readoutEl = document.querySelector('.readout');
    const headerEl = document.querySelector('header');
    const tracksEl = document.querySelector('.tracks');
    const inHeader = window.matchMedia(MOBILE_PORTRAIT_QUERY).matches;
    if (inHeader) {
      if (readoutEl.parentElement !== headerEl) {
        headerEl.appendChild(readoutEl);
      }
    } else if (readoutEl.parentElement !== tracksEl) {
      tracksEl.appendChild(readoutEl); // its own last column (see its
        // CSS's grid-column) regardless of DOM order -- this just needs
        // to land inside .tracks at all, same as .balance-slider-wrap
        // (dropped entirely -- every real part of that control lives on
        // #playhead now) used to be the insertBefore anchor for.
    }
  }

  function layoutTimelineMap() {
    const gradient = buildTimelineGradient();
    if (!gradient) return;
    document.getElementById('timelineMap').style.background = gradient;
  }

  // instant: a click/tap lands on its target bar in one jump
  // (unlike a drag/swipe, which only ever moves it one step at a time
  // -- see applyGestureDelta and seekFromClientX's own continuous
  // pointermove calls -- and is left alone, animating exactly as
  // before), so passing true here forces an instant snap instead.
  function stepTo(bar, { instant = false } = {}) {
    // NAV_MIN/NAV_MAX, not 0/TOTAL_BARS: the real bar grid (see
    // barStartTime()) now extends a bit past both ends -- one full bar
    // before bar 1 (always possible, see NAV_MIN) and as many as fit
    // between TOTAL_BARS and the audio's actual end (see MAX_BAR) --
    // so that every reachable position, including the two ends
    // themselves, is one ordinary step from the next, not some being
    // reachable only by playing through them (see timeForBar()).
    bar = Math.max(NAV_MIN, Math.min(NAV_MAX, bar));
    audio.currentTime = timeForBar(bar);
    render(bar, { instant });
    syncVocalTracks(true);
    updatePlayhead();
  }

  function followAudio() {
    const bar = barAtTime(audio.currentTime);
    if (bar !== currentBar) render(bar);
    syncVocalTracks(false);
    updatePlayhead();
    // Let the real file play all the way to its own natural end (there's
    // a trailing tail after bar 112 ends) - don't cut it off at the bar
    // grid's own math.
    if (audio.ended) {
      pause();
      return;
    }
    followHandle = requestAnimationFrame(followAudio);
  }

  function play() {
    playing = true;
    playBtnUse.setAttribute('href', `${ENGINE_BASE}svg/icons.svg#icon-pause`);
    playBtn.setAttribute('aria-label', 'Pause'); // same word in French
    // No special-casing needed: currentBar starts at 0 (a real, held
    // state through the pre-roll), so 0->1 is just an ordinary single
    // step, handled by followAudio exactly like every other transition,
    // firing at the real audio timestamp rather than at click-time.
    audio.play();
    // NOT forceSeek -- a paused <audio> element's own currentTime never
    // drifts (it isn't advancing), so whatever a preceding stepTo()/
    // beginScrub() already set it to (if anything moved the playhead
    // just before this) is still exactly right; the drift-tolerance
    // check already re-syncs it if it somehow isn't. Forcing a second,
    // redundant seek here used to re-trigger it RIGHT as play() fires --
    // on a quick scrub-then-release (beginScrub/seek/endScrub, all
    // within one gesture), that second seek lands before the first one
    // had settled, and the vocal track's own audible start ended up
    // delayed by a fixed amount (seek-settle time) relative to the
    // instrumental, which only ever has its own one real seek. Letting
    // enough time pass between seeking and pressing play separately
    // never showed this, which is what pointed here: same final
    // position either way, only the back-to-back double seek differed.
    syncVocalTracks(false);
    // A real click, so always a valid gesture to resume on -- browsers
    // create a new AudioContext suspended until one happens; harmless
    // to call again if it's already running.
    vocalAudioCtx.resume();
    followHandle = requestAnimationFrame(followAudio);
  }

  function pause() {
    playing = false;
    playBtnUse.setAttribute('href', `${ENGINE_BASE}svg/icons.svg#icon-play`);
    playBtn.setAttribute('aria-label', 'Lecture');
    audio.pause();
    syncVocalTracks(false); // playing is already false, so this is what actually pauses every vocal track
    cancelAnimationFrame(followHandle);
  }

  playBtn.addEventListener('click', () => { playing ? pause() : play(); });

  // ---- scrubbing the playhead (bar buttons, scrub bar, cylinder, and
  // waveform click/drag below) always pauses first, but should resume
  // playback afterward if it was playing before -- not on every
  // intermediate step during a drag (which would just stutter play/pause),
  // only once the whole gesture ends. beginScrub()/endScrub() bookend a
  // gesture; a discrete action (a button click, a single wheel tick) is
  // just both calls back to back.
  //
  // The scrubStart/scrubEnd events (dispatched on the same <audio>
  // window.Karaoke.on() already listens on) exist for exactly one
  // consumer: record.js, telling the difference between THIS pause
  // (a scrub, expected to resume right away) and a real one -- without
  // it, pause()'s own native 'pause' event looks identical either way,
  // and record.js's own one-take-per-arm-cycle auto-disarm (see its
  // own onRecorderStopped()) would silently drop the mic on every
  // single scrub during a take instead of just starting a fresh one
  // when playback resumes. ----
  let resumeAfterScrub = false;
  // A scrub pauses every vocal track for its own duration anyway (see
  // pause(), called below) -- nothing on it is ever audible mid-scrub,
  // so re-seeking it on every single intermediate stepTo() along the
  // way (a drag fires dozens of these) was pure waste: one seek, right
  // when the scrub actually ends and playback is about to matter, is
  // all this ever needed. syncVocalTracks reads this to skip its own
  // seek entirely while true; the ordinary drift check already does
  // the one real seek once this goes false again, whether that's
  // immediately (resuming right away) or whenever play() is next
  // pressed (no resume queued).
  let isScrubbing = false;
  function beginScrub() {
    isScrubbing = true;
    if (playing) resumeAfterScrub = true;
    audio.dispatchEvent(new Event('scrubStart'));
    pause();
  }
  function endScrub() {
    isScrubbing = false;
    audio.dispatchEvent(new Event('scrubEnd'));
    if (resumeAfterScrub) {
      resumeAfterScrub = false;
      play();
    }
  }

  // ---- phase-table nav buttons (see buildSegments()/NAV_SEGMENTS above) ----
  const navBtns = Array.from(document.querySelectorAll('.nav-btn'));
  function navTo(col, dir) {
    const target = adjacentSegmentStart(col, currentBar, dir);
    beginScrub();
    stepTo(target === null ? (dir < 0 ? NAV_MIN : NAV_MAX) : target);
    endScrub();
  }
  // Home/End below -- jumpTo() is just navTo()'s own beginScrub/stepTo/
  // endScrub bookending, without the segment lookup: there's no
  // "adjacent" to find, always NAV_MIN/NAV_MAX outright.
  function jumpTo(bar) {
    beginScrub();
    stepTo(bar);
    endScrub();
  }
  navBtns.forEach(btn => {
    btn.addEventListener('click', () => navTo(btn.dataset.col, Number(btn.dataset.dir)));
  });
  // Disabled only once truly at the start/end of the audio itself -- not
  // just whenever the column has no adjacent segment (e.g. ">" during
  // the Outro still jumps to the audio's actual end, and stays enabled
  // for as long as that hasn't happened yet).
  function updateNavButtons() {
    navBtns.forEach(btn => {
      btn.disabled = Number(btn.dataset.dir) < 0 ? currentBar === NAV_MIN : currentBar === NAV_MAX;
    });
  }

  // The native range input fires 'input' continuously while dragging its
  // thumb (pointer-tracked below) but also for a single keyboard press or
  // track click (no preceding pointerdown) -- scrubDragging tells the two
  // apart, so the keyboard/click case still gets its own begin+end pair.
  let scrubDragging = false;
  scrub.addEventListener('pointerdown', () => { scrubDragging = true; beginScrub(); });
  scrub.addEventListener('input', () => {
    if (!scrubDragging) beginScrub();
    stepTo(Number(scrub.value));
    if (!scrubDragging) endScrub();
  });
  scrub.addEventListener('pointerup', () => { scrubDragging = false; endScrub(); });
  scrub.addEventListener('pointercancel', () => { scrubDragging = false; endScrub(); });

  // ---- extra ways to move the playhead, alongside the bar controls
  // above (unchanged): the cylinder (swipe on touch, wheel elsewhere),
  // and the waveform container (click/drag anywhere in it). ----

  // Cylinder: accumulate raw gesture pixels and only actually step once
  // they cross a per-bar threshold, so a trackpad's stream of tiny wheel
  // events (or a slow swipe) doesn't fire a bar-step per event. The
  // threshold itself is much higher while playing: a stray wheel nudge
  // or brush of a touchscreen should not be able to interrupt the music
  // by accident. While paused there's nothing to interrupt, so it stays
  // low/sensitive -- that's also how someone would discover this gesture
  // exists in the first place.
  const mainEl = document.querySelector('main');
  const GESTURE_PX_PER_BAR_IDLE = 40;
  const GESTURE_PX_PER_BAR_PLAYING = 140;
  function gesturePxPerBar() {
    return playing ? GESTURE_PX_PER_BAR_PLAYING : GESTURE_PX_PER_BAR_IDLE;
  }
  let gestureAccum = 0;
  // Pausing for a gesture is itself deferred until the gesture actually
  // crosses the threshold below -- not on first touch/wheel-tick -- so a
  // sub-threshold nudge (the exact case the bigger playing-threshold is
  // for) doesn't even produce the brief pause/resume blip beginScrub()/
  // endScrub() cause, on top of not changing the bar.
  let gestureScrubStarted = false;
  function ensureGestureScrubStarted() {
    if (gestureScrubStarted) return;
    gestureScrubStarted = true;
    beginScrub();
  }
  function endGestureScrub() {
    if (!gestureScrubStarted) return;
    gestureScrubStarted = false;
    endScrub();
  }
  function applyGestureDelta(deltaPx) {
    gestureAccum += deltaPx;
    const threshold = gesturePxPerBar();
    while (Math.abs(gestureAccum) >= threshold) {
      ensureGestureScrubStarted();
      const step = gestureAccum > 0 ? 1 : -1;
      stepTo(currentBar + step);
      gestureAccum -= step * threshold;
    }
  }

  // A trackpad/wheel gesture is a burst of many events with no native
  // "end" event - debounce: end once no further event arrives for a
  // short while (whether that burst ever actually paused anything or not).
  let wheelEndTimer = null;
  mainEl.addEventListener('wheel', e => {
    e.preventDefault();
    clearTimeout(wheelEndTimer);
    applyGestureDelta(e.deltaY);
    wheelEndTimer = setTimeout(() => { wheelEndTimer = null; endGestureScrub(); }, 200);
  }, { passive: false });

  let swipeLastY = null;
  mainEl.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return; // touch swipe only; wheel covers mouse/trackpad
    swipeLastY = e.clientY;
    mainEl.setPointerCapture(e.pointerId);
    // No beginScrub() here -- see ensureGestureScrubStarted() above; a
    // brush of the screen that never crosses the step threshold should
    // leave playback alone entirely, not just leave the bar unchanged.
  });
  mainEl.addEventListener('pointermove', e => {
    if (swipeLastY === null) return;
    // Dragging UP feels like "pulling the drum forward" (same direction
    // as a wheel scroll down) - invert dy to match that convention.
    applyGestureDelta(-(e.clientY - swipeLastY));
    swipeLastY = e.clientY;
  });
  const endSwipe = () => {
    if (swipeLastY === null) return;
    swipeLastY = null;
    gestureAccum = 0;
    endGestureScrub();
  };
  mainEl.addEventListener('pointerup', endSwipe);
  mainEl.addEventListener('pointercancel', endSwipe);

  // Waveform container: click or drag anywhere in the shared timeline
  // map seeks to that position - one global target, not per-row (the
  // waveform images and playhead line are pointer-events:none so this
  // is the only thing that catches the click/drag).
  const timelineMapEl = document.getElementById('timelineMap');
  // instant: true for a plain click/tap (one discrete jump, snapped --
  // see stepTo's own option), false while actively dragging (left
  // alone, animating exactly as before).
  function seekFromClientX(clientX, instant = false) {
    const rect = timelineMapEl.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    // The right edge (frac 1) is special-cased straight to NAV_MAX:
    // barAtTime() can't ever produce it on its own (there's no amount of
    // time, however close to audio.duration, that's actually PAST it --
    // see its own comment), so without this a drag all the way to the
    // edge would still fall one (short) bar short of it.
    stepTo(frac >= 1 ? NAV_MAX : barAtTime(frac * audio.duration), { instant });
  }
  // Touch gets three distinct outcomes from the exact same
  // down/move/up sequence a mouse produces only one of, because touch
  // has no separate "click" vs "drag" signal the way a mouse does
  // (buttons held down vs not) -- the actual gesture only reveals
  // which one it was once it's over:
  //   - barely moved, released quickly -> a plain tap: seek straight
  //     there, same as a mouse click always has.
  //   - moved noticeably, released quickly -> a quick swipe: relative
  //     bar-stepping (applyGestureDelta, same mechanism as the
  //     cylinder's own vertical swipe and this element's own wheel
  //     handler above), not a seek to wherever it happened to end --
  //     a fast flick's release point doesn't mean much on its own.
  //   - still held past TIMELINE_SWIPE_MAX_MS -> a deliberate drag:
  //     falls through to the exact same live absolute-position
  //     tracking a mouse drag already does.
  // Nothing seeks during the initial wait -- jumping the position
  // early would fight whichever of the three this turns out to be.
  const TIMELINE_SWIPE_MAX_MS = 180; // still held past this -> a drag, not a swipe
  const TIMELINE_TAP_TOLERANCE_PX = 10; // less movement than this, released quickly -> a tap, not a swipe
  let timelineTouchStartX = 0;
  let timelineTouchLastX = 0;
  let timelineTouchTimer = null;
  let timelineTouchDragging = false;

  timelineMapEl.addEventListener('pointerdown', e => {
    timelineMapEl.setPointerCapture(e.pointerId);
    if (e.pointerType !== 'touch') {
      beginScrub();
      seekFromClientX(e.clientX, true); // may turn into a drag -- pointermove below takes over seamlessly either way
      return;
    }
    timelineTouchStartX = timelineTouchLastX = e.clientX;
    timelineTouchDragging = false;
    clearTimeout(timelineTouchTimer);
    timelineTouchTimer = setTimeout(() => {
      timelineTouchDragging = true;
      beginScrub();
      seekFromClientX(timelineTouchLastX); // latest known position, not pointerdown's stale one
    }, TIMELINE_SWIPE_MAX_MS);
  });
  timelineMapEl.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') {
      timelineTouchLastX = e.clientX;
      if (timelineTouchDragging) seekFromClientX(e.clientX);
      return;
    }
    if (e.buttons === 0) return; // only while actively dragging
    seekFromClientX(e.clientX);
  });
  function endTimelinePointer(e) {
    if (e.pointerType === 'touch' && !timelineTouchDragging) {
      clearTimeout(timelineTouchTimer);
      const dx = timelineTouchLastX - timelineTouchStartX;
      if (Math.abs(dx) <= TIMELINE_TAP_TOLERANCE_PX) {
        beginScrub();
        seekFromClientX(timelineTouchLastX, true);
        endScrub();
      } else {
        applyGestureDelta(dx);
        endGestureScrub();
      }
      return;
    }
    endScrub();
  }
  timelineMapEl.addEventListener('pointerup', endTimelinePointer);
  timelineMapEl.addEventListener('pointercancel', endTimelinePointer);

  // Wheel too, same mechanism as the cylinder's own (mainEl's 'wheel'
  // listener, above) -- applyGestureDelta/relative bar-stepping, just
  // its own debounce timer so the two don't interfere with each
  // other. NOT seekFromClientX/absolute-position like the drag above:
  // a wheel has no "position" to drag to, only a direction and
  // amount, so relative stepping is the only thing that makes sense
  // here -- exactly why the cylinder's own wheel handler already
  // works this way instead of seeking absolutely too.
  //
  // deltaX preferred over deltaY (the cylinder's own axis), falling
  // back to it only when deltaX is exactly 0: a horizontal two-finger
  // swipe on a trackpad, or on an Apple Magic Mouse's own touch
  // surface, reports as deltaX, which matches this element's
  // horizontal timeline far better than deltaY would -- but a plain
  // wheel-only mouse never produces deltaX at all, so without the
  // fallback that hardware would have no way to use this at all.
  //
  // deltaX itself gets negated, deltaY doesn't: with the (default,
  // on macOS) "natural" scrolling direction, a LEFT swipe reports as
  // POSITIVE deltaX, which would otherwise step forward -- backwards
  // from how the exact same leftward motion already behaves on this
  // same element's own click/drag-to-seek (left always means earlier,
  // the universal seek-bar convention every media player uses) and
  // its own touch-swipe (above): finger moving left produces negative
  // dx there, correctly stepping backward, no inversion needed since
  // that's a raw touch delta, never passed through any OS scroll-
  // direction preference the way a wheel event is. One real-world
  // control, every gesture on it should agree on which way is which.
  let timelineWheelEndTimer = null;
  timelineMapEl.addEventListener('wheel', e => {
    e.preventDefault();
    clearTimeout(timelineWheelEndTimer);
    applyGestureDelta(e.deltaX ? -e.deltaX : e.deltaY);
    timelineWheelEndTimer = setTimeout(() => { timelineWheelEndTimer = null; endGestureScrub(); }, 200);
  }, { passive: false });

  // Punches #timelineMap's own rect out of .bg-tint (see its clip-path)
  // -- an outer path covering the full viewport plus an inner one
  // tracing #timelineMap, wound so clip-rule:evenodd subtracts it.
  const bgTintClipPathEl = document.getElementById('bgTintClipPath');
  function updateBgTintClip() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const r = timelineMapEl.getBoundingClientRect();
    // Inset by 1px on every side -- a hole exactly the size of the
    // element left a visible hairline along its edges (the clip-path's
    // own anti-aliasing softens that boundary over about a device
    // pixel, thinning .bg-tint's coverage right there and letting the
    // raw, untinted background image show through). Cutting a hole
    // very slightly smaller than #timelineMap's own box instead means
    // .bg-tint's tint extends a touch further in than the hole's own
    // edge, covered by #timelineMap itself (painted on top, same
    // --tint-opacity) rather than left as a gap neither layer tints.
    const dpr = window.devicePixelRatio || 1;
    const snap = (v) => Math.round(v * dpr) / dpr;

    const left = snap(r.left);
    const top = snap(r.top);
    const right = snap(r.right);
    const bottom = snap(r.bottom);

    bgTintClipPathEl.setAttribute(
      'd',
      `M0,0 H${vw} V${vh} H0 Z M${left},${top} H${right} V${bottom} H${left} Z`
    );  
  }

  // --play-y itself no longer positions anything (the play button now
  // sits in normal flow, see .play-row's own CSS) -- only --stage-offset
  // below, computed from it, still does. Left as -- is rather than
  // trimmed down to just that: 40% of the way down from <header>'s
  // bottom edge (0 if it's hidden -- see its own small-screen media
  // query) to the waveforms' own top edge. Neither edge is a fixed
  // value, so this is measured, not assumed.
  function updatePlayY() {
    const headerEl = document.querySelector('header');
    const headerBottom = getComputedStyle(headerEl).display === 'none'
      ? 0
      : headerEl.getBoundingClientRect().bottom;
    // tracksEl's top, not footer's own -- footer's box starts higher
    // than that (its own top padding), which is still visually part of
    // the image, not yet the waveforms.
    const tracksTop = tracksEl.getBoundingClientRect().top;
    const y = headerBottom + 0.4 * (tracksTop - headerBottom);
    document.documentElement.style.setProperty('--play-y', `${y}px`);

    // Shifts the cylinder (see .stage's transform) from <main>'s own
    // center -- place-items:center's natural target -- down to this
    // same --play-y, so the front-facing verse lines up with the button.
    // perspective-origin (see main's) shifts by the same amount, so the
    // 3D vanishing point moves WITH the stage instead of staying behind
    // at <main>'s old center, which would otherwise skew the text as if
    // viewed from an angle.
    const mainRect = mainEl.getBoundingClientRect();
    const mainCenter = mainRect.top + mainRect.height / 2;
    document.documentElement.style.setProperty('--stage-offset', `${y - mainCenter}px`);

    // Not consumed by anything of this page's own -- record.js's
    // manage-offcanvas reveal tab (record.css's .rec-manage-handle)
    // reads this to sit its button just above <footer>, wherever that
    // actually is (footer's own height is content-driven, not a fixed
    // rem sum, so this has to be measured rather than assumed there).
    document.documentElement.style.setProperty('--footer-height', `${document.querySelector('footer').getBoundingClientRect().height}px`);
  }

  function handleResize() {
    updateCylinderGeometry();
    render(currentBar);
    updateReadoutPlacement();
    layoutWaveforms();
    layoutTimelineMap();
    updatePlayhead();
    updateBgTintClip();
    updatePlayY();
  }
  window.addEventListener('resize', handleResize);
  // Some mobile browsers (notably iOS Safari on rotation, or when the
  // address bar shows/hides) change the visual viewport without firing
  // window's own 'resize' -- visualViewport's resize catches those too.
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleResize);
  }

  updateCylinderGeometry();
  // Plain, instant initial paint at bar 0 (held, silent - nothing has
  // started yet). The real 0->1 rotation happens later, inside
  // followAudio, exactly when playback reaches that timestamp.
  render(0);
  updateReadoutPlacement();
  layoutWaveforms(); // in case loadedmetadata already fired before these listeners attached
  renderVocalWaveforms();
  layoutTimelineMap();
  updateBarRange();
  updatePlayhead();
  updateBgTintClip();
  updatePlayY();

  // ---- global keyboard shortcuts: one document-level listener for
  // all of them, not scattered one-off handlers -- a single place that
  // knows the full set and the one guard (reverbPickerActive() below)
  // some of them share. Every case just forwards to a click()/navTo()
  // already wired above rather than duplicating any of its own logic.
  //
  // Space is deliberately unconditional now -- no more focus-based
  // exception (there used to be one: forward to playBtn's own click
  // only while focus wasn't already on some other interactive
  // control), which is exactly what made it feel unreliable -- a mute
  // button, a nav arrow, the reverb toggle, whichever happened to hold
  // focus at the moment, "stole" Space for its own native behavior
  // instead of play/pause. preventDefault() on keydown already stops a
  // focused button's own native Space-triggered click (fired on keyup,
  // not keydown, so preventing the keydown's own default is enough to
  // cancel it) -- so toggling here first, always, can't double-toggle
  // anything.
  //
  // The reverb dropdown is the one place Up/Down/Left/Right/Home/End
  // genuinely collide with Bootstrap's own keyboard navigation among
  // .dropdown-item entries (both while it's open, moving between
  // items -- Home/End jump to the first/last one, same as this page's
  // own jumpTo(NAV_MIN/NAV_MAX) below -- and while just focused on
  // #reverbBtn itself, where ArrowDown is Bootstrap's own convention
  // for opening it) -- reverbPickerActive() backs the nav/balance
  // shortcuts off in either case. Space/c/m/t can't collide with it
  // (Bootstrap's dropdown binds none of those), so they stay
  // unconditional too.
  function reverbPickerActive() {
    return !!(document.activeElement && document.activeElement.closest('.btn-group.dropup'))
      || !!document.querySelector('.dropdown-menu.show');
  }

  const BALANCE_KEY_STEP = 5; // per arrow-key press -- has to clear
    // BALANCE_SNAP_RANGE (4, see above) in one press, or nudging from
    // dead center lands back inside the magnet zone and gets pulled
    // straight back to 50, making the key appear to do nothing at all.
  function nudgeBalance(delta) {
    const next = Math.max(0, Math.min(100, Number(balanceSlider.value) + delta));
    balanceSlider.value = next;
    balanceSlider.dispatchEvent(new Event('input')); // the same event
      // applyBalance()/the snap-to-center logic above already listen
      // for -- not a second, parallel call to applyBalance() itself.
  }

  document.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); playBtn.click(); return; }
    if (e.code === 'KeyC') { themeToggleBtn.click(); return; }
    if (e.code === 'KeyM') { muteInstrumentalBtn.click(); return; }
    if (e.code === 'KeyT') { muteVocalBtn.click(); return; }
    if (reverbPickerActive()) return;
    if (e.metaKey && e.code === 'ArrowRight') { e.preventDefault(); navTo('section', 1); return; }
    if (e.metaKey && e.code === 'ArrowLeft') { e.preventDefault(); navTo('section', -1); return; }
    switch (e.code) {
      case 'ArrowRight': e.preventDefault(); navTo('bar', 1); break;
      case 'ArrowLeft': e.preventDefault(); navTo('bar', -1); break;
      case 'ArrowUp': e.preventDefault(); nudgeBalance(BALANCE_KEY_STEP); break;
      case 'ArrowDown': e.preventDefault(); nudgeBalance(-BALANCE_KEY_STEP); break;
      case 'PageDown': e.preventDefault(); navTo('quatrain', 1); break;
      case 'PageUp': e.preventDefault(); navTo('quatrain', -1); break;
      case 'Home': e.preventDefault(); jumpTo(NAV_MIN); break;
      case 'End': e.preventDefault(); jumpTo(NAV_MAX); break;
    }
  });

  // ---- public API, for an outside script (e.g. record.js) to drive
  // playback and add more vocal tracks without reaching into any of
  // the state/functions above by name -- the only contract this page
  // promises to keep. There's no separate "extra track" concept: the
  // original vocal stem (id 'vocals', seeded above) and anything added
  // here live in the exact same vocalTracks map, synced/muted/drawn by
  // the exact same code either way. ----
  window.Karaoke = Object.freeze({
    play, pause,
    togglePlay() { playing ? pause() : play(); },
    seekTo(seconds) {
      audio.currentTime = Math.max(0, Math.min(audio.duration || seconds, seconds));
      render(barAtTime(audio.currentTime));
      syncVocalTracks(true);
      updatePlayhead();
    },
    getCurrentTime: () => audio.currentTime,
    getDuration: () => audio.duration,
    isPlaying: () => playing,
    on: (event, handler) => audio.addEventListener(event, handler),
    off: (event, handler) => audio.removeEventListener(event, handler),
    addVocalTrack(id, { url, offset = 0, muted = false, waveform = null, rms = null } = {}) {
      let t = vocalTracks.get(id);
      if (!t) {
        const el = new Audio();
        el.preload = 'auto';
        t = { el, offset: 0, muted: false, deletable: true, waveform: null, rms: null, normalizeGain: 1 };
        vocalTracks.set(id, t);
        // dryGain is a real GainNode, unlike t.el.volume -- see
        // syncVocalTracks's own comment on why that matters for
        // normalizeGain specifically (no ceiling, so it can legitimately
        // push past 0dBFS for an occasional loud moment, which is what
        // wireVocalTrackAudio's own limiter is there to catch).
        t.dryGain = wireVocalTrackAudio(el);
      }
      if (url) t.el.src = url;
      t.offset = offset;
      t.muted = muted;
      if (waveform) t.waveform = waveform;
      if (typeof rms === 'number') t.rms = rms;
      recomputeNormalizeGain();
      syncVocalTracks(true);
      renderVocalWaveforms();
    },
    removeVocalTrack(id) {
      const t = vocalTracks.get(id);
      if (!t || !t.deletable) return; // the original ('vocals') can't be removed through here, same as everywhere else
      t.el.pause();
      t.el.src = '';
      vocalTracks.delete(id);
      recomputeNormalizeGain(); // removing the loudest take changes the shared gain for whoever's left
      syncVocalTracks(false);
      renderVocalWaveforms();
    },
    setVocalTrackMuted,
    // A plain getter, read live rather than cached -- lets a caller
    // ask the one place that actually knows, instead of keeping its
    // own copy that then has to be kept in sync by hand and can drift
    // from the real answer.
    isVocalTrackMuted(id) {
      const t = vocalTracks.get(id);
      return t ? t.muted : false;
    },
    // Lets an outside script (which alone knows how to decode a take's
    // audio into drawable peaks) supply that once it's ready, without
    // needing its own parallel rendering -- renderVocalWaveforms()
    // above is the only code that ever draws anything.
    setVocalTrackWaveform(id, waveform) {
      const t = vocalTracks.get(id);
      if (!t) return;
      t.waveform = waveform;
      renderVocalWaveforms();
    },
  });
