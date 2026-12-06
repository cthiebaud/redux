"""Invoke tasks for the bateau build pipeline.

Install once:
    pip install invoke pyyaml

Usage (run from anywhere -- all paths below are absolute):
    invoke            # full pipeline: lyrics, offsets, web svg, pdf/midi, standalone
    invoke --list     # list all tasks
    invoke clean build  # force a full rebuild

Pipeline:
    bateau_ivre.yaml ----------> lyrics  -> build/bateau_lyrics.ily
                                          -> build/bateau_poem_continuation.ily
    fret_diagram_chords.yaml --> offsets -> build/fret_diagram_offsets.scm

    bateau.3.ly + the above -----> websvg     -> dist/bateau.3.web.svg
                                -> score      -> dist/bateau.3.pdf / .midi / -1.midi
                                -> standalone -> dist/bateau.3.standalone.ly

All LilyPond compilation goes through the Dockerized lilypond:2.27.5
image (build it from docker/Dockerfile -- see that file's header) --
not whatever `lilypond` happens to be on the host PATH -- so the
committed PDF/SVG and their "LilyPond vX.Y.Z" tagline consistently
reflect one engine.
"""

import platform
import re
import time
from pathlib import Path

from invoke import task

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
    as a /scores-relative path (e.g. "dist/bateau.3") and the input file
    as an *absolute* /scores/... path: the official Linux binary changes
    its own cwd to the -o directory before resolving the input filename,
    so a relative one (which native macOS lilypond resolves fine) fails
    to resolve here.
    """
    ensure_docker_running(c)
    joined = " ".join(args)
    return c.run(f'docker run --rm -v "{HERE}":/scores {LILYPOND_IMAGE} {joined}', hide=hide)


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
    footnote, and LilyPond tagline) on one deliberately oversized page.
    bateau.3.html does the real fitting at load time: it finds the
    footer (always the last two top-level groups LilyPond draws), pulls
    it up to sit right after the real content -- closing the gap
    LilyPond leaves between them, since it glues the footer to the
    bottom margin of whatever height it's given, not to where the
    content ends -- and then crops to the result via the browser's own
    SVG getBBox().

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
        pages[0].rename(out)
    finally:
        wrapper.unlink(missing_ok=True)
        for leftover in [*DIST.glob("bateau.3-web*.midi"), *DIST.glob("bateau.3-web*.svg")]:
            leftover.unlink(missing_ok=True)

    print(
        f"Wrote {out} (uncropped, {page_height_mm}mm tall -- bateau.3.html "
        "closes the footer gap and crops at load time)"
    )


@task(pre=[lyrics, offsets])
def score(c, force=False):
    """dist/bateau.3.pdf + .midi + -1.midi, compiled from bateau.3.ly."""
    out = DIST / "bateau.3.pdf"
    if force or stale(out, *_score_sources()):
        DIST.mkdir(exist_ok=True)
        lilypond(c, "-dno-point-and-click", "-o dist/bateau.3", "/scores/bateau.3.ly")
        print(f"Wrote {out}, {DIST / 'bateau.3.midi'}, {DIST / 'bateau.3-1.midi'}")
    else:
        print(f"up to date: {out}")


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


@task(pre=[websvg, score, standalone], default=True)
def build(c):
    """Full pipeline: lyrics, offsets, web svg, pdf/midi, standalone."""


@task
def clean(c):
    """Remove build/ and dist/ -- everything there is regenerated by `invoke build`."""
    c.run(f"rm -rf {BUILD} {DIST}")
