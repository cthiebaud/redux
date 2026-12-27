# Scripts

Both run manually, from this directory — neither is part of serving the live page.

## `compute_verse_ink.py`

Run whenever a photo in `../images/` changes. Computes, per photo, which ink
color reads best and how much to darken/lighten it (per theme, per tint) to
clear WCAG AA contrast. Writes `../verse-ink.json`, which `karaoke.js` fetches
at load.

```
python3 compute_verse_ink.py
```

## `generate_og_image.py`

Regenerates `../og-image.jpg` by screenshotting the live page in headless
Chrome at a specific lyric. Needs `nginx` serving the repo at
`localhost:2021` for instant seeking (falls back to a slower local server
otherwise).

```
python3 generate_og_image.py
python3 generate_og_image.py --quatrain 10
python3 generate_og_image.py --show-command   # how was og-image.jpg made?
```

`--help` on either script for the full flag list.
