#!/usr/bin/env python3
"""One-off (run manually, not part of the live page): for each Sugimoto
photo that has its own poem text in "neutral" theme, pick whichever of the
engine's two fixed --ink values (karaoke.css's own light/dark tokens) reads
better against that photo -- printed for pasting into KARAOKE_CONFIG.bgPhotos'
own `ink` field by hand, not applied automatically.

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


def main():
    print(f"{'file':<14} {'avg RGB':<16} {'vs light ink':<14} {'vs dark ink':<14} winner")
    for file, label in PHOTOS:
        path = HERE / file
        avg = band_average_color(path)
        c_light = contrast_ratio(avg, INK_ON_LIGHT)
        c_dark = contrast_ratio(avg, INK_ON_DARK)
        winner = "light" if c_light > c_dark else "dark"
        print(f"{file:<14} {str(avg):<16} {c_light:<14.2f} {c_dark:<14.2f} {winner}  ({label})")


if __name__ == "__main__":
    main()
