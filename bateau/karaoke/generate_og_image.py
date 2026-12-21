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

Usage:
    python3 generate_og_image.py
    python3 generate_og_image.py --seek-seconds 37 --zoom 1.1
"""
import argparse
import http.client
import http.server
import socketserver
import threading
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
NGINX_BASE = "http://localhost:2021/bateau/karaoke"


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


def shoot(url: str, *, width, height, zoom, seek_seconds, wait_seconds, use_seek, raw_png):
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

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(
            viewport={"width": eff_width, "height": eff_height},
            device_scale_factor=zoom,
        )
        # Matches index.html's own forcedTheme localStorage key, read by its
        # inline <head> script before first paint -- an init script (not a
        # post-load page.evaluate) so dark mode is already in effect for
        # that very first paint, regardless of the machine's own OS/browser
        # color-scheme preference.
        page.add_init_script("localStorage.setItem('forcedTheme', 'dark')")
        page.goto(url, wait_until="load")
        page.wait_for_function(
            "() => { const a = document.getElementById('audio');"
            " return a && !isNaN(a.duration) && a.duration > 0; }",
            timeout=15000,
        )

        if use_seek:
            page.evaluate(f"window.Karaoke.seekTo({seek_seconds})")
            page.wait_for_timeout(900)  # let the cylinder's own CSS transition settle
        else:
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
    p.add_argument(
        "--seek-seconds",
        type=float,
        # Bar 92 (textStartBar 9 + line index 83), the start of verse 84,
        # "Je regrette l'Europe aux anciens parapets !" -- computed from
        # KARAOKE_CONFIG's own bar1Time/lastBarTime, not the audio file
        # directly.
        default=318.48,
        help="audio.currentTime to jump to (nginx path only)",
    )
    p.add_argument(
        "--wait-seconds",
        type=float,
        default=318.48,
        help="real-time playback duration before pausing (local-server fallback only)",
    )
    p.add_argument(
        "--force-local-server",
        action="store_true",
        help="skip the nginx check, always spin up the throwaway local server",
    )
    p.add_argument("--quality", type=int, default=88, help="JPEG quality")
    p.add_argument("-o", "--output", default=str(HERE / "og-image.jpg"))
    args = p.parse_args()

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
            httpd = serve_locally(HERE, args.port)
            url = f"http://127.0.0.1:{args.port}/index.html"
            use_seek = False

        shoot(
            url,
            width=args.width,
            height=args.height,
            zoom=args.zoom,
            seek_seconds=args.seek_seconds,
            wait_seconds=args.wait_seconds,
            use_seek=use_seek,
            raw_png=raw_png,
        )

        im = Image.open(raw_png).convert("RGB")
        im.save(args.output, quality=args.quality)
        print(f"Wrote {args.output} ({im.size[0]}x{im.size[1]})")
    finally:
        if httpd is not None:
            httpd.shutdown()
        raw_png.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
