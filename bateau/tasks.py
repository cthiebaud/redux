"""Invoke tasks for the bateau build pipeline.

Install once:
    pip install invoke pyyaml playwright mido
    playwright install chromium

Usage (run from anywhere -- all paths below are absolute):
    invoke            # full pipeline: lyrics, offsets, web svg, pdf/midi, standalone
    invoke --list     # list all tasks
    invoke clean build  # force a full rebuild

Pipeline:
    bateau_ivre.yaml ----------> lyrics  -> build/bateau_lyrics.ily
                                          -> build/bateau_poem_continuation.ily
    fret_diagram_chords.yaml --> offsets -> build/fret_diagram_offsets.scm

    bateau.3.ly + the above -----> websvg     -> dist/bateau.3.web.svg
                                -> score      -> dist/bateau.3.pdf
                                                 build/bateau.3.midi / -1.midi (raw, per \\score)
                                -> midi       -> dist/bateau.3.midi (the two spliced together)
                                -> standalone -> dist/bateau.3.standalone.ly

All LilyPond compilation goes through the Dockerized lilypond:2.27.5
image (build it from docker/Dockerfile -- see that file's header) --
not whatever `lilypond` happens to be on the host PATH -- so the
committed PDF/SVG and their "LilyPond vX.Y.Z" tagline consistently
reflect one engine.
"""

import platform
import re
import shutil
import time
from pathlib import Path

import mido
from invoke import task
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
SCRIPTS = HERE / "scripts"
BUILD = HERE / "build"
DIST = HERE / "dist"
SCORE_LY = HERE / "bateau.3.ly"
STANDALONE_LY = DIST / "bateau.3.standalone.ly"

LILYPOND_IMAGE = "lilypond:2.27.5"
DOCKER_START_TIMEOUT = 60  # seconds


def stale(output: Path, *sources: Path) -> bool:
    """True if `output` is missing or older than any of `sources`."""
    if not output.exists():
        return True
    out_mtime = output.stat().st_mtime
    return any(s.stat().st_mtime > out_mtime for s in sources)


def ensure_docker_running(c):
    """Start Docker Desktop if the daemon isn't responding, and wait for it
    to come up. macOS-only (`open -a Docker`) -- on other platforms this is
    a no-op and the docker run below surfaces its own error if the daemon
    is down.
    """
    if c.run("docker info", hide=True, warn=True).ok:
        return
    if platform.system() != "Darwin":
        return

    print("Docker daemon not responding -- starting Docker Desktop...")
    c.run("open -a Docker", hide=True)

    deadline = time.monotonic() + DOCKER_START_TIMEOUT
    while time.monotonic() < deadline:
        if c.run("docker info", hide=True, warn=True).ok:
            print("Docker is up.")
            return
        time.sleep(2)

    raise RuntimeError(
        f"Docker Desktop didn't come up within {DOCKER_START_TIMEOUT}s -- "
        "start it manually and retry."
    )


def lilypond(c, *args, hide=False):
    """Run LilyPond inside the Dockerized lilypond:2.27.5 image, with this
    directory mounted at /scores (its WORKDIR). Pass an output directory
    as a /scores-relative path (e.g. "build/bateau.3") and the input file
    as an *absolute* /scores/... path: the official Linux binary changes
    its own cwd to the -o directory before resolving the input filename,
    so a relative one (which native macOS lilypond resolves fine) fails
    to resolve here.
    """
    ensure_docker_running(c)
    joined = " ".join(args)
    return c.run(f'docker run --rm -v "{HERE}":/scores {LILYPOND_IMAGE} {joined}', hide=hide)


_FONT_FACE_RE = re.compile(r"@font-face\s*\{[^}]*\}", re.DOTALL)

