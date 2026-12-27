// Shared karaoke engine script -- every song's index.html loads this and
// supplies content via window.KARAOKE_CONFIG. Audio file paths are read off
// the <audio> elements' own src, not duplicated here.
const KARAOKE_CONFIG = window.KARAOKE_CONFIG || {};
const ENGINE_BASE = '/karaoke/'; // this script's own install path, not the song page's
// This song's own images subfolder (KARAOKE_CONFIG.imagesBase, e.g.
// 'images/') -- empty by default, so a song with a flat layout needs no
// config at all. Applied only where THIS file hardcodes an image path
// itself (waveform PNGs below); bgPhotos' own `file` stays unprefixed --
// also compute_verse_ink.py's own verse-ink.json lookup key -- so IMAGES_BASE
// is applied at the src-setting call sites instead (cutTo/preload).
const IMAGES_BASE = KARAOKE_CONFIG.imagesBase || '';

// Safari/WebKit's own mix-blend-mode:color bug workaround (karaoke.css's
// own .is-safari #timelineMap rule) needs a reliable "is this really
// Safari" check -- CSS @supports(-webkit-touch-callout:none), the usual
// no-JS trick, doesn't register even in real Safari's own engine (tested
// live), so this is a plain UA sniff instead: matches "Safari" but not
// Chrome/Chromium/Android WebView, all of which also carry "Safari" in
// their own UA string for legacy compatibility.
if (/^((?!chrome|android|crios).)*safari/i.test(navigator.userAgent)) {
  document.documentElement.classList.add('is-safari');
}

// ?reset=1 wipes THIS SONG's own local data (prefs below + db.js's
// IndexedDB recordings) before anything else reads any of it -- a
// clean-slate switch for testing/screenshots, not a real end-user
// feature. Scoped to this song's own `karaoke-${id}:` prefix/db name,
// never the whole origin's localStorage (this site hosts many unrelated
// pages) and never the shared, unprefixed `forcedTheme` key. Must run
// before db.js's own script tag opens that same IndexedDB database --
// deleteDatabase() and open() on the same name are queued in order, so
// this doesn't need to be awaited.
(() => {
  const resetParam = new URLSearchParams(location.search).get('reset');
  if (resetParam === null || ['0', 'off', 'false'].includes(resetParam)) return;
  const prefix = `karaoke-${KARAOKE_CONFIG.id || 'default'}:`;
  Object.keys(localStorage)
    .filter(k => k.startsWith(prefix))
    .forEach(k => localStorage.removeItem(k));
  indexedDB.deleteDatabase(`karaoke-${KARAOKE_CONFIG.id || 'default'}`);
})();

// Single switch point for the whole icon set (e.g. 'icons-alt.svg') --
// every <use> this script itself builds reads this instead of a literal
// filename; the retargetIconSprite() call below rewrites any href already
// baked into index.html's own static markup to match. Exposed on window so
// record.js (and manage.html, via window.parent) build the same href
// without each hardcoding their own copy of the name.
const ICON_SPRITE = 'icons-alt.svg';
window.KARAOKE_ICON_SPRITE = ICON_SPRITE;

function retargetIconSprite(root = document) {
  if (ICON_SPRITE === 'icons.svg') return; // nothing to rewrite, default already matches
  root.querySelectorAll('use[href*="icons.svg#"]').forEach(useEl => {
    useEl.setAttribute('href', useEl.getAttribute('href').replace('icons.svg', ICON_SPRITE));
  });
}
retargetIconSprite();

// ---- Settings button + offcanvas (opens manage.html) -- see CLAUDE.md ----
const settingsOffcanvasEl = document.createElement('div');
settingsOffcanvasEl.className = 'offcanvas offcanvas-end settings-offcanvas';
settingsOffcanvasEl.id = 'settingsOffcanvas';
settingsOffcanvasEl.tabIndex = -1;
settingsOffcanvasEl.setAttribute('aria-hidden', 'true');
settingsOffcanvasEl.setAttribute('aria-labelledby', 'settingsOffcanvasLabel');
settingsOffcanvasEl.innerHTML = `
  <div class="offcanvas-header">
    <h5 class="offcanvas-title w-100" id="settingsOffcanvasLabel">Réglages
      <a type="button" class="btn btn-outline-secondary float-end me-2" href="${ENGINE_BASE}guide-enregistrement.html" target="guide-enregistrement" title="Guide : s'enregistrer" aria-label="Guide : s'enregistrer">?</a>
    </h5>
    <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Fermer"></button>
  </div>
  <div class="offcanvas-body p-0">
    <iframe class="settings-iframe" title="Réglages"></iframe>
  </div>
`;
document.body.appendChild(settingsOffcanvasEl);
const settingsIframe = settingsOffcanvasEl.querySelector('.settings-iframe');
let settingsNeedsReload = false;
settingsOffcanvasEl.addEventListener('show.bs.offcanvas', () => {
  if (!settingsIframe.src) {
    settingsIframe.src = `${ENGINE_BASE}manage.html`;
  } else if (settingsNeedsReload) {
    settingsIframe.contentWindow.location.reload();
  }
  settingsNeedsReload = false;
});
settingsOffcanvasEl.addEventListener('hidden.bs.offcanvas', () => {
  audio.dispatchEvent(new Event('settingsClosed'));
});

function refreshSettingsPanel() {
  if (settingsOffcanvasEl.classList.contains('show') && settingsIframe.src) {
    settingsIframe.contentWindow.location.reload();
  } else {
    settingsNeedsReload = true;
  }
}

