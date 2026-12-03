# The LilyPond engine tasks.py's build pipeline runs everything
# through (see its lilypond() helper) -- not whatever `lilypond`
# happens to be on the host PATH, so the committed PDF/SVG and their
# "LilyPond vX.Y.Z" tagline consistently reflect one engine.
#
# Build from this directory:
#   docker build -t lilypond:2.27.5 -t lilypond:latest bateau/docker
#
# Official LilyPond binary distribution (linux-x86_64), the same kind of
# build lilypond.org itself ships -- not Debian's (often older) apt package.
#
# 2.27.5 is the current unstable/development series (odd minor number,
# per LilyPond's even=stable/odd=development versioning) -- latest per
# https://gitlab.com/lilypond/lilypond/-/releases as of this writing.
#
# trixie (Debian 13, current stable) over bookworm (12, oldstable):
# trivy on the full built image went from 115 HIGH + 1 CRITICAL to 66
# HIGH + 0 CRITICAL. Confirmed no layout change from the base-image
# swap (bar-numbers-aligned pixel comparison against a bookworm build
# of the same score, both identical LilyPond version) -- the remaining
# pixel differences are font-hinting/antialiasing noise from
# fontconfig/freetype's version bump, not a real shift.
FROM debian:trixie-slim

ARG LILYPOND_VERSION=2.27.5

# apt-get upgrade pulls in whatever security patches Debian has
# already released for packages baked into this base layer. Doesn't
# reach zero -- this container only ever runs as a local, ad-hoc CLI
# against your own .ly files, not a network service parsing untrusted
# input, so residual OS-level CVEs here aren't a meaningful exposure
# for that use -- but it's close to free, so keep doing it.
RUN apt-get update \
 && apt-get upgrade -y \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl ghostscript fontconfig \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL "https://gitlab.com/lilypond/lilypond/-/releases/v${LILYPOND_VERSION}/downloads/lilypond-${LILYPOND_VERSION}-linux-x86_64.tar.gz" \
      -o /tmp/lilypond.tar.gz \
 && tar xzf /tmp/lilypond.tar.gz -C /opt \
 && rm /tmp/lilypond.tar.gz \
 && ln -s /opt/lilypond-${LILYPOND_VERSION}/bin/lilypond /usr/local/bin/lilypond \
 && ln -s /opt/lilypond-${LILYPOND_VERSION}/bin/lilypond-book /usr/local/bin/lilypond-book \
 && ln -s /opt/lilypond-${LILYPOND_VERSION}/bin/midi2ly /usr/local/bin/midi2ly \
 && ln -s /opt/lilypond-${LILYPOND_VERSION}/bin/convert-ly /usr/local/bin/convert-ly \
 && lilypond --version

# Fontconfig's default fallback search in this minimal image has no font
# covering the circled verse-number digits (U+2460-2473, U+3251-3255)
# used in some scores -- urw-base35 (pulled in by ghostscript) is Latin
# text only. Without a fallback, LilyPond/Ghostscript silently drop
# those glyphs. circled-numbers.ttf is a ~7.5KB Noto Sans SC subset
# (same two Unicode blocks, one font so both ranges share one look)
# produced via Google Fonts' css2 text-subsetting API; installing it
# anywhere fontconfig scans is enough -- fontconfig's automatic glyph
# fallback finds it for those codepoints regardless of family name, no
# alias/config needed.
COPY fonts/circled-numbers.ttf /usr/share/fonts/truetype/circled-numbers/
RUN fc-cache -f

WORKDIR /scores
ENTRYPOINT ["lilypond"]
