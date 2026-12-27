#!/usr/bin/env python3
"""One-off (run manually, not part of the live page): for each Sugimoto
photo that has its own poem text, pick whichever of the engine's two fixed
--ink values (karaoke.css's own light/dark tokens) reads better against that
photo (for KARAOKE_CONFIG.bgPhotos' own `ink` field, neutral theme), AND how
much --tint-shade-color darkening/lightening each photo needs to clear a
WCAG AA contrast target in every theme -- dark/light themes always render
with a FIXED ink (karaoke.css's [data-bs-theme] overrides never follow the
photo), so instead of one flat shade alpha for every photo (today's
html.bg-image-visible[data-bs-theme=...] rule), each photo gets its own,
computed from how far its own band color actually sits from that fixed ink.
Neutral has no fixed ink to defend -- it already picked whichever of the two
reads best (the `ink` column) -- so its own shade just nudges FURTHER in
that same winning direction, for the rarer photo where even the better ink
choice alone doesn't clear the bar (see sug-07 below).

All printed for pasting into KARAOKE_CONFIG.bgPhotos by hand, not applied
automatically.

Samples a central horizontal band (25%-75% of the photo's own height, full
width) rather than the whole image or an exact pixel position: the drum's
text is roughly centered vertically (see karaoke/CLAUDE.md's own golden-ratio
placement) but its horizontal extent/exact crop varies by viewport, so this
is a deliberately rough, viewport-agnostic proxy for "where the text tends to
sit" -- not a per-viewport exact match.

Contrast is the plain WCAG relative-luminance ratio between that band's own
average sRGB color and each candidate ink color -- the same formula browsers'
own accessibility tooling uses, applied here to a single averaged swatch
rather than real per-pixel text/background pairs.
"""
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent

# karaoke.css's own :root (light) / [data-bs-theme="dark"] --ink values --
# kept as a literal duplicate here (not read from the CSS file) since this
# script runs standalone; keep in sync by hand if those ever change.
INK_ON_LIGHT = (0x29, 0x25, 0x1F)  # #29251F
INK_ON_DARK = (0xE9, 0xDF, 0xC7)  # #E9DFC7

# File -> which quatrains it covers (for the printout only).
PHOTOS = [
    ("sug-01.webp", "vamp Q1"),
    ("sug-02.webp", "sequence Q2-5"),
    ("sug-03.webp", "climax Q6-7"),
    ("sug-04.webp", "vamp Q8-9"),
    ("sug-05.webp", "sequence Q10-13"),
    ("sug-06.webp", "climax Q14-15"),
    ("sug-07.webp", "vamp Q16-17"),
    ("sug-08.webp", "sequence Q18-21"),
    ("sug-09.webp", "climax Q22-23"),
    ("sug-10.webp", "vamp Q24-25"),
    # sug-11.webp (outro) deliberately excluded -- no text, reuses sug-10's
    # own choice (see KARAOKE_CONFIG.bgPhotos' own comment).
]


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


def solve_alpha(avg_rgb, ink_rgb, shift, target=TARGET_CONTRAST, cap=MAX_ALPHA):
    """Smallest alpha in [0, cap] for which contrast_ratio(shift(avg, alpha),
    ink_rgb) >= target -- shift is darken or lighten, each monotonic in
    alpha, so plain bisection finds it. Returns (alpha, reached) -- reached
    is False if even cap isn't enough (the photo stays under target; print
    it anyway as the best available, rather than silently capping)."""
    if contrast_ratio(avg_rgb, ink_rgb) >= target:
        return 0.0, True
    if contrast_ratio(shift(avg_rgb, cap), ink_rgb) < target:
        return cap, False
    lo, hi = 0.0, cap
    for _ in range(30):
        mid = (lo + hi) / 2
        if contrast_ratio(shift(avg_rgb, mid), ink_rgb) >= target:
            hi = mid
        else:
            lo = mid
    return hi, True


def main():
    print(f"{'file':<14} {'avg RGB':<16} {'vs light ink':<14} {'vs dark ink':<14} {'ink':<6} "
          f"{'shadeDark':<11} {'shadeLight':<11} {'shadeNormal':<12} ({'quatrains'})")
    for file, label in PHOTOS:
        path = HERE / file
        avg = band_average_color(path)
        c_light = contrast_ratio(avg, INK_ON_LIGHT)
        c_dark = contrast_ratio(avg, INK_ON_DARK)
        winner = "light" if c_light > c_dark else "dark"

        # Dark theme always renders INK_ON_DARK (bright text) -- darken the
        # photo until that reads clearly, whatever it looked like already.
        a_dark, ok_dark = solve_alpha(avg, INK_ON_DARK, darken)
        # Light theme always renders INK_ON_LIGHT (dark text) -- lighten instead.
        a_light, ok_light = solve_alpha(avg, INK_ON_LIGHT, lighten)
        # Neutral already picked the better-reading ink (winner) -- its own
        # shade just pushes further the same direction that ink wants.
        if winner == "light":
            a_normal, ok_normal = solve_alpha(avg, INK_ON_LIGHT, lighten)
        else:
            a_normal, ok_normal = solve_alpha(avg, INK_ON_DARK, darken)

        def fmt(alpha, ok):
            return f"{alpha:.2f}{'' if ok else '*'}"

        print(f"{file:<14} {str(avg):<16} {c_light:<14.2f} {c_dark:<14.2f} {winner:<6} "
              f"{fmt(a_dark, ok_dark):<11} {fmt(a_light, ok_light):<11} {fmt(a_normal, ok_normal):<12} ({label})")
    print(f"\n(* = didn't reach {TARGET_CONTRAST}:1 even at the {MAX_ALPHA} cap -- best available shown)")


if __name__ == "__main__":
    main()
