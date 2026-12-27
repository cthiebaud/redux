#!/usr/bin/env python3
"""Regenerate og-image.jpg from the live karaoke page.

Loads index.html in headless Chrome (via Playwright) and screenshots it
at the declared og:image size, positioned at a specific lyric.

Two ways to reach the page:
- nginx already serves this whole repo at localhost:2021 (see
  /usr/local/etc/nginx/nginx.conf) and, being a real web server, handles
  HTTP Range requests -- so audio.currentTime seeking works and we can
  jump straight to --seek-seconds.
- If that's not running, falls back to a throwaway local http.server.
  Python's http.server has no Range support, so seeking silently fails
  there (audio.currentTime reverts to 0) -- the workaround is to
  actually call play() and wait --wait-seconds in real time instead.

--zoom (default 1.0 = off) reproduces the browser's own Cmd/Ctrl-+ zoom:
renders at a proportionally smaller viewport and supersamples back up
to --width x --height, so layout reflows the way real zoom does
instead of the page just getting cropped.

Every CLI flag below has a concrete, hardcoded default matching the live
page's own out-of-the-box behavior (never "whatever was left over from a
previous run") -- each invocation launches a brand new, throwaway browser
profile anyway, and the page's own URL always carries `?reset=1` on top of
that, wiping this song's own localStorage prefs and IndexedDB recordings
before anything else runs. There is no flag to opt out of that: this
script's whole point is a reproducible still frame, not a snapshot of
whatever state a real visitor left behind.

Usage:
    python3 generate_og_image.py
    python3 generate_og_image.py --quatrain 10
    python3 generate_og_image.py --seek-seconds 37 --zoom 1.1
    python3 generate_og_image.py --mute-vocal --bg-tint --balance 70
    python3 generate_og_image.py --show-command  # how was og-image.jpg made?
"""
import argparse
import http.client
import http.server
import shlex
import socketserver
import sys
import threading
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
SONG_ROOT = HERE.parent  # this script lives in scripts/; index.html/og-image.jpg live one level up
NGINX_BASE = "http://localhost:2021/bateau/karaoke"

# Bar 92 (textStartBar 9 + line index 83), the start of verse 84, "Je
# regrette l'Europe aux anciens parapets !" -- computed from
# KARAOKE_CONFIG's own bar1Time/lastBarTime, not the audio file directly.
# Shared by --seek-seconds and --wait-seconds so both paths (nginx/local
# fallback) land on the same frame by default.
DEFAULT_SEEK_SECONDS = 318.48


def nginx_reachable() -> bool:
    try:
        conn = http.client.HTTPConnection("localhost", 2021, timeout=1)
        conn.request("HEAD", "/bateau/karaoke/index.html")
        ok = conn.getresponse().status == 200
        conn.close()
        return ok
    except OSError:
        return False


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    """Silences request logging and the BrokenPipeError tracebacks that
    fire whenever Chrome cancels an in-flight audio fetch (normal here:
    play() starts several, and most get superseded or cut off by
    pause())."""

    def log_message(self, *a):
        pass

    def handle_one_request(self):
        try:
            super().handle_one_request()
        except (BrokenPipeError, ConnectionResetError):
            pass


class ReusableTCPServer(socketserver.TCPServer):
    # Without this, a just-closed socket lingers in TIME_WAIT and the
    # next run fails to bind the same port for a minute or so.
    allow_reuse_address = True


def serve_locally(directory: Path, port: int) -> socketserver.TCPServer:
    handler = lambda *a, **kw: QuietHandler(*a, directory=str(directory), **kw)
    httpd = ReusableTCPServer(("127.0.0.1", port), handler)
    httpd.handle_error = lambda *a: None
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


# Mirrors karaoke.js's own barInfo() bar<->quatrain/verse mapping (pure
# integer arithmetic, no timing involved) so a quatrain/verse/measure
# number resolves to the exact same bar the live page's own phase-table
# would show for it. Run in-browser, not re-derived in Python, since it
# needs KARAOKE_CONFIG's own textStartBar -- the one place that lives.
_BAR_NUMBER_JS = """([quatrain, vers, mesure]) => {
  const textStartBar = window.KARAOKE_CONFIG.textStartBar;
  return quatrain !== null ? textStartBar + (quatrain - 1) * 4
    : vers !== null ? textStartBar + (vers - 1)
    : mesure;
}"""

# Only used for the local-server real-time-playback fallback below, which
# has no bar-exact equivalent of jumpToBar (there's nothing to "jump" --
# it has to actually play forward to get there). Mirrors karaoke.js's own
# barStartTime()/SECONDS_PER_BAR math.
_TIME_FOR_BAR_JS = """(bar) => {
  const cfg = window.KARAOKE_CONFIG;
  const textStartBar = cfg.textStartBar;
  const totalBars = textStartBar + cfg.lines.length + 3;
  const bar1Time = cfg.bar1Time;
  const secondsPerBar = (cfg.lastBarTime - bar1Time) / (totalBars - 1);
  return bar1Time + (bar - 1) * secondsPerBar;
}"""


