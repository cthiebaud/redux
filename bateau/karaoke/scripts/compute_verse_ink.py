#!/usr/bin/env python3
"""Run manually (not part of the live page, no build step runs this) whenever
a Sugimoto photo changes: for each one that has its own poem text, picks
whichever of the engine's two fixed --ink values (karaoke.css's own
light/dark tokens) reads better against that photo (`ink`, neutral theme),
AND -- for every (mode x tint) combination a viewer could actually be
looking at -- how much --tint-shade-color darkening/lightening clears a
WCAG AA contrast target, and what the photo's own resulting luminance ends
up being once that correction (and the live phase tint, if on) is applied.

Two independent on/off axes, not one:
  - mode: dark/light always render a FIXED ink (karaoke.css's [data-bs-theme]
    overrides never follow the photo), so each needs its OWN shade, computed
    from how far its own band color sits from that fixed ink. normal/neutral
    has no fixed ink to defend -- it already picked whichever of the two
    reads best (the `ink` column) -- so its own shade just nudges FURTHER in
    that same winning direction, for the rarer photo where even the better
    ink choice alone doesn't clear the bar (see sug-07 below).
  - tint: karaoke.js's own bgTintVisible preference -- whether the live
    per-phase colored wash (.bg-tint, mix-blend-mode:color) sits on top of
    the shaded photo. It preserves a DIFFERENT luminosity definition (the
    classic 0.3/0.59/0.11 weights, not WCAG's 0.2126/0.7152/0.0722), so
    turning it on measurably shifts the WCAG contrast ratio even though it's
    not supposed to "darken" or "lighten" anything by design -- tintOn's own
    shade is solved through that same blend, not just reusing tintOff's.

Also computes each photo's own RAW luminance -- band color straight off the
file, no shade, no tint -- as a stable, theme-independent brightness used
for an optional dark<->light narrative ordering (see karaoke.js's own
LUMINANCE_SORT): the shade correction above is deliberately bounded/minimal,
but still enough to compress a dark photo's measured brightness upward in
light mode -- sorting by the POST-correction luminance would let that
accessibility fix quietly reshuffle the intended visual narrative. Raw
luminance doesn't have that problem: it's what the photo actually looked
like before any of this was ever applied.

Writes verse-ink.json (the song root, next to index.html -- this script
itself lives one level down, in scripts/) -- karaoke.js
fetches it at load and merges each entry into KARAOKE_CONFIG.bgPhotos by
filename, so none of this ever needs hand-copying into index.html; bgPhotos
itself keeps only what a human actually authors (fromBar/file/caption).
Also printed to stdout (tintOff only -- the full matrix is too dense for a
quick glance, that's what the JSON is for).

Samples a central horizontal band (25%-75% of the photo's own height, full
width) rather than the whole image or an exact pixel position: the drum's
text is roughly centered vertically (see karaoke/CLAUDE.md's own golden-ratio
placement) but its horizontal extent/exact crop varies by viewport, so this
is a deliberately rough, viewport-agnostic proxy for "where the text tends to
sit" -- not a per-viewport exact match. Reused as-is for rawLuminance too,
not a separate whole-image average -- "raw" means "this same measurement,
before any correction," not a different metric.

Contrast is the plain WCAG relative-luminance ratio between that band's own
average sRGB color and each candidate ink color -- the same formula browsers'
own accessibility tooling uses, applied here to a single averaged swatch
rather than real per-pixel text/background pairs.
"""
import json
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
SONG_ROOT = HERE.parent  # this script lives in scripts/; photos are in images/, verse-ink.json at the song root
IMAGES_DIR = SONG_ROOT / "images"

# karaoke.css's own :root (light) / [data-bs-theme="dark"] --ink values --
# kept as a literal duplicate here (not read from the CSS file) since this
# script runs standalone; keep in sync by hand if those ever change.
INK_ON_LIGHT = (0x29, 0x25, 0x1F)  # #29251F
INK_ON_DARK = (0xE9, 0xDF, 0xC7)  # #E9DFC7

# index.html's own <style> -- --vamp/--sequence/--climax, :root (shared by
# light AND neutral, no [data-bs-theme="neutral"] override exists there
# either) vs [data-bs-theme="dark"]. Same keep-in-sync-by-hand rule as
# INK_ON_* above. --intro/--outro are both `transparent` in every theme --
# never a relevant tint for any of these photos (see PHOTOS' own `phase`:
# it's always whichever phase actually carries verse text during that
# photo's window, and intro/outro never do, see karaoke.js's barInfo()).
TINT_ON_LIGHT = {"vamp": "#a689be", "sequence": "#8dbeaf", "climax": "#be9d86"}
TINT_ON_DARK = {"vamp": "#a572d0", "sequence": "#6fcbae", "climax": "#c99470"}

