# Karaoke engine

Shared engine (this directory) consumed by per-song pages (e.g. `bateau/karaoke/index.html`). A song page supplies content; this directory supplies behavior and shared look.

## Split between shared engine and song page

- `karaoke.css` / `karaoke.js`: shared, same for every song. Load order matters — `karaoke.css` loads after `bootstrap.min.css` so cascade ties go to this engine.
- A song's own `index.html` provides `window.KARAOKE_CONFIG` (lyrics, bar timing, phase sections, credits) and per-song CSS custom properties: `--intro`/`--vamp`/`--sequence`/`--climax`/`--outro` (phase tints) and `--wave-color`/`--wave-color-dim` (waveform track color).
- `--parchment`/`--ink`/`--ink-faded` are the engine's own identity tokens (the "ink and parchment" look), defined once in `karaoke.css`'s `:root`, not content — every song gets the same values. `manage.html` hardcodes its own identical copies of these three rather than importing them, since it's a separate document.
- `manage.html`'s own `--wave-color` is deliberately NOT tied to the embedding song's `--wave-color` — a past version copied it live, which looked right over a song's photo background but went invisible over `manage.html`'s own flat background in light mode. They're unrelated values now, despite the shared name.

## The "record yourself" feature is optional and self-contained

`record.js`, `record.css`, `db.js`, `manage.html`, `guide-enregistrement.*`, and record-related `<link>`/`<script>` tags in a song's `index.html` can all be dropped together with no effect on the base karaoke page. `record.js` talks to the page only through `window.Karaoke`/`window.KaraokeDB` and `#playContainer`.

- `record.js` draws nothing itself — `index.html`'s `renderVocalWaveforms()` is the only place a vocal waveform is ever drawn. `record.js` only hands over decoded peaks via `window.Karaoke.setVocalTrackWaveform()`.
- `record.js` drops its own arm/manage duo into `#playContainer`. The share button lives in `manage.html` instead (shown only once there's a personal track to share), driven through `window.parent.KaraokeRecord` (`beginShareFlow`/`refreshShareState`) — same-origin-iframe call, mirroring how `manage.html` already reaches `window.parent.Karaoke`. `?record=1`/`on`/`true`/`<non-zero number>` enables the whole feature (checked at the very top of `record.js`, before even the mic-support guard) — default (param absent, or 0/off/false) is disabled, same opt-in convention as `?rail=` below.
- `?rail=1`/`on`/`true`/`<non-zero number>` shows `#iconRail` (theme/background-tint toggle icons); default is hidden. Visibility only (`karaoke.js`, right after `retargetIconSprite()`) — the buttons stay fully wired regardless, so their keyboard shortcuts (KeyC/KeyB/KeyI) work even while hidden.
- `?reset=1` (anything truthy, checked at the very top of `karaoke.js`, before `db.js` even opens its own IndexedDB connection) wipes THIS SONG's own local data — its `karaoke-${id}:`-prefixed localStorage keys and its `karaoke-${id}` IndexedDB database — before anything else reads any of it. Deliberately scoped to this one song (never a blanket `localStorage.clear()`: this origin hosts many unrelated pages) and never touches the shared, unprefixed `forcedTheme` key. `bateau/karaoke/generate_og_image.py` always appends it, on top of launching a throwaway browser profile per run, so the screenshot script has no memory of its own past runs.
- `index.html`'s `#muteVocal` (master vocal mute) is orthogonal to the `'vocals'` row in `db.js` (manage.html's "Original" checkbox) — two independent controls feeding the same mix, not two views of one flag.
- `manage.html` opens inside a Bootstrap offcanvas as a same-origin iframe (not `window.open`), so its mute/delete actions can call `window.parent.Karaoke` directly instead of `postMessage`.

## Mask-image waveform recoloring

Static PNG waveform shapes (`waveform_instrumental.png`, `waveform_vocal.png`) are recolored live via `background-color` + `mask-image` (alpha channel only, ignoring the PNG's own baked-in color). The `mask-image`/`-webkit-mask-image` **URL** must be set from JS, not CSS — an external stylesheet's `url()` resolves against the stylesheet's own location, not the consuming page's, and each song has its own path. `karaoke.css`/`manage.html`'s CSS only sets `mask-size`/`mask-repeat`.

## Bootstrap integration conventions

- Override `--bs-btn-*` custom properties, not literal `background`/`border`, so Bootstrap's own `:hover`/`:disabled`/`:focus-visible` selectors keep working on custom buttons.
- `display:none` (or `hidden`) on an element carrying a Bootstrap utility class like `d-flex` (`display:flex !important`) never wins with a plain inline style — only `element.style.setProperty('display', 'none', 'important')` beats it. Hit this twice (hiding `<header>` in an embedded `manage.html`, hiding `.bulk-row`).
- `.form-check-input`'s own `float:left; margin-left:-1.5em` assumes a sibling label *text* node — a checkbox with no adjacent text (alone in a fixed-width centered column) needs that reset to plain centered flow (`margin-left:0`), not the `.form-check` wrapper recipe.

## Keyboard shortcuts

Global `keydown` handler lives in `karaoke.js`; record-feature-only shortcuts (`R`/`S`/`A`) live in `record.js` since those buttons only exist when it's loaded. Directional shortcuts (arrows, Home/End) are suppressed while `e.shiftKey` is held; character shortcuts stay active regardless.

## localStorage preference keys

`PREF_PREFIX = \`karaoke-${SONG.id}:\`` is duplicated independently in `karaoke.js` and `record.js` (separate closures, no shared module system) — keep both in sync when adding a new preference key. `record.js`'s `renderMixdown()` re-derives the same balance-curve and normalize-gain math as `karaoke.js`'s live audio graph for the same reason — it can't call into the live page's closure, so the offline mixdown graph is a deliberate mirror, not a shared function.

## SVG icon sprite (`svg/icons.svg`)

Shared `<symbol>`/`<use>` sprite; `<use href="svg/icons.svg#id">` resolves cross-document only when served over http(s) (not `file://`). Most icons rely on the consumer setting `fill`/`stroke: currentColor`; `icon-rainbow` and `icon-periscope` deliberately keep their own literal colors since the color IS the icon's content. XML comments in this file can never contain a literal `--` (not even for referencing a CSS custom property name) — minidom/strict parsers reject it; write "the wave-frame-color custom property" instead of `--wave-frame-color` inside `<!-- -->`.

## Verifying a comment-only edit

When trimming comments without touching logic: `node --check` for JS, a brace-count or `python3 -m xml.dom.minidom` parse for CSS/SVG, then strip comments from both old and new versions and diff the result — it should be empty (or explainable line-for-line) if no functional code moved.