# Ported from bateau.3.html's former load-time script. Finds the footer
# (footnote + copyright + tagline) by its own footnote separator line --
# a plain horizontal rule starting at x=0 -- climbs from that line up to
# whichever ancestor is a direct child of <svg> (so it still works no
# matter how many \with-color/\override groups wrap the line in
# bateau.3.ly), then pulls the whole footer up to sit right after the
# real content and crops to what's left via getBBox().
_CROP_JS = r"""
() => {
  const svg = document.querySelector('#score svg');
  const desiredGap = 6;
  let footerStart = null;
  for (const line of svg.querySelectorAll('line')) {
    if (
      parseFloat(line.getAttribute('x1')) === 0 &&
      parseFloat(line.getAttribute('y1')) === 0 &&
      parseFloat(line.getAttribute('y2')) === 0
    ) {
      const m = /translate\(([-\d.]+),\s*([-\d.]+)\)/.exec(
        line.parentElement.getAttribute('transform') || ''
      );
      if (m) {
        let top = line.parentElement;
        while (top.parentElement !== svg) top = top.parentElement;
        footerStart = top; // last match wins
      }
    }
  }

  if (footerStart) {
    const footerNodes = [];
    for (let n = footerStart; n; n = n.nextElementSibling) footerNodes.push(n);
    const contentNodes = Array.from(svg.children).filter(
      n => !footerNodes.includes(n)
    );

    footerNodes.forEach(n => (n.style.display = 'none'));
    const contentBox = svg.getBBox();
    footerNodes.forEach(n => (n.style.display = ''));

    contentNodes.forEach(n => (n.style.display = 'none'));
    const footerBox = svg.getBBox();
    contentNodes.forEach(n => (n.style.display = ''));

    const shift = footerBox.y - (contentBox.y + contentBox.height) - desiredGap;
    if (shift > 0) {
      const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      wrapper.setAttribute('transform', `translate(0, ${-shift})`);
      footerNodes.forEach(n => wrapper.appendChild(n));
      svg.appendChild(wrapper);
    }
  }

  const pad = 2;
  const box = svg.getBBox();
  svg.setAttribute(
    'viewBox',
    `${box.x - pad} ${box.y - pad} ${box.width + 2 * pad} ${box.height + 2 * pad}`
  );
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.classList.add('img-fluid', 'd-block', 'mx-auto');

  return svg.outerHTML;
}
"""


def crop_web_svg(raw_svg: str) -> str:
    """Shift the footer up against the real content and crop to it (see
    _CROP_JS above), at build time instead of in every visitor's browser.
    Renders through Playwright/Chromium so text metrics -- and therefore
    the measured bounding boxes -- match bateau.3.html's own fonts
    (@font-face rules copied from there, not duplicated by hand).
    """
    font_faces = "\n".join(_FONT_FACE_RE.findall((HERE / "bateau.3.html").read_text(encoding="utf-8")))
    harness = HERE / "_web_crop_harness.html"
    harness.write_text(
        "<!DOCTYPE html><html><head><meta charset='utf-8'><style>"
        "html, body { margin: 0; background: #fff; }\n" + font_faces + "</style></head>"
        f"<body><div id='score'>{raw_svg}</div></body></html>",
        encoding="utf-8",
    )
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page()
            page.goto(harness.as_uri())
            page.evaluate("() => document.fonts.ready")
            cropped = page.evaluate(_CROP_JS)
            browser.close()
        return cropped
    finally:
        harness.unlink(missing_ok=True)


@task
def lyrics(c, force=False):
    """build/bateau_lyrics.ily + build/bateau_poem_continuation.ily, from bateau_ivre.yaml."""
    out = BUILD / "bateau_lyrics.ily"
    src = HERE / "bateau_ivre.yaml"
    if force or stale(out, src):
        c.run(f"python3 {SCRIPTS / 'generate_lyrics.py'}")
    else:
        print(f"up to date: {out}")


@task
def offsets(c, force=False):
    """build/fret_diagram_offsets.scm, from fret_diagram_chords.yaml."""
    out = BUILD / "fret_diagram_offsets.scm"
    src = HERE / "fret_diagram_chords.yaml"
    if force or stale(out, src):
        c.run(f"python3 {SCRIPTS / 'measure_chord_widths.py'}")
    else:
        print(f"up to date: {out}")