def shoot(url, *, width, height, zoom, theme, record,
          mute_instrumental, mute_vocal, bg_image, bg_tint, balance,
          quatrain, vers, mesure, seek_seconds, wait_seconds,
          use_seek, raw_png):
    # Real browser zoom (Cmd/Ctrl-+) doesn't rescale an already-laid-out
    # page -- it shrinks the *effective* CSS viewport, so layout reflows
    # with less room (same as a narrower window), then renders that at
    # higher pixel density to fill the same physical window size. CSS
    # `zoom` on <html> was tried first and is NOT the same thing: it
    # scales the page in place without changing window.innerWidth, so
    # fixed/absolutely-positioned controls sized or placed against the
    # original (unshrunk) viewport end up pushed past the edges. Setting
    # a smaller viewport + a matching larger device_scale_factor
    # reproduces real zoom instead: Chromium reflows at the smaller
    # viewport and supersamples the output back up to width x height.
    eff_width = round(width / zoom)
    eff_height = round(height / zoom)

    # record/reset are query-string-gated features (record.js's own
    # ?record=, karaoke.js's own ?reset=) checked before those scripts do
    # anything else -- set here, in the URL, rather than via click/keypress
    # after load. reset=1 is always on (see module docstring): this run's
    # browser profile is already brand new, this just makes the *page's
    # own* state just as fresh.
    query = ["reset=1"]
    if record:
        query.append("record=1")
    url = f"{url}?{'&'.join(query)}"

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(
            viewport={"width": eff_width, "height": eff_height},
            device_scale_factor=zoom,
        )
        # Matches index.html's own forcedTheme localStorage key, read by its
        # inline <head> script before first paint -- an init script (not a
        # post-load page.evaluate) so the chosen theme is already in effect
        # for that very first paint, regardless of the machine's own
        # OS/browser color-scheme preference.
        page.add_init_script(f"localStorage.setItem('forcedTheme', '{theme}')")
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => { const a = document.getElementById('audio');"
            " return a && !isNaN(a.duration) && a.duration > 0; }",
            timeout=15000,
        )

        # Toggle buttons (KeyM/KeyT/KeyB/KeyI): aria-pressed is each one's
        # own on/off signal (karaoke.js) -- click only if the live state
        # doesn't already match what was asked for, same end result as
        # pressing the matching shortcut, just idempotent. Always run,
        # even at each flag's own default value: no flag here is allowed
        # to silently mean "leave whatever's already there".
        def set_pressed(selector, desired_pressed):
            page.evaluate(
                """([selector, desired]) => {
                    const el = document.querySelector(selector);
                    if ((el.getAttribute('aria-pressed') === 'true') !== desired) el.click();
                }""",
                [selector, desired_pressed],
            )

        set_pressed("#muteInstrumental", mute_instrumental)
        set_pressed("#muteVocal", mute_vocal)
        # #bgImageToggleBtn/#bgTintToggleBtn live in manage.html's own
        # iframe (lazy-loaded on first offcanvas open), not this document --
        # window.Karaoke exposes a direct setter instead of a selector.
        page.evaluate(f"window.Karaoke.setBgImageVisible({str(bg_image).lower()})")
        page.evaluate(f"window.Karaoke.setBgTintVisible({str(bg_tint).lower()})")

        # #balanceSlider has no absolute-set keyboard shortcut (only
        # ArrowUp/Down nudge it live) -- set directly instead of pressing
        # an arrow key balance/step-size times.
        page.evaluate(
            """(v) => {
                const el = document.getElementById('balanceSlider');
                el.value = v;
                el.dispatchEvent(new Event('input'));
            }""",
            balance,
        )

        want_bar = quatrain is not None or vers is not None or mesure is not None

        if use_seek:
            if want_bar:
                # jumpToBar renders the exact bar it's given directly
                # (karaoke.js's own stepTo(), same as the phase-table's nav
                # buttons/Home/End) -- never reconstructs it from
                # audio.currentTime the way seekTo() does, so there's no
                # floating-point boundary to land on the wrong side of.
                bar = page.evaluate(_BAR_NUMBER_JS, [quatrain, vers, mesure])
                page.evaluate("(bar) => window.Karaoke.jumpToBar(bar)", bar)
            else:
                page.evaluate(f"window.Karaoke.seekTo({seek_seconds})")
            page.wait_for_timeout(900)  # let the cylinder's own CSS transition settle
        else:
            if want_bar:
                bar = page.evaluate(_BAR_NUMBER_JS, [quatrain, vers, mesure])
                wait_seconds = page.evaluate(_TIME_FOR_BAR_JS, bar)
            page.evaluate("window.Karaoke.play()")
            page.wait_for_timeout(int(wait_seconds * 1000))
            page.evaluate("window.Karaoke.pause()")
            page.wait_for_timeout(200)

        page.screenshot(path=str(raw_png))
        browser.close()