const settingsBtn = document.createElement('button');
settingsBtn.id = 'settingsBtn';
settingsBtn.type = 'button';
settingsBtn.className = 'btn';
settingsBtn.title = 'Réglages';
settingsBtn.setAttribute('aria-label', 'Réglages');
settingsBtn.setAttribute('data-bs-toggle', 'offcanvas');
settingsBtn.setAttribute('data-bs-target', '#settingsOffcanvas');
settingsBtn.innerHTML = `
  <span class="settings-icon-viewport">
    <span class="settings-icon-group">
      <span class="settings-chevron-crop">
        <svg class="settings-chevron settings-chevron--left" aria-hidden="true" viewBox="0 0 16 16">
          <use href="${ENGINE_BASE}svg/${ICON_SPRITE}#chevron-left"></use>
        </svg>
      </span>
      <svg class="settings-icon" aria-hidden="true" viewBox="0 0 16 16">
        <use href="${ENGINE_BASE}svg/${ICON_SPRITE}#icon-gear"></use>
      </svg>
      <span class="settings-chevron-crop">
        <svg class="settings-chevron settings-chevron--right" aria-hidden="true" viewBox="0 0 16 16">
          <use href="${ENGINE_BASE}svg/${ICON_SPRITE}#chevron-right"></use>
        </svg>
      </span>
    </span>
  </span>
`;
document.querySelector('.readout-col').insertBefore(settingsBtn, document.querySelector('.readout-col').firstChild);
settingsOffcanvasEl.addEventListener('shown.bs.offcanvas', () => {
  settingsBtn.classList.add('is-open');
});
settingsOffcanvasEl.addEventListener('hidden.bs.offcanvas', () => {
  settingsBtn.classList.remove('is-open');
});

  // Preload the cylinder's font before bar 9 needs its first real glyph.
  document.fonts.load("500 48px 'Bodoni Moda'");

  const LINES = KARAOKE_CONFIG.lines || [];

  // KARAOKE_CONFIG.sections: [from, to, phase] triples, expanded into a
  // plain quatrain -> phase lookup.
  const QUATRAIN_PHASE = {};
  (KARAOKE_CONFIG.sections || []).forEach(([from, to, phase]) => {
    for (let q = from; q <= to; q++) QUATRAIN_PHASE[q] = phase;
  });

  // Overall verse number, counting straight through the poem (not reset per quatrain).
  function verseNumber(info) {
    return (info.quatrain - 1) * 4 + info.verseInQuatrain;
  }

  function renderPhaseTable(info, bar) {
    quatrainCellEl.textContent = info.quatrain ? info.quatrain : '—';
    verseCellEl.textContent = info.quatrain ? verseNumber(info) : '—';
    barCellEl.textContent = (bar < 1 || bar > TOTAL_BARS) ? '—' : bar;
  }

  const INTRO_BARS = KARAOKE_CONFIG.introBars;
  const TEXT_START_BAR = KARAOKE_CONFIG.textStartBar;
  const OUTRO_START = TEXT_START_BAR + LINES.length;
  const TOTAL_BARS = OUTRO_START + 3;

  // Calibrated from the real file -- see KARAOKE_CONFIG.bar1Time/lastBarTime.
  const BAR1_TIME = KARAOKE_CONFIG.bar1Time;
  const SECONDS_PER_BAR = (KARAOKE_CONFIG.lastBarTime - BAR1_TIME) / (TOTAL_BARS - 1);

  function barStartTime(bar) {
    return BAR1_TIME + (bar - 1) * SECONDS_PER_BAR;
  }

  // Bar grid extends into the pre-roll (NAV_MIN, always -1: barStartTime(0)
  // is always > 0 for this song's own timing) and the outro tail (MAX_BAR/
  // NAV_MAX, computed once duration is known -- see updateBarRange()), so
  // every reachable position is one ordinary step from the next.
  const NAV_MIN = -1;
  let MAX_BAR = TOTAL_BARS;
  let NAV_MAX = TOTAL_BARS;
  let HAS_END_BOUNDARY = false;

  function timeForBar(bar) {
    if (bar === NAV_MIN) return 0;
    if (HAS_END_BOUNDARY && bar === NAV_MAX) return audio.duration;
    return barStartTime(bar);
  }

  function barAtTime(t) {
    const bar = Math.floor((t - BAR1_TIME) / SECONDS_PER_BAR) + 1;
    return Math.max(NAV_MIN, Math.min(MAX_BAR, bar));
  }

  function barInfo(bar) {
    if (bar <= INTRO_BARS) return { phase: 'intro', text: '' };
    if (bar >= OUTRO_START) return { phase: 'outro', text: '' };
    if (bar < TEXT_START_BAR) return { phase: 'vamp', text: '' };
    const lineIndex = bar - TEXT_START_BAR;
    const quatrain = Math.floor(lineIndex / 4) + 1;
    const verseInQuatrain = (lineIndex % 4) + 1;
    return {
      phase: QUATRAIN_PHASE[quatrain],
      text: LINES[lineIndex],
      quatrain,
      verseInQuatrain,
    };
  }

  // Phase-table nav buttons: bars grouped into contiguous runs sharing the
  // same value ("segments") per column. Previous/next jumps to the start of
  // the adjacent segment, or the start/end of the audio if there isn't one.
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
    section: buildSegments(bar => barInfo(bar).phase), // Cmd+Left/Right shortcut, no on-screen button
  };

  function segmentIndexFor(segments, bar) {
    let idx = 0;
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].start <= bar) idx = i; else break;
    }
    return idx;
  }

  function adjacentSegmentStart(col, bar, dir) {
    const segments = NAV_SEGMENTS[col];
    const idx = segmentIndexFor(segments, bar) + dir;
    return idx < 0 || idx >= segments.length ? null : segments[idx].start;
  }

  // Step model: one step per bar, plus one extra blank step between
  // quatrains (a pause before each new quatrain's first verse).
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
  scrub.max = TOTAL_BARS; // widened once real extent known, see updateBarRange()

  // ---- the N-sided drum ----
  //
  // Geometry overview (everything below derives from these few facts):
  //  - .stage owns ALL placement (padding on all 4 sides); .cylinder/
  //    .facet carry none of their own -- see karaoke/CLAUDE.md.
  //  - A facet's rotation is rotateX(-d*UNIT deg) translateZ(RADIUS) --
  //    the front one (d=0) sits flat at depth RADIUS, magnified by
  //    frontScale = PERSPECTIVE/(PERSPECTIVE-RADIUS); off-center ones
  //    tilt, projecting their two edges differently.
  //  - RADIUS is always proportional to font size (RADIUS_PER_SIZE), so
  //    every "does X fit at this size" question reduces to a closed-form
  //    solve: screenPosition(size) is linear-over-linear in size (same
  //    shape for every constraint below), never needing iteration.
  //  - Final font size = min(widthDrivenSize, heightDrivenSize) -- no
  //    fixed aspect ratio, each axis solved independently.
  const N = 12;
  const UNIT = 360 / N;
  const HALF = N / 2;
  const PERSPECTIVE = 4200; // keep in sync with CSS `perspective` on main
  document.documentElement.style.setProperty('--persp', PERSPECTIVE + 'px');
  const PHI = (1 + Math.sqrt(5)) / 2; // see updateCylinderGeometry()

  const FACET_H_RATIO = 3.2;
  const K = Math.tan(Math.PI / N); // FACET_H/2 = K * RADIUS
  const RADIUS_PER_SIZE = FACET_H_RATIO / (2 * K); // RADIUS = RADIUS_PER_SIZE * size

  function radiusForSize(size) { return size * RADIUS_PER_SIZE; }
  function frontScaleForRadius(radius) { return PERSPECTIVE / (PERSPECTIVE - radius); }

  // #playContainer (bottom-left, null while hidden/zero-size) -- fed by
  // chooseObstacleStrategy(), below. See CLAUDE.md.
  let leftObstacleReserve = 0;
  let rightObstacleReserve = 0;

  // null (not 0) while hidden/zero-size, so callers can ?? to "no obstacle".
  function obstacleTop(el) {
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return rect.top;
  }

  // The reserved footprint is the element's own CSS margin (its real
  // declared gap toward the text -- #playContainer's margin-right,
  // karaoke.css) PLUS its border-box width, not just the width: margin
  // isn't part of getBoundingClientRect() at all, so without this the
  // drum would grow right back to touching it again.
  function obstacleFootprint(el) {
    const style = getComputedStyle(el);
    return el.getBoundingClientRect().width + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
  }

  // .title's own box -- NOT <header>'s overall one, which may be taller
  // while .readout shares it (class .title, not #title: the wrapper
  // around #title/#author). height feeds the golden-ratio target-Y
  // formula (see updateCylinderGeometry()); bottom is the hard top
  // boundary nothing may cross. Zeroed
  // out while hidden (visibility:hidden counts as hidden, not just
  // display:none -- see the header-hide breakpoint in CLAUDE.md).
  function titleMetrics() {
    const titleEl = document.querySelector('.title');
    const style = getComputedStyle(titleEl);
    if (style.visibility === 'hidden' || style.display === 'none') return { height: 0, bottom: 0 };
    const rect = titleEl.getBoundingClientRect();
    return { height: rect.height, bottom: rect.bottom };
  }

  // Dodge vs. cap-height trade-off for #playContainer (the only remaining
  // bottom obstacle -- #iconRail used to be the other one, see CLAUDE.md)
  // -- see CLAUDE.md ("Which obstacle(s) to dodge"). Scores both candidates
  // with the same widthDrivenSize/heightDrivenSize used everywhere else and
  // keeps the best. height is the FULL topBoundary-to-bottom span -- not
  // required to be symmetric around any particular center;
  // updateCylinderGeometry() decides separately, after sizing, whether the
  // result stays centered on the target Y or must be top-aligned instead.
  function chooseObstacleStrategy(widestLineAt100px, mainContentWidth, topBoundary) {
    const playContainerEl = document.getElementById('playContainer');
    const pcTop = obstacleTop(playContainerEl);
    const pcFootprint = pcTop === null ? 0 : obstacleFootprint(playContainerEl);
    const windowBottom = window.innerHeight;
    const span = bottom => Math.max(0, bottom - topBoundary);

    const candidates = [
      { // full width; height capped above #playContainer, if present
        leftReserve: 0, rightReserve: 0,
        height: span(pcTop ?? windowBottom),
      },
      { // dodge #playContainer horizontally instead; full height
        leftReserve: pcFootprint, rightReserve: 0,
        height: span(windowBottom),
      },
    ];

    let best = candidates[0], bestScore = -1;
    for (const c of candidates) {
      const width = mainContentWidth - c.leftReserve - c.rightReserve;
      if (width <= 0 || c.height <= 0) continue;
      const score = Math.min(widthDrivenSize(width, widestLineAt100px), heightDrivenSize(c.height));
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  // Facets past this |d| are too faint/culled to matter (see the N=12
  // discussion: only d in [-2,2] are legibly visible) -- so only THOSE
  // need to fit within .cylinder's available height, not the whole drum.
  const LEGIBLE_D_MAX = 2;

  // Largest RADIUS for which the legible arc's own top/bottom edge stays
  // within availableHalfHeight of .cylinder's center. Unlike the front
  // facet's width overflow (symmetric, cheap), a TILTED facet's two edges
  // project differently under perspective, so each of the 4 combinations
  // (d = +/-LEGIBLE_D_MAX, top/bottom edge) is solved separately; the
  // smallest (most restrictive) RADIUS wins. Closed form (screenY(R) =
  // C1*R*P / (P - C2*R) is linear-over-linear in R, solvable directly),
  // verified against a brute-force binary search and against live-
  // rendered facet rects (exact match, sub-pixel) before relying on it.
  function maxRadiusForVerticalFit(availableHalfHeight) {
    let minR = Infinity;
    for (const d of [LEGIBLE_D_MAX, -LEGIBLE_D_MAX]) {
      const theta = -d * UNIT * Math.PI / 180; // matches rotateX(${-d*UNIT}deg) below
      for (const sign of [1, -1]) { // the facet's local top/bottom edge
        const c1 = sign * K * Math.cos(theta) - Math.sin(theta);
        const c2 = sign * K * Math.sin(theta) + Math.cos(theta);
        if (Math.abs(c1) < 1e-9) continue; // this edge never moves vertically regardless of R
        const r = availableHalfHeight * PERSPECTIVE / (Math.abs(c1) * PERSPECTIVE + availableHalfHeight * c2);
        if (r > 0 && r < minR) minR = r;
      }
    }
    return minR;
  }

  // Inverse of maxRadiusForVerticalFit() -- given RADIUS, the legible
  // arc's own largest required half-height (same per-edge trig, solved
  // forward instead of backward). Used after sizing to decide whether
  // the arc can stay centered on the target Y or must be top-aligned instead.
  function requiredHalfHeightForRadius(radius) {
    let maxH = 0;
    for (const d of [LEGIBLE_D_MAX, -LEGIBLE_D_MAX]) {
      const theta = -d * UNIT * Math.PI / 180;
      for (const sign of [1, -1]) {
        const c1 = sign * K * Math.cos(theta) - Math.sin(theta);
        const c2 = sign * K * Math.sin(theta) + Math.cos(theta);
        if (Math.abs(c1) < 1e-9) continue;
        const h = radius * Math.abs(c1) * PERSPECTIVE / (PERSPECTIVE - radius * c2);
        if (h > maxH) maxH = h;
      }
    }
    return maxH;
  }

  // Largest font size whose widest line's RENDERED (perspective-
  // magnified, front-facet) width exactly fills availableWidth. Same
  // linear-over-linear-in-size shape as maxRadiusForVerticalFit() above,
  // solved the same way -- exact, not the 3-pass approximation this
  // replaced (verified: matches that approximation's true converged
  // value, computed with many more passes, to 6 decimal places).
  function widthDrivenSize(availableWidth, widestLineAt100px) {
    const w = widestLineAt100px / 100;
    return availableWidth * PERSPECTIVE / (w * PERSPECTIVE + availableWidth * RADIUS_PER_SIZE);
  }

  // Converts maxRadiusForVerticalFit()'s RADIUS cap back to a font size.
  function heightDrivenSize(availableHeight) {
    return maxRadiusForVerticalFit(availableHeight / 2) / RADIUS_PER_SIZE;
  }

  // Width of the longest of the 100 lines at a fixed reference size, so
  // every facet ends up the same uniform size and the vertical rhythm
  // stays proportional. Pure DOM measurement, no geometry -- independent
  // of font size itself, so computed once per call rather than inside
  // solveFontSize()'s own (two-pass) loop.
  function computeWidestLineAt100px() {
    const probe = document.createElement('div');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.whiteSpace = 'nowrap';
    probe.style.fontFamily = "'Bodoni Moda', Georgia, serif";
    probe.style.fontWeight = '500';
    probe.style.letterSpacing = '0.01em';
    probe.style.fontSize = '100px';
    document.body.appendChild(probe);
    let widest = 0;
    for (const line of LINES) {
      probe.textContent = line;
      widest = Math.max(widest, probe.scrollWidth);
    }
    document.body.removeChild(probe);
    return widest;
  }

  // Largest font size fitting both the available width (.cylinder's own
  // rendered width) and availableHeight (the caller's chosen candidate).
  function solveFontSize(widestLineAt100px, availableHeight) {
    const availableWidth = cylinderEl.getBoundingClientRect().width;
    return Math.min(
      widthDrivenSize(availableWidth, widestLineAt100px),
      heightDrivenSize(availableHeight)
    );
  }

  // Sets .stage's left/right padding: each side independently ADDS the
  // front facet's own intrinsic perspective overflow (a correctness
  // floor, not a preference -- without it the front facet's flush-left
  // text clips past .cylinder's own edge, equal on both sides since
  // translateZ(RADIUS) widens it symmetrically past BOTH edges of
  // .stage, present on every viewport, not just ones with an obstacle to
  // clear) to that side's own obstacle reserve (chooseObstacleStrategy(),
  // above) -- NOT Math.max()'d together. The obstacle's own footprint
  // alone doesn't budget for the fact that whichever facet actually sits
  // near it (not necessarily the front one) ALSO overflows past its own
  // edge the same way the front one does, just by less -- confirmed
  // live: a non-front line visibly encroached on #playContainer's own
  // footprint when this was Math.max()'d. Adding the front's own
  // (provably the LARGEST in the legible arc: z'(d,e) <= z'(0) always,
  // for every d in [-2,2]) overflow as a blanket margin on top covers
  // every other facet's smaller one too. No separate "breathing room"
  // floor beyond that: the rule is maximize font size while avoiding 1
  // and 2, not also leave a margin nobody asked for -- a flat percentage
  // floor did that silently, and since it was usually wider than the
  // actual obstacles, it was the one actually capping the font size, not
  // real overlap.
  function applyHorizontalReserve(intrinsicOverflow) {
    const leftReserve = intrinsicOverflow + leftObstacleReserve;
    const rightReserve = intrinsicOverflow + rightObstacleReserve;
    document.documentElement.style.setProperty('--stage-reserve-left', `${leftReserve}px`);
    document.documentElement.style.setProperty('--stage-reserve-right', `${rightReserve}px`);
  }

  // Pass 1 solves against chooseObstacleStrategy()'s own width/height;
  // pass 2 adds intrinsicOverflow as padding but does NOT re-solve against
  // the shrunk width -- see CLAUDE.md ("Pass 1 solves"). The target Y
  // itself is only decided at the end, once RADIUS is known, and feeds
  // --stage-offset-y below (not a --play-y CSS var -- that setProperty
  // call is dead code, kept commented out; nothing reads it).
  function updateCylinderGeometry() {
    const widestLineAt100px = computeWidestLineAt100px();

    const mainRect = mainEl.getBoundingClientRect();
    const mainStyle = getComputedStyle(mainEl);
    const mainContentWidth = mainRect.width - parseFloat(mainStyle.paddingLeft) - parseFloat(mainStyle.paddingRight);
    const title = titleMetrics();

    const strategy = chooseObstacleStrategy(widestLineAt100px, mainContentWidth, title.bottom);
    leftObstacleReserve = strategy.leftReserve;
    rightObstacleReserve = strategy.rightReserve;

    applyHorizontalReserve(0);
    let size = solveFontSize(widestLineAt100px, strategy.height);

    const intrinsicOverflow = cylinderEl.getBoundingClientRect().width * (frontScaleForRadius(radiusForSize(size)) - 1) / 2;
    applyHorizontalReserve(intrinsicOverflow);

    document.documentElement.style.setProperty('--uniform-size', size + 'px');
    document.documentElement.style.setProperty('--facet-h', (size * FACET_H_RATIO) + 'px');
    const radius = radiusForSize(size);
    document.documentElement.style.setProperty('--radius', radius + 'px');

    // Ideal: 1/phi of (screen height minus .title's own height) from the
    // bottom. Clamped so the legible arc (now possibly too tall to be
    // centered there) never crosses title.bottom above, or the screen's
    // own bottom below -- top/bottom-aligned instead, whichever applies.
    const windowBottom = window.innerHeight;
    const idealY = windowBottom - (windowBottom - title.height) / PHI;
    const requiredHalf = requiredHalfHeightForRadius(radius);
    const y = Math.min(Math.max(idealY, title.bottom + requiredHalf), windowBottom - requiredHalf);
    // document.documentElement.style.setProperty('--play-y', `${y}px`);
    
    const mainCenter = mainRect.top + mainRect.height / 2;
    document.documentElement.style.setProperty('--stage-offset-y', `${y - mainCenter}px`);

    // Keeps the 3D vanishing point aimed at .cylinder's actual center.
    const cylinderRect = cylinderEl.getBoundingClientRect();
    const offsetX = (cylinderRect.left + cylinderRect.width / 2) - (mainRect.left + mainRect.width / 2);
    document.documentElement.style.setProperty('--stage-offset-x', `${offsetX}px`);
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

  function updateCylinder(step, { instant = false } = {}) {
    const stepDelta = lastRenderedStep === null ? null : step - lastRenderedStep;
    facets.forEach((f) => {
      const raw = ((f.slot - step) % N + N) % N;
      const d = raw >= HALF ? raw - N : raw;
      // Snap (skip animation) only if this facet actually crossed the
      // back of the drum (the modular wrap kicked in).
      const naiveD = (f.lastD === null || stepDelta === null) ? d : f.lastD - stepDelta;
      const wrapped = instant || f.lastD === null || naiveD !== d;
      const targetStep = step + d;
      const info = (targetStep >= 0 && targetStep < TOTAL_STEPS) ? STEPS[targetStep] : { text: null };
      const absD = Math.abs(d);

      if (wrapped) f.el.style.transition = 'none';
      f.el.style.setProperty('--facet-d', `${-d * UNIT}deg`);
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

  function phaseToVar(phase) {
    return phase;
  }

  function render(bar, { instant = false } = {}) {
    currentBar = bar;
    const info = barInfo(bar);
    document.getElementById('bgTint').style.backgroundColor = `var(--${phaseToVar(info.phase)})`;
    updateBgPhoto(bar);
    renderPhaseTable(info, bar);
    updateNavButtons();
    scrub.value = bar;
    updateCylinder(stepForBar(bar), { instant });
  }

  const audio = document.getElementById('audio');
  let playing = false;
  let followHandle = null;
  // Set by record.js (setPlayheadLocked, below) while a take is actively
  // recording -- every playhead-moving entry point (stepTo/beginScrub)
  // no-ops instead, so a seek can't silently cut mid-word audio.
  let playheadLocked = false;

  // ---- vocal tracks: one Map holds every sung layer -- the original stem
  // (seeded below) plus any takes added via window.Karaoke.addVocalTrack().
  // 'vocals' is the only one with deletable:false. ----
  const VOCAL_OFFSET = KARAOKE_CONFIG.vocalOffset || 0;
  const VOCAL_DRIFT_TOLERANCE = 0.15; // seconds; independent <audio> elements can drift
  const vocalAudio = document.getElementById('vocalAudio');
  const vocalWaveformMaskEl = document.getElementById('vocalWaveformMask');
  // Detached canvas, drawn into to build #vocalWaveformMask's mask-image --
  // paints alpha only, never a color (that's CSS's job on the shown element).
  const vocalWaveformCanvas = document.createElement('canvas');
  vocalWaveformCanvas.width = 1200;
  vocalWaveformCanvas.height = 32;
  const vocalTracks = new Map(); // id -> { el, offset, muted, deletable, waveform }
  vocalTracks.set('vocals', { el: vocalAudio, offset: VOCAL_OFFSET, muted: false, deletable: false, waveform: null });

  const vocalWaveformImage = new Image();
  vocalWaveformImage.onload = () => {
    const t = vocalTracks.get('vocals');
    if (t) { t.waveform = { type: 'image', img: vocalWaveformImage }; renderVocalWaveforms(); }
  };
  vocalWaveformImage.src = `${IMAGES_BASE}waveform_vocal.png`;

  // mask-image set from JS, not CSS: an external stylesheet's url() resolves
  // against its own location, not the song page's.
  const instrumentalMaskUrl = `url(${IMAGES_BASE}waveform_instrumental.png)`;
  const instrumentalWaveformMaskEl = document.getElementById('instrumentalWaveformMask');
  instrumentalWaveformMaskEl.style.maskImage = instrumentalMaskUrl;
  instrumentalWaveformMaskEl.style.webkitMaskImage = instrumentalMaskUrl;

  // Preferences (not recordings -- those are db.js's job) persisted via
  // localStorage, wrapped in try/catch for private-browsing modes.
  const PREF_PREFIX = `karaoke-${KARAOKE_CONFIG.id || 'default'}:`; // same id db.js's DB_NAME uses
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
      // ignore -- preference just won't survive a reload this time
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
    }
  }

  // Show/hide .bg-image and the tint system independently. No button here
  // any more -- bg-image/bg-tint toggles live in manage.html instead
  // (same-origin iframe), so this just applies the persisted state on
  // load and reacts live to its own storage key changing (the native
  // 'storage' event fires on this window automatically whenever that
  // OTHER same-origin document writes it -- never in the document that
  // made the write itself, which is exactly the iframe/parent split here,
  // same technique record.js's own recordingEnabled preference uses).
  function wireReactiveVisibility(prefKey, hide, show, defaultVisible = true) {
    function apply(visible) { (visible ? show : hide)(); }
    apply(readStoredBool(prefKey, defaultVisible));
    window.addEventListener('storage', e => {
      if (e.key === PREF_PREFIX + prefKey) apply(readStoredBool(prefKey, defaultVisible));
    });
    // Exposed for the KeyB/KeyI shortcuts below, and set() for
    // generate_og_image.py -- toggles/sets AND persists, same as clicking
    // the equivalent manage.html button would (that button no longer lives
    // on this page's own document, hence a direct API instead of a selector).
    return {
      toggle() {
        const next = !readStoredBool(prefKey, defaultVisible);
        writeStoredBool(prefKey, next);
        apply(next);
      },
      set(next) { writeStoredBool(prefKey, next); apply(next); },
    };
  }
  // .bg-shade (karaoke.css) is a flat multiply/screen darken-or-lighten
  // layer, not a hue wash -- inserted between .bg-image and .bg-tint so
  // .bg-tint/#timelineMap's own mix-blend-mode:color picks up its shifted
  // luminosity as their backdrop (mix-blend-mode:color discards its
  // SOURCE's own luminosity entirely, replacing it with the backdrop's --
  // shading the source color itself, pre-blend, is a no-op).
  const bgImageEl = document.querySelector('.bg-image');
  let lastBgImageEl = bgImageEl; // bg-shade/toggle below insert/query past whichever .bg-image is last -- see BG_PHOTOS

  // KARAOKE_CONFIG.bgPhotos: one photo per phase run, cut on change (no
  // fade -- see .bg-image's own CSS) while .bg-tint/.bg-shade still ease in
  // over 0.7s around it. Absent entirely for a song with
  // just the one static <img> -- updateBgPhoto stays a no-op and bgImageEl
  // keeps today's exact single-photo behavior.
  const BG_PHOTOS = KARAOKE_CONFIG.bgPhotos || null;
  const didascaliaEl = document.getElementById('didascalia'); // absent for a song with no such element -- stays untouched
  const titleEl = document.querySelector('.title');
  let updateBgPhoto = () => {};
  // "neutral" theme (theme.js's own 3-way cycle): no tint/shade -- free,
  // no [data-bs-theme="neutral"] CSS rule exists at all, so
  // --tint-shade-color/--tint-shade-blend just fall back to :root's own
  // already-transparent/normal defaults -- but --parchment/--ink/
  // --ink-faded themselves switch per bgPhotos entry's own precomputed
  // `ink` choice (compute_verse_ink.py), inline (highest specificity), so
  // the whole page -- not just the drum text -- follows the photo. A song
  // with no bgPhotos (or no `ink` on an entry) leaves this a no-op;
  // neutral then just reads as :root's own plain light values.
  let applyNeutralInk = () => {};
  let applyShade = () => {};
  if (BG_PHOTOS && BG_PHOTOS.length) {
    // bgImageEl is reused as layer A (already showing bgPhotos[0].file via
    // its own static src in index.html); layer B is its clone, for
    // crossfading into. Both are plain .bg-image elements -- no new
    // stylesheet rules needed beyond its own opacity/transition.
    const bgImageB = bgImageEl.cloneNode();
    bgImageB.removeAttribute('src');
    bgImageB.style.opacity = '0';
    bgImageEl.insertAdjacentElement('afterend', bgImageB);
    lastBgImageEl = bgImageB;

    let layers = [bgImageEl, bgImageB]; // [visible, hidden], swapped on every change
    let currentFile = BG_PHOTOS[0].file;
    let requestId = 0; // bumped per call, so a superseded fade's own decode() resolves into a no-op

    function entryForBar(bar) {
      let active = BG_PHOTOS[0];
      for (const entry of BG_PHOTOS) {
        if (entry.fromBar <= bar) active = entry; else break;
      }
      return active;
    }

    async function cutTo(file) {
      if (file === currentFile) return;
      currentFile = file;
      const myRequest = ++requestId;
      const [visible, hidden] = layers;
      hidden.src = IMAGES_BASE + file;
      try {
        await hidden.decode(); // waits for real pixels -- never cuts to a blank/half-loaded image
      } catch (err) {
        return; // network error, or superseded mid-decode (reassigning .src aborts the stale decode)
      }
      if (myRequest !== requestId) return; // a later bar/seek already moved on -- drop this stale result
      hidden.style.opacity = '1';
      visible.style.opacity = '0';
      layers = [hidden, visible];
    }

    // Fire-and-forget cache warm-up, never swapped in directly -- by the
    // time playback/navigation actually reaches this file, cutTo()'s
    // own decode() above resolves near-instantly instead of over the network.
    function preload(file) {
      new Image().src = IMAGES_BASE + file;
    }

    // bgPhotos entry's own `caption`: [artist, location1, location2, year].
    // Widest first, progressively dropping pieces -- the artist first, then
    // location2, then the year -- down to '' (hidden entirely). *location*
    // is the only part set in italics, matching Sugimoto Seascapes.md's own
    // markdown convention.
    function didascaliaLevels([artist, loc1, loc2, year]) {
      return [
        `${artist}, <i>${loc1}, ${loc2}</i>, ${year}`,
        `<i>${loc1}, ${loc2}</i>, ${year}`,
        `<i>${loc1}</i>, ${year}`,
        `<i>${loc1}</i>`,
        '',
      ];
    }

    // Tries each level widest-first, stopping at the first that doesn't
    // force header's own flex-wrap to push it below .title (compared via
    // offsetTop, not scrollWidth: wrapping moves it down a line rather than
    // overflowing horizontally, so that's the thing an overly-wide level
    // actually breaks). All tried synchronously, same tick, before the
    // browser paints -- no visible flicker through the wider levels.
    // Priority: .title (#title+#author) stacks to two lines BEFORE
    // #didascalia gives up any of its own content, not the other way
    // round -- plain CSS flex-wrap alone can't express that ordering (it
    // would wrap whichever item runs out of room first, which in practice
    // is #didascalia, well before .title's own single-line width is
    // actually exhausted), so it's driven here: try .title unstacked with
    // the widest level first (the common case), and only reach for
    // .stacked -- then step down through levels -- if that didn't fit.
    function fitDidascalia(caption) {
      if (!didascaliaEl) return;
      const wasStacked = titleEl.classList.contains('stacked');
      const levels = caption ? didascaliaLevels(caption) : [''];

      titleEl.classList.remove('stacked');
      didascaliaEl.innerHTML = levels[0];
      if (didascaliaEl.offsetTop !== titleEl.offsetTop) {
        titleEl.classList.add('stacked');
        for (const html of levels) {
          didascaliaEl.innerHTML = html;
          if (didascaliaEl.offsetTop === titleEl.offsetTop) break;
        }
      }

      // .title's own height feeds the drum's own golden-ratio vertical
      // placement (titleMetrics(), updateCylinderGeometry()) -- a stacked
      // two-line title is taller, so the drum needs to know, same as any
      // other obstacle-geometry change.
      if (titleEl.classList.contains('stacked') !== wasStacked) updateCylinderGeometry();
    }

    applyNeutralInk = bar => {
      const entry = entryForBar(bar);
      const root = document.documentElement;
      if (root.getAttribute('data-bs-theme') === 'neutral' && entry.ink) {
        root.style.setProperty('--parchment', `var(--parchment-on-${entry.ink})`);
        root.style.setProperty('--ink', `var(--ink-on-${entry.ink})`);
        root.style.setProperty('--ink-faded', `var(--ink-faded-on-${entry.ink})`);
      } else {
        root.style.removeProperty('--parchment');
        root.style.removeProperty('--ink');
        root.style.removeProperty('--ink-faded');
      }
    };

    // Per-photo, per-theme, per-tint replacement for karaoke.css's own flat
    // html.bg-image-visible[data-bs-theme=...] shade rule -- that rule
    // stays in place as the fallback for a song with no bgPhotos at all,
    // but an inline override here beats it on specificity whenever a
    // photo actually supplies its own entry.modes (see compute_verse_ink.py).
    // Dark/light always render a FIXED ink, so their own shade direction is
    // fixed too (multiply-black / screen-white respectively); neutral
    // already picked whichever ink reads best (entry.ink), so its own shade
    // just pushes further the same way. The live phase tint (bgTintVisible,
    // #bgTint) shifts the contrast math too (see compute_verse_ink.py's own
    // blend_color) -- tintOn/tintOff are genuinely different solved alphas,
    // not the same number reused, so which one applies depends on whether
    // that tint is actually currently shown.
    applyShade = bar => {
      const entry = entryForBar(bar);
      const root = document.documentElement;
      if (!root.classList.contains('bg-image-visible') || !entry.modes) {
        root.style.removeProperty('--tint-shade-color');
        root.style.removeProperty('--tint-shade-blend');
        return;
      }
      const theme = root.getAttribute('data-bs-theme');
      const modeKey = theme === 'dark' || theme === 'light' ? theme : 'normal';
      const tintKey = readStoredBool('bgTintVisible', true) ? 'tintOn' : 'tintOff';
      const { shade: alpha } = entry.modes[modeKey][tintKey];
      let blend, rgb;
      if (modeKey === 'dark') {
        blend = 'multiply'; rgb = '0, 0, 0';
      } else if (modeKey === 'light') {
        blend = 'screen'; rgb = '255, 255, 255';
      } else if (entry.ink === 'light') {
        blend = 'screen'; rgb = '255, 255, 255';
      } else {
        blend = 'multiply'; rgb = '0, 0, 0';
      }
      if (alpha) {
        root.style.setProperty('--tint-shade-color', `rgba(${rgb}, ${alpha})`);
        root.style.setProperty('--tint-shade-blend', blend);
      } else {
        root.style.removeProperty('--tint-shade-color');
        root.style.removeProperty('--tint-shade-blend');
      }
    };

    updateBgPhoto = bar => {
      const entry = entryForBar(bar);
      cutTo(entry.file);
      applyNeutralInk(bar);
      applyShade(bar);
      fitDidascalia(entry.caption);
      const idx = BG_PHOTOS.findIndex(e => e.file === currentFile);
      const next = BG_PHOTOS[idx + 1];
      if (next) preload(next.file);
    };

    // `ink`/`rawLuminance`/`modes` aren't hand-authored on BG_PHOTOS itself
    // (see index.html's own bgPhotos comment) -- compute_verse_ink.py writes
    // them here, keyed by filename, merged into whichever entry each
    // belongs to once loaded. A plain relative fetch (same directory as
    // this song's own index.html, like `file` itself already resolves) --
    // no song-specific base path to thread through. Until it resolves,
    // every entry is missing these fields entirely, so applyNeutralInk/
    // applyShade both just no-op (falsy ink, no entry.modes) -- same brief
    // first-frame fallback BG_PHOTOS[0]'s own static <img> src already
    // accepts elsewhere on this page, corrected the instant this re-applies
    // below.
    fetch('verse-ink.json')
      .then(r => r.json())
      .then(data => {
        for (const entry of BG_PHOTOS) Object.assign(entry, data[entry.file]);

        // Internal only, no UI -- 'NONE' keeps the authored fromBar/file
        // pairing above untouched (today's order, already dark/light-
        // alternating rather than a straight gradient). 'ASC'/'DESC'
        // reassigns which FILE (and its own caption -- a specific Sugimoto
        // print's gallery credit, it must travel with its own photo, never
        // stay pinned to a bar) plays at each fromBar slot, by rawLuminance
        // -- deliberately the RAW, uncorrected brightness (see this
        // constant's own compute_verse_ink.py docstring), so the shade/tint
        // accessibility correction never quietly reshuffles the narrative
        // order it was never meant to influence. The trailing outro entry
        // (no verse of its own, aliased to the previous entry's data) is
        // excluded -- it's a fixed structural tail, not part of the
        // narrative sequence being reordered.
        const LUMINANCE_SORT = 'DESC'; // 'NONE' | 'ASC' | 'DESC'
        if (LUMINANCE_SORT !== 'NONE') {
          const slots = BG_PHOTOS.slice(0, -1);
          const bundles = slots
            .map(({ file, caption }) => ({ file, caption, rawLuminance: data[file].rawLuminance }))
            .sort((a, b) => LUMINANCE_SORT === 'ASC' ? a.rawLuminance - b.rawLuminance : b.rawLuminance - a.rawLuminance);
          slots.forEach((slot, i) => {
            const { file, caption } = bundles[i];
            Object.assign(slot, data[file], { file, caption });
          });
        }

        updateBgPhoto(currentBar); // file at currentBar's own slot may have just changed above, not just ink/shade
      })
      .catch(() => {}); // missing/invalid JSON -- stays on the no-ink/no-shade fallback
  }

  const bgShadeEl = document.createElement('div');
  bgShadeEl.className = 'bg-shade';
  lastBgImageEl.insertAdjacentElement('afterend', bgShadeEl);

  const bgImageToggle = wireReactiveVisibility('bgImageVisible',
    () => { document.querySelectorAll('.bg-image').forEach(el => { el.style.display = 'none'; }); document.documentElement.classList.remove('bg-image-visible'); applyShade(currentBar); },
    () => { document.querySelectorAll('.bg-image').forEach(el => { el.style.display = ''; }); document.documentElement.classList.add('bg-image-visible'); applyShade(currentBar); });

  // #timelineMap shares the same tint system as #bgTint -- opacity:0, not
  // display:none, since it must stay the click/drag-to-seek control.
  const bgTintEl = document.getElementById('bgTint');
  const bgTintToggle = wireReactiveVisibility('bgTintVisible',
    () => { bgTintEl.style.display = 'none'; document.getElementById('timelineMap').style.opacity = '0'; applyShade(currentBar); },
    () => { bgTintEl.style.display = ''; document.getElementById('timelineMap').style.opacity = ''; applyShade(currentBar); },
    true);

  // theme.js's own 'storage' listener already applied data-bs-theme itself
  // (manage.html's button changed it) -- this re-derives applyNeutralInk's
  // own effect, which theme.js knows nothing about.
  window.addEventListener('storage', e => {
    if (e.key === 'forcedTheme') { applyNeutralInk(currentBar); applyShade(currentBar); }
  });

  // ---- reverb bus, shared by every sung track including the original ----
  const vocalAudioCtx = new (window.AudioContext || window.webkitAudioContext)();

  // .wav basenames under IMreverbs/ and their durations (Voxengo's free IR
  // library, royalty-free -- see IMreverbs/license.txt). Sorted short to
  // long, same as the menu's own order.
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
  const NONE_PRESET = ''; // "Pas de réverb."
  const DEFAULT_REVERB_PRESET = 'Masonic Lodge';

  const reverbConvolver = vocalAudioCtx.createConvolver();
  const reverbMenu = document.getElementById('reverbMenu');
  // Hover/focus previews live without touching the committed choice.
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
  reverbWetGain.gain.value = 1;
  reverbSendGain.connect(reverbConvolver);
  reverbConvolver.connect(reverbWetGain);
  reverbWetGain.connect(vocalAudioCtx.destination);

  // Shared by the original stem and every addVocalTrack() take: dry (via
  // limiter) to destination, plus a send into reverbSendGain. Send taps
  // dryGain (post balance/normalizeGain), not source, so reverb level
  // follows the vocal balance too.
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

  // Decoded impulse responses, cached once fetched.
  const reverbBufferCache = new Map();
  function getReverbBuffer(name) {
    if (reverbBufferCache.has(name)) return Promise.resolve(reverbBufferCache.get(name));
    return fetch(`${ENGINE_BASE}IMreverbs/${encodeURIComponent(name)}.wav`)
      .then(r => r.arrayBuffer())
      .then(data => vocalAudioCtx.decodeAudioData(data))
      .then(buffer => { reverbBufferCache.set(name, buffer); return buffer; });
  }

  // Drives the audio graph toward one preset -- shared by commit and
  // preview, so it never touches .active/localStorage itself. Token guards
  // against a slow fetch from an abandoned preview landing late.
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

  function previewReverb(name) {
    applyReverbToGraph(name);
  }
  function endReverbPreview() {
    applyReverbToGraph(committedReverbPreset);
  }

  reverbMenu.addEventListener('click', (e) => {
    const item = e.target.closest('.dropdown-item');
    if (item) commitReverbSelection(item.dataset.reverb);
  });
  commitReverbSelection(readStoredString('reverbPreset', DEFAULT_REVERB_PRESET));

  // #muteVocal's master switch over every vocal track at once, orthogonal
  // to any individual track's own t.muted.
  let vocalsMasterMuted = true;

  // #balanceSlider's output for the vocal side (set in applyBalance()).
  let vocalBalanceGain = 1;

  // Normalizes every non-original take against the loudest one (RMS, not
  // peak -- see recomputeNormalizeGain). No gain ceiling: each take's own
  // limiter (wireVocalTrackAudio) catches whatever it pushes past 0dBFS.
  let normalizeTargetRms = 0.2; // placeholder until measured below
  fetch(audio.src)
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
    })
    .catch(() => {}); // network hiccup etc. -- normalizeTargetRms keeps its placeholder above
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

  // Keeps every vocal track positioned/playing/muted in lockstep with the
  // main audio element -- the only entry point play/pause/stepTo/
  // followAudio/seekTo use.
  function syncVocalTracks(forceSeek) {
    vocalTracks.forEach(t => {
      const local = audio.currentTime - t.offset;
      const within = local >= 0 && local < (t.el.duration || Infinity);
      t.el.muted = t.muted || vocalsMasterMuted || !within;
      // t.dryGain (a GainNode) has no ceiling unlike t.el.volume, needed
      // since normalizeGain can exceed 1.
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
      // Wait for 'seeked' before play() -- calling it mid-seek delays this
      // track's audible start relative to the instrumental.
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

  // Draws the vocal row's waveform: every track not individually muted, at
  // its own offset, into vocalWaveformCanvas (opaque shapes, color never
  // matters -- only alpha feeds #vocalWaveformMask's mask-image).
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
          ctx.fillStyle = '#000'; // opaque -- color is arbitrary, see above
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
    const maskUrl = `url(${vocalWaveformCanvas.toDataURL()})`;
    vocalWaveformMaskEl.style.maskImage = maskUrl;
    vocalWaveformMaskEl.style.webkitMaskImage = maskUrl;
  }

  // ---- mute buttons: independent per track, not mutually-exclusive solo. ----
  let instrumentalMuted = false;
  let instrumentalBalanceGain = 1; // #balanceSlider's output, see applyBalance()
  const muteInstrumentalBtn = document.getElementById('muteInstrumental');
  const muteVocalBtn = document.getElementById('muteVocal');

  function applyInstrumentalMuteState() {
    audio.muted = instrumentalMuted;
    audio.volume = instrumentalBalanceGain;
    muteInstrumentalBtn.setAttribute('aria-pressed', String(instrumentalMuted));
    muteInstrumentalBtn.querySelector('.mute-icon use').setAttribute('href', instrumentalMuted ? `${ENGINE_BASE}svg/${ICON_SPRITE}#icon-muted` : `${ENGINE_BASE}svg/${ICON_SPRITE}#icon-audible`);
    muteInstrumentalBtn.classList.toggle('muted', instrumentalMuted);
    instrumentalWaveformMaskEl.classList.toggle('muted', instrumentalMuted);
  }

  // #balanceSlider's handler -- equal-power curve (sin/cos) instead of
  // linear, to avoid a -3dB dip at the midpoint.
  const balanceSlider = document.getElementById('balanceSlider');
  const instrumentalWaveformEl = instrumentalWaveformMaskEl.closest('.waveform');
  const vocalWaveformEl = vocalWaveformMaskEl.closest('.waveform');
  const BASE_WAVE_HEIGHT = 32; // px -- .waveform's own fixed height
  function applyBalance(value) {
    const t = value / 100;
    document.documentElement.style.setProperty('--balance-t', t);
    // eased: arc-cosine inverse of the linear mapping, so the slope is
    // infinite at each extreme instead of zero -- keeps equal power
    // (sin²+cos²=1 for any angle) while fixing the back-half-feels-flat problem.
    const eased = Math.acos(1 - 2 * t) / Math.PI;
    const angle = eased * (Math.PI / 2);
    instrumentalBalanceGain = Math.sin(angle);
    vocalBalanceGain = Math.cos(angle);
    applyInstrumentalMuteState();
    syncVocalTracks(false);
    // Visual: gain 0 -> 0px, gain 1/sqrt(2) (equal power) -> 32px, gain 1 -> 32*sqrt(2)px.
    instrumentalWaveformEl.style.setProperty('--wave-height', `${instrumentalBalanceGain * BASE_WAVE_HEIGHT * Math.SQRT2}px`);
    vocalWaveformEl.style.setProperty('--wave-height', `${vocalBalanceGain * BASE_WAVE_HEIGHT * Math.SQRT2}px`);
    instrumentalWaveformEl.style.setProperty('--instrumental-gain', instrumentalBalanceGain);
    vocalWaveformEl.style.setProperty('--vocal-gain', vocalBalanceGain);
    writeStoredNumber('balance', value);
  }
  // Magnet: a raw drag within BALANCE_SNAP_RANGE of center snaps to 50.
  const BALANCE_SNAP_RANGE = 4;
  balanceSlider.addEventListener('input', () => {
    let value = Number(balanceSlider.value);
    if (Math.abs(value - 50) <= BALANCE_SNAP_RANGE) {
      value = 50;
      balanceSlider.value = 50;
    }
    applyBalance(value);
  });

  // Mutes/unmutes a specific vocal track by id -- what manage.html's mute
  // toggles drive directly (same-origin iframe).
  function setVocalTrackMuted(id, muted) {
    const t = vocalTracks.get(id);
    if (!t) return;
    t.muted = muted;
    syncVocalTracks(false);
    renderVocalWaveforms();
  }

  function setVocalsMasterMuted(muted) {
    vocalsMasterMuted = muted;
    muteVocalBtn.setAttribute('aria-pressed', String(muted));
    muteVocalBtn.querySelector('.mute-icon use').setAttribute('href', muted ? `${ENGINE_BASE}svg/${ICON_SPRITE}#icon-muted` : `${ENGINE_BASE}svg/${ICON_SPRITE}#icon-audible`);
    document.getElementById('vocalHeaderCell').classList.toggle('muted', muted);
    vocalWaveformMaskEl.classList.toggle('muted', muted);
    syncVocalTracks(false);
    writeStoredBool('vocalsMasterMuted', muted);
  }

  muteInstrumentalBtn.addEventListener('click', () => { instrumentalMuted = !instrumentalMuted; applyInstrumentalMuteState(); });
  muteVocalBtn.addEventListener('click', () => { setVocalsMasterMuted(!vocalsMasterMuted); });
  applyInstrumentalMuteState();
  setVocalsMasterMuted(readStoredBool('vocalsMasterMuted', true));
  balanceSlider.value = readStoredNumber('balance', 50);
  applyBalance(Number(balanceSlider.value));

  audio.addEventListener('loadedmetadata', renderVocalWaveforms);
  vocalAudio.addEventListener('loadedmetadata', renderVocalWaveforms);
  audio.addEventListener('loadedmetadata', layoutTimelineMap);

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
  const balanceCenterDotEl = document.getElementById('balanceCenterDot');
  const WAVE_FRAME_TEE_WIDTH = 8; // px, matches .wave-frame-tee -- --balance-center-dot-size is 2x this

  function updatePlayhead() {
    const progress = audio.duration ? audio.currentTime / audio.duration : 0;
    tracksEl.style.setProperty('--pct', progress);
    document.documentElement.style.setProperty('--bg-pan-x', `${(1 - progress) * 100}%`);

    // Clamps .balance-center-dot's own drawing to stop short of the tee
    // marks' own 8px zone at #timelineMap's edges, so it never visually
    // overlaps them as playback approaches either end.
    const timelineRect = timelineMapEl.getBoundingClientRect();
    const dotRect = balanceCenterDotEl.getBoundingClientRect();
    const leftBound = timelineRect.left + WAVE_FRAME_TEE_WIDTH + 1;
    const rightBound = timelineRect.right - WAVE_FRAME_TEE_WIDTH - 1;
    const leftCut = Math.max(0, leftBound - dotRect.left);
    const rightCut = Math.max(0, dotRect.right - rightBound);
    balanceCenterDotEl.style.clipPath = `inset(0 ${rightCut}px 0 ${leftCut}px)`;
  }

  // Static horizontal section map (one color per phase) behind both waveform rows.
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

  // See CLAUDE.md.
  function updateReadoutVisibility() {
    const readoutEl = document.querySelector('.readout');
    const timelineMapEl = document.getElementById('timelineMap');

    readoutEl.style.display = '';
    const tooNarrow = timelineMapEl.getBoundingClientRect().width < window.innerWidth / 3;
    readoutEl.style.display = tooNarrow ? 'none' : '';
    document.querySelector('.readout-col').classList.toggle('readout-hidden', tooNarrow);
  }

  function layoutTimelineMap() {
    const gradient = buildTimelineGradient();
    if (!gradient) return;
    document.getElementById('timelineMap').style.background = gradient;
  }

  function stepTo(bar, { instant = false } = {}) {
    if (playheadLocked) return;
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
    if (audio.ended) {
      pause();
      return;
    }
    followHandle = requestAnimationFrame(followAudio);
  }

  function play() {
    playing = true;
    playBtnUse.setAttribute('href', `${ENGINE_BASE}svg/${ICON_SPRITE}#icon-pause`);
    playBtn.setAttribute('aria-label', 'Pause');
    audio.play();
    // Not forceSeek -- a paused <audio>'s currentTime doesn't drift, and a
    // redundant seek here used to double-seek the vocal track on a quick
    // scrub-then-release, delaying its audible start.
    syncVocalTracks(false);
    vocalAudioCtx.resume();
    followHandle = requestAnimationFrame(followAudio);
  }

  function pause() {
    playing = false;
    playBtnUse.setAttribute('href', `${ENGINE_BASE}svg/${ICON_SPRITE}#icon-play`);
    playBtn.setAttribute('aria-label', 'Lecture');
    audio.pause();
    syncVocalTracks(false);
    cancelAnimationFrame(followHandle);
  }

  playBtn.addEventListener('click', () => { playing ? pause() : play(); });

  // ---- scrubbing always pauses first, resuming afterward only once the
  // whole gesture ends (beginScrub/endScrub bookend it). scrubStart/
  // scrubEnd events exist for record.js, to tell a scrub-pause apart from a
  // real one. ----
  let resumeAfterScrub = false;
  let isScrubbing = false;
  function beginScrub() {
    if (playheadLocked) return;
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

  const navBtns = Array.from(document.querySelectorAll('.nav-btn'));
  function navTo(col, dir) {
    const target = adjacentSegmentStart(col, currentBar, dir);
    beginScrub();
    stepTo(target === null ? (dir < 0 ? NAV_MIN : NAV_MAX) : target);
    endScrub();
  }
  function jumpTo(bar) {
    beginScrub();
    stepTo(bar);
    endScrub();
  }
  navBtns.forEach(btn => {
    btn.addEventListener('click', () => navTo(btn.dataset.col, Number(btn.dataset.dir)));
  });
  function updateNavButtons() {
    navBtns.forEach(btn => {
      btn.disabled = Number(btn.dataset.dir) < 0 ? currentBar === NAV_MIN : currentBar === NAV_MAX;
    });
  }

  // scrubDragging tells a dragged 'input' apart from a single keyboard/click one.
  let scrubDragging = false;
  scrub.addEventListener('pointerdown', () => { scrubDragging = true; beginScrub(); });
  scrub.addEventListener('input', () => {
    if (!scrubDragging) beginScrub();
    stepTo(Number(scrub.value));
    if (!scrubDragging) endScrub();
  });
  scrub.addEventListener('pointerup', () => { scrubDragging = false; endScrub(); });
  scrub.addEventListener('pointercancel', () => { scrubDragging = false; endScrub(); });

  // ---- cylinder (swipe/wheel) and waveform click/drag -- extra ways to move the playhead ----

  // Accumulate gesture pixels, step once a per-bar threshold is crossed.
  // Threshold is much higher while playing, so a stray nudge can't interrupt.
  const mainEl = document.querySelector('main');
  const GESTURE_PX_PER_BAR_IDLE = 40;
  const GESTURE_PX_PER_BAR_PLAYING = 140;
  function gesturePxPerBar() {
    return playing ? GESTURE_PX_PER_BAR_PLAYING : GESTURE_PX_PER_BAR_IDLE;
  }
  let gestureAccum = 0;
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

  let wheelEndTimer = null;
  mainEl.addEventListener('wheel', e => {
    e.preventDefault();
    clearTimeout(wheelEndTimer);
    applyGestureDelta(e.deltaY);
    wheelEndTimer = setTimeout(() => { wheelEndTimer = null; endGestureScrub(); }, 200);
  }, { passive: false });

  let swipeLastY = null;
  mainEl.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    swipeLastY = e.clientY;
    mainEl.setPointerCapture(e.pointerId);
  });
  mainEl.addEventListener('pointermove', e => {
    if (swipeLastY === null) return;
    applyGestureDelta(-(e.clientY - swipeLastY)); // drag up = pull drum forward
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

  // Click/drag anywhere in the timeline map seeks to that position.
  const timelineMapEl = document.getElementById('timelineMap');
  function seekFromClientX(clientX, instant = false) {
    // audio.duration is NaN until metadata loads -- e.g. a network hiccup
    // (seen live: ERR_CONNECTION_REFUSED on the mp3s). frac * NaN would
    // otherwise propagate all the way to audio.currentTime = NaN, which
    // throws instead of silently no-op'ing.
    if (!Number.isFinite(audio.duration)) return;
    const rect = timelineMapEl.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    stepTo(frac >= 1 ? NAV_MAX : barAtTime(frac * audio.duration), { instant });
  }
  // Touch: tap (seek), quick swipe (relative step), or held drag (absolute
  // seek) -- only revealed once the gesture ends or the hold timer fires.
  const TIMELINE_SWIPE_MAX_MS = 180;
  const TIMELINE_TAP_TOLERANCE_PX = 10;
  let timelineTouchStartX = 0;
  let timelineTouchLastX = 0;
  let timelineTouchTimer = null;
  let timelineTouchDragging = false;

  timelineMapEl.addEventListener('pointerdown', e => {
    timelineMapEl.setPointerCapture(e.pointerId);
    if (e.pointerType !== 'touch') {
      beginScrub();
      seekFromClientX(e.clientX, true);
      return;
    }
    timelineTouchStartX = timelineTouchLastX = e.clientX;
    timelineTouchDragging = false;
    clearTimeout(timelineTouchTimer);
    timelineTouchTimer = setTimeout(() => {
      timelineTouchDragging = true;
      beginScrub();
      seekFromClientX(timelineTouchLastX);
    }, TIMELINE_SWIPE_MAX_MS);
  });
  timelineMapEl.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') {
      timelineTouchLastX = e.clientX;
      if (timelineTouchDragging) seekFromClientX(e.clientX);
      return;
    }
    if (e.buttons === 0) return;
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

  // Wheel: relative stepping, same mechanism as the cylinder's own. deltaX
  // preferred (trackpad/Magic Mouse horizontal swipe), falling back to
  // deltaY; deltaX negated to match the universal left=earlier convention.
  let timelineWheelEndTimer = null;
  timelineMapEl.addEventListener('wheel', e => {
    e.preventDefault();
    clearTimeout(timelineWheelEndTimer);
    applyGestureDelta(e.deltaX ? -e.deltaX : e.deltaY);
    timelineWheelEndTimer = setTimeout(() => { timelineWheelEndTimer = null; endGestureScrub(); }, 200);
  }, { passive: false });

  // Punches #timelineMap's rect out of .bg-tint (evenodd clip-path).
  const bgTintClipPathEl = document.getElementById('bgTintClipPath');
  function updateBgTintClip() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const r = timelineMapEl.getBoundingClientRect();
    // Inset 1px so the clip's own anti-aliasing doesn't leave a hairline gap.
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

  // Read by record.js's manage-offcanvas reveal tab, to sit above <footer>.
  // --stage-offset-y is set in updateCylinderGeometry() instead (needs
  // RADIUS, decided there).
  function updateFooterHeight() {
    document.documentElement.style.setProperty('--footer-height', `${document.querySelector('footer').getBoundingClientRect().height}px`);
  }

  // Feeds .readout's own transform -- see CLAUDE.md.
  function updatePhaseTableHeaderOffset() {
    const tracksEl = document.querySelector('.tracks');
    const headerRow = document.querySelector('#phaseTable tr:not(.values)');
    if (!tracksEl || !headerRow) return;
    const offset = tracksEl.getBoundingClientRect().height / 2 - headerRow.getBoundingClientRect().height / 2;
    document.documentElement.style.setProperty('--phase-table-offset-y', `${offset}px`);
  }

  function handleResize() {
    updateFooterHeight();
    updatePhaseTableHeaderOffset();
    updateCylinderGeometry();
    render(currentBar);
    updateReadoutVisibility();
    layoutTimelineMap();
    updatePlayhead();
    updateBgTintClip();
  }
  window.addEventListener('resize', handleResize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleResize);
  }

  updateFooterHeight();
  updatePhaseTableHeaderOffset();
  updateCylinderGeometry();
  render(0);
  updateReadoutVisibility();
  renderVocalWaveforms();
  layoutTimelineMap();
  updateBarRange();
  updatePlayhead();
  updateBgTintClip();

  // Re-sizes once the real (not fallback) font is loaded -- see CLAUDE.md.
  document.fonts.ready.then(handleResize);

  // ---- global keyboard shortcuts: one listener for all of them. Space is
  // unconditional (no focus-based exception). reverbPickerActive() backs
  // off the directional shortcuts while Bootstrap's own dropdown nav would
  // collide with them. ----
  function reverbPickerActive() {
    return !!(document.activeElement && document.activeElement.closest('.btn-group.dropup'))
      || !!document.querySelector('.dropdown-menu.show');
  }

  const BALANCE_KEY_STEP = 5; // must clear BALANCE_SNAP_RANGE in one press
  function setBalance(value) {
    balanceSlider.value = Math.max(0, Math.min(100, value));
    balanceSlider.dispatchEvent(new Event('input'));
  }
  function nudgeBalance(delta) {
    setBalance(Number(balanceSlider.value) + delta);
  }

  // Exact modifier match, not just "at least" -- e.g. Cmd+A (select all)
  // must not also trigger the plain KeyA shortcut below.
  const noMods = e => !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  const onlyMeta = e => e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
  const onlyAlt = e => e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;

  // NumLock-independent (unlike e.key): the physical numpad nav keys read as
  // their standard NumLock-off equivalent everywhere below, modifiers and all.
  const NUMPAD_ARROWS = {
    Numpad8: 'ArrowUp', Numpad2: 'ArrowDown', Numpad4: 'ArrowLeft', Numpad6: 'ArrowRight',
    Numpad7: 'Home', Numpad1: 'End', Numpad9: 'PageUp', Numpad3: 'PageDown',
  };

  document.addEventListener('keydown', e => {
    const code = NUMPAD_ARROWS[e.code] || e.code;
    // Always prevented regardless of modifiers: a focused <button> (playBtn
    // itself, most often) natively activates on Space otherwise, even with
    // Alt/Ctrl/Cmd held, since the browser doesn't know those should cancel it.
    if (code === 'Space') { e.preventDefault(); if (noMods(e)) playBtn.click(); return; }
    if (noMods(e)) {
      if (code === 'KeyC') { window.KaraokeTheme.toggle(); applyNeutralInk(currentBar); applyShade(currentBar); return; }
      if (code === 'KeyM') { muteInstrumentalBtn.click(); return; }
      if (code === 'KeyT') { muteVocalBtn.click(); return; }
      if (code === 'KeyB') { bgImageToggle.toggle(); return; }
      if (code === 'KeyI') { bgTintToggle.toggle(); return; }
      if (code === 'KeyA') { settingsBtn.click(); return; }
    }
    if (reverbPickerActive()) return;
    if (onlyMeta(e) && code === 'ArrowRight') { e.preventDefault(); navTo('section', 1); return; }
    if (onlyMeta(e) && code === 'ArrowLeft') { e.preventDefault(); navTo('section', -1); return; }
    if (onlyAlt(e) && code === 'ArrowRight') { e.preventDefault(); navTo('quatrain', 1); return; }
    if (onlyAlt(e) && code === 'ArrowLeft') { e.preventDefault(); navTo('quatrain', -1); return; }
    if (!noMods(e)) return;
    switch (code) {
      case 'ArrowRight': e.preventDefault(); navTo('bar', 1); break;
      case 'ArrowLeft': e.preventDefault(); navTo('bar', -1); break;
      case 'ArrowUp': e.preventDefault(); nudgeBalance(BALANCE_KEY_STEP); break;
      case 'ArrowDown': e.preventDefault(); nudgeBalance(-BALANCE_KEY_STEP); break;
      case 'Numpad5': e.preventDefault(); setBalance(50); break;
      case 'Home': e.preventDefault(); jumpTo(NAV_MIN); break;
      case 'End': e.preventDefault(); jumpTo(NAV_MAX); break;
      case 'PageUp': e.preventDefault(); navTo('section', -1); break;
      case 'PageDown': e.preventDefault(); navTo('section', 1); break;
    }
  });

  // ---- public API for record.js to drive playback / add vocal tracks ----
  window.Karaoke = Object.freeze({
    play, pause,
    refreshSettingsPanel,
    togglePlay() { playing ? pause() : play(); },
    seekTo(seconds) {
      audio.currentTime = Math.max(0, Math.min(audio.duration || seconds, seconds));
      render(barAtTime(audio.currentTime));
      syncVocalTracks(true);
      updatePlayhead();
    },
    // Same mechanism as the phase-table's own nav buttons/Home/End
    // (jumpTo(), below) -- renders the bar it's given directly, unlike
    // seekTo() above, which reconstructs the bar from audio.currentTime
    // via barAtTime()'s own floor(). Exposed for generate_og_image.py's
    // --quatrain/--vers/--mesure, so it can land on an exact bar without
    // going through a seek-then-re-derive round trip at all.
    jumpToBar: jumpTo,
    // #bgImageToggleBtn/#bgTintToggleBtn live in manage.html's own iframe
    // now, not this document -- exposed here instead, for
    // generate_og_image.py's --bg-image/--bg-tint.
    setBgImageVisible: v => bgImageToggle.set(v),
    setBgTintVisible: v => bgTintToggle.set(v),
    // record.js calls this around a take's own start/stop -- see playheadLocked, above.
    setPlayheadLocked: v => { playheadLocked = v; },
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
      if (!t || !t.deletable) return;
      t.el.pause();
      t.el.src = '';
      vocalTracks.delete(id);
      recomputeNormalizeGain();
      syncVocalTracks(false);
      renderVocalWaveforms();
    },
    setVocalTrackMuted,
    isVocalTrackMuted(id) {
      const t = vocalTracks.get(id);
      return t ? t.muted : false;
    },
    setVocalTrackWaveform(id, waveform) {
      const t = vocalTracks.get(id);
      if (!t) return;
      t.waveform = waveform;
      renderVocalWaveforms();
    },
  });