def _score_sources():
    return [
        SCORE_LY,
        BUILD / "bateau_lyrics.ily",
        BUILD / "bateau_poem_continuation.ily",
        BUILD / "fret_diagram_offsets.scm",
    ]


@task(pre=[lyrics, offsets])
def websvg(c, force=False):
    """dist/bateau.3.web.svg -- the SVG bateau.3.html fetches at load time.

    Builds a single, continuous-page SVG -- everything LilyPond would
    normally paginate across several A4 pages (including the copyright,
    footnote, and LilyPond tagline) on one deliberately oversized page --
    then crops it down via crop_web_svg(): LilyPond glues the footer to
    the bottom margin of whatever height it's given, not to where the
    content ends, so crop_web_svg() finds it, pulls it up to sit right
    after the real content, and crops to what's left. The committed SVG
    is the final, already-cropped artifact; bateau.3.html just inlines it.

    page_height_mm must stay clear of a LilyPond quirk where, if the
    page height is too close to the real content height, its
    page-fitting *estimate* (not the real layout) badly misjudges how
    much fits and pathologically splits into many small pages instead
    of one. 2000mm is a wide margin above this piece's ~730mm of real
    content.
    """
    out = DIST / "bateau.3.web.svg"
    if not (force or stale(out, *_score_sources())):
        print(f"up to date: {out}")
        return

    DIST.mkdir(exist_ok=True)
    page_height_mm = 2000
    wrapper = HERE / "_web-build-wrapper.ly"
    web_stem = DIST / "bateau.3-web"

    wrapper.write_text(
        '\\version "2.26.0"\n'
        "#(define web-svg #t)\n"
        f"#(define web-svg-height {page_height_mm})\n"
        '\\include "bateau.3.ly"\n'
    )
    try:
        lilypond(
            c,
            "-dbackend=svg",
            "-dno-point-and-click",
            f"-o {web_stem.relative_to(HERE)}",
            f"/scores/{wrapper.name}",
        )

        pages = sorted(DIST.glob("bateau.3-web*.svg"))
        if len(pages) != 1:
            raise RuntimeError(
                f"Expected 1 page at {page_height_mm}mm but got {len(pages)} "
                "-- raise page_height_mm."
            )
        raw_svg = pages[0].read_text(encoding="utf-8")
        out.write_text(crop_web_svg(raw_svg), encoding="utf-8")
    finally:
        wrapper.unlink(missing_ok=True)
        for leftover in [*DIST.glob("bateau.3-web*.midi"), *DIST.glob("bateau.3-web*.svg")]:
            leftover.unlink(missing_ok=True)

    print(f"Wrote {out} (cropped)")


@task(pre=[lyrics, offsets])
def score(c, force=False):
    """dist/bateau.3.pdf, compiled from bateau.3.ly. Also leaves
    build/bateau.3.midi and build/bateau.3-1.midi -- the raw MIDI
    LilyPond writes per \\score block -- for midi() to splice into the
    single dist/bateau.3.midi. Writing those to build/ rather than
    dist/ matters: dist/bateau.3.midi is a genuinely separate path from
    its own inputs, so midi()'s staleness check actually works, instead
    of comparing a file against itself.
    """
    out = DIST / "bateau.3.pdf"
    if force or stale(out, *_score_sources()):
        BUILD.mkdir(exist_ok=True)
        DIST.mkdir(exist_ok=True)
        lilypond(c, "-dno-point-and-click", "-o build/bateau.3", "/scores/bateau.3.ly")
        shutil.copyfile(BUILD / "bateau.3.pdf", out)
        print(f"Wrote {out}")
    else:
        print(f"up to date: {out}")


def _track_length(track) -> int:
    return sum(msg.time for msg in track)