def main():
    p = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    p.add_argument("--port", type=int, default=8731, help="fallback local server port")
    p.add_argument("--width", type=int, default=2400, help="must match og:image:width")
    p.add_argument("--height", type=int, default=1260, help="must match og:image:height")
    p.add_argument("--zoom", type=float, default=1.0, help="browser zoom, e.g. 1.5 = 150%%")

    p.add_argument("--theme", choices=["dark", "light", "neutral"], default="dark",
                    help="forced theme (KeyC's own toggle); set before first paint")
    p.add_argument("--record", action="store_true",
                    help="?record=1 -- opt into the whole 'record yourself' feature "
                         "(off by default, same as the live page)")

    p.add_argument("--mute-instrumental", action=argparse.BooleanOptionalAction, default=False,
                    help="KeyM (default: unmuted, same as the live page)")
    p.add_argument("--mute-vocal", action=argparse.BooleanOptionalAction, default=True,
                    help="KeyT -- the lyric/\"Texte\" track (default: muted, same as the live page)")
    p.add_argument("--bg-image", action=argparse.BooleanOptionalAction, default=True,
                    help="KeyB (default: shown, same as the live page)")
    p.add_argument("--bg-tint", action=argparse.BooleanOptionalAction, default=False,
                    help="KeyI (default: hidden, same as the live page)")
    p.add_argument("--balance", type=int, choices=range(0, 101), metavar="0-100", default=50,
                    help="music/voice balance slider (ArrowUp/Down nudge it live; this sets it directly)")

    pos_group = p.add_mutually_exclusive_group()
    pos_group.add_argument("--quatrain", type=int, default=None,
                            help="jump to this quatrain's first verse (1-25)")
    pos_group.add_argument("--vers", type=int, default=None,
                            help="jump to this verse, counted straight through the poem (1-100)")
    pos_group.add_argument("--mesure", type=int, default=None,
                            help="jump to this bar/measure number -- matches the page's own "
                                 "\"Mesure\" column directly")
    pos_group.add_argument(
        "--seek-seconds",
        type=float,
        default=DEFAULT_SEEK_SECONDS,
        help="audio.currentTime to jump to directly (nginx path only)",
    )

    p.add_argument(
        "--wait-seconds",
        type=float,
        default=DEFAULT_SEEK_SECONDS,
        help="real-time playback duration before pausing (local-server fallback only); "
             "overridden automatically when --quatrain/--vers/--mesure is used",
    )
    p.add_argument(
        "--force-local-server",
        action="store_true",
        help="skip the nginx check, always spin up the throwaway local server",
    )
    p.add_argument("--quality", type=int, default=88, help="JPEG quality")
    p.add_argument("-o", "--output", default=str(SONG_ROOT / "og-image.jpg"))
    p.add_argument(
        "--show-command", action="store_true",
        help="print the exact command line --output's own JPEG was generated "
             "with (embedded in its JPEG comment, see below), then exit -- "
             "no browser launched, no image written",
    )
    args = p.parse_args()

    if args.show_command:
        with Image.open(args.output) as im:
            print(im.info.get("comment", b"").decode() or "(no embedded command found)")
        return

    raw_png = HERE / "_og-image-raw.png"
    httpd = None

    try:
        if not args.force_local_server and nginx_reachable():
            print(f"Using nginx at {NGINX_BASE} (Range-capable -> instant seek)")
            url = f"{NGINX_BASE}/index.html"
            use_seek = True
        else:
            print(f"nginx not reachable, serving locally on :{args.port} instead "
                  f"(no Range support -> real-time playback)")
            httpd = serve_locally(SONG_ROOT, args.port)
            url = f"http://127.0.0.1:{args.port}/index.html"
            use_seek = False

        shoot(
            url,
            width=args.width,
            height=args.height,
            zoom=args.zoom,
            theme=args.theme,
            record=args.record,
            mute_instrumental=args.mute_instrumental,
            mute_vocal=args.mute_vocal,
            bg_image=args.bg_image,
            bg_tint=args.bg_tint,
            balance=args.balance,
            quatrain=args.quatrain,
            vers=args.vers,
            mesure=args.mesure,
            seek_seconds=args.seek_seconds,
            wait_seconds=args.wait_seconds,
            use_seek=use_seek,
            raw_png=raw_png,
        )

        im = Image.open(raw_png).convert("RGB")
        # Embedded as a plain JPEG comment (not EXIF -- no extra dependency,
        # and Pillow round-trips it natively, see --show-command above), so
        # the exact invocation survives alongside the file itself instead of
        # living only in a chat log or a shell's own history.
        im.save(args.output, quality=args.quality, comment=shlex.join(sys.argv).encode())
        print(f"Wrote {args.output} ({im.size[0]}x{im.size[1]})")
    finally:
        if httpd is not None:
            httpd.shutdown()
        raw_png.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