# File -> (label for the printout, which phase's tint can land on it).
PHOTOS = [
    ("sug-01.webp", "vamp Q1", "vamp"),
    ("sug-02.webp", "sequence Q2-5", "sequence"),
    ("sug-03.webp", "climax Q6-7", "climax"),
    ("sug-04.webp", "vamp Q8-9", "vamp"),
    ("sug-05.webp", "sequence Q10-13", "sequence"),
    ("sug-06.webp", "climax Q14-15", "climax"),
    ("sug-07.webp", "vamp Q16-17", "vamp"),
    ("sug-08.webp", "sequence Q18-21", "sequence"),
    ("sug-09.webp", "climax Q22-23", "climax"),
    ("sug-10.webp", "vamp Q24-25", "vamp"),
    # sug-11.webp (outro) has no text of its own to check contrast against --
    # excluded from the loop below, aliased to sug-10's own result instead
    # (main()'s own OUTRO_ALIAS), so the written JSON still has an entry for
    # it (entryForBar() always needs one, outro included).
]
OUTRO_FILE = "sug-11.webp"
OUTRO_ALIAS_OF = "sug-10.webp"


def hex_to_rgb(hexstr):
    h = hexstr.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def srgb_to_linear(c):
    c = c / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def relative_luminance(rgb):
    r, g, b = (srgb_to_linear(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast_ratio(rgb_a, rgb_b):
    la, lb = relative_luminance(rgb_a), relative_luminance(rgb_b)
    lighter, darker = max(la, lb), min(la, lb)
    return (lighter + 0.05) / (darker + 0.05)


def band_average_color(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    band = im.crop((0, round(h * 0.25), w, round(h * 0.75)))
    # Pillow's own resize-to-1x1 (box filter) is a fast, accurate area-average.
    return band.resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))


# WCAG AA for normal-size text. MAX_ALPHA caps how hard a shade is allowed
# to push -- matches karaoke.css's own pre-existing flat 0.33, doubled: a
# per-photo alpha replaces that one global constant, so needs enough room
# to clear harder photos without flattening easier ones needlessly.
TARGET_CONTRAST = 4.5
MAX_ALPHA = 0.6


def darken(rgb, alpha):
    # mix-blend-mode:multiply with flat black at this alpha, composited
    # over an opaque backdrop -- see this script's own module docstring.
    return tuple(c * (1 - alpha) for c in rgb)


def lighten(rgb, alpha):
    # Same, with flat white + mix-blend-mode:screen.
    return tuple(c + alpha * (255 - c) for c in rgb)


def _lum01(rgb01):
    r, g, b = rgb01
    return 0.3 * r + 0.59 * g + 0.11 * b


def _clip_color01(rgb01):
    l = _lum01(rgb01)
    n, x = min(rgb01), max(rgb01)
    if n < 0:
        rgb01 = tuple(l + (c - l) * l / (l - n) for c in rgb01)
    if x > 1:
        rgb01 = tuple(l + (c - l) * (1 - l) / (x - l) for c in rgb01)
    return rgb01


def _set_lum01(rgb01, l):
    d = l - _lum01(rgb01)
    return _clip_color01(tuple(c + d for c in rgb01))


def blend_color(backdrop_rgb, source_rgb):
    """CSS mix-blend-mode:color, opaque source over opaque backdrop: hue +
    saturation of source_rgb (the phase tint), luminosity of backdrop_rgb
    (the already-shaded photo) -- the W3C compositing spec's own
    Lum/ClipColor/SetLum algorithm (0.3/0.59/0.11 weights -- NOT WCAG's
    0.2126/0.7152/0.0722, an older, different luma convention, which is
    exactly why tinting shifts the WCAG contrast ratio despite deliberately
    preserving this OTHER luminosity)."""
    b01 = tuple(c / 255 for c in backdrop_rgb)
    s01 = tuple(c / 255 for c in source_rgb)
    result01 = _set_lum01(s01, _lum01(b01))
    return tuple(max(0, min(255, c * 255)) for c in result01)


def solve_alpha(avg_rgb, ink_rgb, shift, post=lambda rgb: rgb, target=TARGET_CONTRAST, cap=MAX_ALPHA):
    """Smallest alpha in [0, cap] for which contrast_ratio(post(shift(avg,
    alpha)), ink_rgb) >= target -- shift (darken/lighten) then post (the
    tint blend, or identity when there's none) are each monotonic in alpha,
    so plain bisection finds it. Returns (alpha, reached) -- reached is
    False if even cap isn't enough (the photo stays under target; used
    anyway as the best available, not silently capped)."""
    def effective(alpha):
        return post(shift(avg_rgb, alpha))

    if contrast_ratio(effective(0.0), ink_rgb) >= target:
        return 0.0, True
    if contrast_ratio(effective(cap), ink_rgb) < target:
        return cap, False
    lo, hi = 0.0, cap
    for _ in range(30):
        mid = (lo + hi) / 2
        if contrast_ratio(effective(mid), ink_rgb) >= target:
            hi = mid
        else:
            lo = mid
    return hi, True


OUTPUT_JSON = SONG_ROOT / "verse-ink.json"


def main():
    results = {}
    failures = []  # (file, mode, tint) that never reached TARGET_CONTRAST even at MAX_ALPHA
    print(f"{'file':<14} {'avg RGB':<16} {'vs light ink':<14} {'vs dark ink':<14} {'ink':<6} "
          f"{'shadeDark':<11} {'shadeLight':<11} {'shadeNormal':<12} {'rawLum':<8} ({'quatrains'})")
    for file, label, phase in PHOTOS:
        path = IMAGES_DIR / file
        avg = band_average_color(path)
        raw_luminance = relative_luminance(avg)
        c_light = contrast_ratio(avg, INK_ON_LIGHT)
        c_dark = contrast_ratio(avg, INK_ON_DARK)
        winner = "light" if c_light > c_dark else "dark"
        winner_ink = INK_ON_LIGHT if winner == "light" else INK_ON_DARK
        winner_shift = lighten if winner == "light" else darken

        modes = {}
        # dark/light always defend their own FIXED ink; normal defends
        # whichever ink it already won with, in that same direction.
        for mode_name, ink_rgb, shift, tint_set in (
            ("dark", INK_ON_DARK, darken, TINT_ON_DARK),
            ("light", INK_ON_LIGHT, lighten, TINT_ON_LIGHT),
            ("normal", winner_ink, winner_shift, TINT_ON_LIGHT),  # neutral has no own tint override -- shares :root's
        ):
            a_off, ok_off = solve_alpha(avg, ink_rgb, shift)
            off_rgb = shift(avg, a_off)
            if not ok_off:
                failures.append((file, mode_name, "off"))

            tint_hex = tint_set.get(phase)
            if tint_hex:
                tint_rgb = hex_to_rgb(tint_hex)
                post = lambda rgb, t=tint_rgb: blend_color(rgb, t)
                a_on, ok_on = solve_alpha(avg, ink_rgb, shift, post=post)
                on_rgb = post(shift(avg, a_on))
                if not ok_on:
                    failures.append((file, mode_name, "on"))
            else:  # transparent tint (shouldn't happen -- phase is always text-bearing) -- tintOn === tintOff
                a_on, ok_on, on_rgb = a_off, ok_off, off_rgb

            modes[mode_name] = {
                "tintOff": {"shade": round(a_off, 2), "luminance": round(relative_luminance(off_rgb), 3)},
                "tintOn": {"shade": round(a_on, 2), "luminance": round(relative_luminance(on_rgb), 3)},
            }

        results[file] = {"ink": winner, "rawLuminance": round(raw_luminance, 3), "modes": modes}

        print(f"{file:<14} {str(avg):<16} {c_light:<14.2f} {c_dark:<14.2f} {winner:<6} "
              f"{modes['dark']['tintOff']['shade']:<11.2f} {modes['light']['tintOff']['shade']:<11.2f} "
              f"{modes['normal']['tintOff']['shade']:<12.2f} {raw_luminance:<8.3f} ({label})")

    if failures:
        print(f"\n(didn't reach {TARGET_CONTRAST}:1 even at the {MAX_ALPHA} cap -- best available used: {failures})")

    results[OUTRO_FILE] = results[OUTRO_ALIAS_OF]
    OUTPUT_JSON.write_text(json.dumps(results, indent=2) + "\n")
    print(f"\nWrote {OUTPUT_JSON.relative_to(SONG_ROOT)} ({OUTRO_FILE} aliased to {OUTRO_ALIAS_OF}'s own result).")


if __name__ == "__main__":
    main()