def _trim_track(track, keep_before: int):
    """One main-piece track, with its last bar dropped so the Outro's own
    bar 1 can take its place. A note's fate is decided by its note_on
    time: keep the whole note -- even if its note_off technically lands
    at or after keep_before -- if it started earlier; drop a note (and
    any other message) that starts at/after keep_before. Deciding by
    note_on rather than a flat time cutoff matters here: several notes
    in the last bar before this one end exactly *at* keep_before, and a
    flat cutoff would chop off those note_offs and leave them stuck on.
    """
    t = 0
    open_at = {}  # (channel, note) -> note_on time, for notes kept so far
    kept = []
    for msg in track:
        t += msg.time
        if msg.type == "end_of_track":
            continue
        if msg.type == "note_on" and msg.velocity > 0:
            if t >= keep_before:
                continue
            open_at[(msg.channel, msg.note)] = t
        elif msg.type == "note_off" or (msg.type == "note_on" and msg.velocity == 0):
            key = (msg.channel, msg.note)
            if key not in open_at:
                continue  # its note_on was dropped
            del open_at[key]
        elif t >= keep_before:
            continue
        kept.append((t, msg))

    new_track = mido.MidiTrack()
    prev = 0
    for t, msg in kept:
        new_track.append(msg.copy(time=t - prev))
        prev = t
    new_track.append(mido.MetaMessage("end_of_track", time=0))
    return new_track


def _splice_track(track, shift_by: int, channel_map: dict):
    """One outro track, shifted to start at shift_by -- right where the
    main piece's trimmed last bar used to be -- with its channel
    remapped per channel_map. Keeps its own program_change/
    instrument_name: the Outro's \\score assigns MIDI channels
    independently from the main piece's (LilyPond numbers them from 0
    within each \\score), so e.g. its Basse voice ends up on a
    different channel than the main piece's Basse -- without these
    messages, its notes would silently inherit whatever instrument
    already happens to be set up on that channel number in the merged
    file instead of their own. The remap exists for the same reason,
    one level up: with both halves renumbered from 0, channel N can
    easily mean two different instruments depending on which half is
    playing. It's silent only as long as the two halves' uses of that
    channel never overlap in time -- true today (the Outro's channels
    all start at shift_by, after the main piece's own notes on those
    channels have ended) but not guaranteed by anything, so every
    Outro channel is moved to one the main piece never uses at all.
    """
    t = 0
    kept = []
    for msg in track:
        t += msg.time
        if msg.type != "end_of_track":
            if hasattr(msg, "channel") and msg.channel in channel_map:
                msg = msg.copy(channel=channel_map[msg.channel])
            kept.append((t + shift_by, msg))

    new_track = mido.MidiTrack()
    prev = 0
    for t, msg in kept:
        new_track.append(msg.copy(time=t - prev))
        prev = t
    new_track.append(mido.MetaMessage("end_of_track", time=0))
    return new_track


@task(pre=[score])
def midi(c, force=False):
    """dist/bateau.3.midi -- build/bateau.3.midi (the main piece) and
    build/bateau.3-1.midi (the Outro, its own independent \\score)
    spliced into one continuous performance. Those two raw per-\\score
    files are build-only intermediates, not useful on their own.

    The Outro's bar 1 is, deliberately, a literal repeat of the main
    piece's last bar (so the Outro can be its own \\score with its own
    bar numbering -- see bateau.3.ly "Independent piece, own timing from
    bar 1"). Splicing them end to end would therefore play that bar
    twice; this drops the main piece's last bar and lets the Outro's own
    bar 1 take its place, continuing from there unchanged.
    """
    main = BUILD / "bateau.3.midi"
    outro = BUILD / "bateau.3-1.midi"
    out = DIST / "bateau.3.midi"
    if not (force or stale(out, main, outro)):
        print(f"up to date: {out}")
        return

    mid_main = mido.MidiFile(main)
    mid_outro = mido.MidiFile(outro)
    if mid_main.ticks_per_beat != mid_outro.ticks_per_beat:
        raise RuntimeError("ticks_per_beat differs between the two MIDI files")

    time_sig = next(
        msg for msg in mid_outro.tracks[0] if msg.type == "time_signature"
    )
    bar_ticks = mid_outro.ticks_per_beat * time_sig.numerator * 4 // time_sig.denominator
    main_length = max(_track_length(t) for t in mid_main.tracks)
    splice_point = main_length - bar_ticks

    main_channels = {m.channel for t in mid_main.tracks for m in t if hasattr(m, "channel")}
    outro_channels = sorted({m.channel for t in mid_outro.tracks for m in t if hasattr(m, "channel")})
    free_channels = [ch for ch in range(16) if ch != 9 and ch not in main_channels]
    if len(free_channels) < len(outro_channels):
        raise RuntimeError("not enough free MIDI channels to remap the Outro without collisions")
    channel_map = dict(zip(outro_channels, free_channels))

    merged = mido.MidiFile(ticks_per_beat=mid_main.ticks_per_beat, type=1)
    merged.tracks.extend(_trim_track(t, splice_point) for t in mid_main.tracks)
    merged.tracks.extend(
        _splice_track(t, splice_point, channel_map) for t in mid_outro.tracks
    )
    merged.save(out)
    print(f"Wrote {out}")


_INCLUDE_RE = re.compile(r'\\include "build/([\w.]+)\.ily"')
_FRET_OFFSETS_BLOCK_RE = re.compile(
    r'#\(define fret-diagram-offsets\n   \(if \(file-exists\?.*?\'\(\)\)\)\n',
    re.DOTALL,
)


def _strip_generated_header(text: str) -> str:
    lines = text.splitlines(keepends=True)
    if lines and lines[0].startswith("% Generated by generate_lyrics.py"):
        lines = lines[2:]  # drop header comment + blank line
    return "".join(lines)


@task(pre=[lyrics, offsets])
def standalone(c, force=False):
    """dist/bateau.3.standalone.ly -- a self-contained copy of bateau.3.ly
    with no \\include and no runtime file reads, for sharing/compiling on its
    own (e.g. sending to a third party, or a fresh environment with no
    build/ directory). Inlines both lyrics .ily files and
    fret_diagram_offsets.scm's data literally in place of the \\include
    / file-exists? lookup they replace.
    """
    sources = [SCORE_LY, *_score_sources()[1:]]
    if not (force or stale(STANDALONE_LY, *sources)):
        print(f"up to date: {STANDALONE_LY}")
        return

    out = SCORE_LY.read_text(encoding="utf-8")

    for match in list(_INCLUDE_RE.finditer(out)):
        ily_name = match.group(1)
        ily_path = BUILD / f"{ily_name}.ily"
        body = _strip_generated_header(ily_path.read_text(encoding="utf-8")).rstrip("\n")
        replacement = (
            f"% Inlined below from build/{ily_name}.ily so this file is self-contained.\n\n"
            + body
        )
        out = out.replace(match.group(0), replacement, 1)

    if "\\include" in out:
        raise RuntimeError("an \\include survived the substitution")

    offsets_path = BUILD / "fret_diagram_offsets.scm"
    offsets_entries = "\n     ".join(
        line.strip()
        for line in offsets_path.read_text(encoding="utf-8").splitlines()
        if line.strip().startswith('("')
    )
    match = _FRET_OFFSETS_BLOCK_RE.search(out)
    if not match:
        raise RuntimeError("fret-diagram-offsets block not found")
    new_block = (
        "% Inlined from build/fret_diagram_offsets.scm (generated by\n"
        "% measure_chord_widths.py) so this file has no external dependencies.\n"
        "#(define fret-diagram-offsets\n"
        "   '(\n     " + offsets_entries + "\n   ))\n"
    )
    out = out[: match.start()] + new_block + out[match.end():]

    DIST.mkdir(exist_ok=True)
    STANDALONE_LY.write_text(out, encoding="utf-8")
    print(f"Wrote {STANDALONE_LY}")


@task(pre=[websvg, score, midi, standalone], default=True)
def build(c):
    """Full pipeline: lyrics, offsets, web svg, pdf/midi, standalone."""


@task
def clean(c):
    """Remove build/ and dist/ -- everything there is regenerated by `invoke build`."""
    c.run(f"rm -rf {BUILD} {DIST}")
