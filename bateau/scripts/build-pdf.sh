#!/usr/bin/env bash
# Build dist/bateau.3.pdf (+ its MIDI files) via the Dockerized LilyPond
# (scripts/lilypond-docker), so the committed PDF/MIDI and their
# "LilyPond vX.Y.Z" tagline consistently reflect that one engine instead
# of whatever `lilypond` happens to be on the host PATH.
#
# Usage: ./scripts/build-pdf.sh   (run from the bateau/ directory)
set -euo pipefail
cd "$(dirname "$0")/.."

NAME=bateau.3
DIST_DIR=dist

mkdir -p "$DIST_DIR"

# Absolute input path, container-side (lilypond-docker mounts this
# directory at /scores): lilypond's Linux binary changes its own cwd to
# the -o directory before resolving the input filename, so a relative
# one (found fine by native macOS lilypond) fails to resolve here.
scripts/lilypond-docker -dno-point-and-click -o "$DIST_DIR/$NAME" "/scores/$NAME.ly"

echo "Wrote $DIST_DIR/$NAME.pdf, $DIST_DIR/$NAME.midi, $DIST_DIR/$NAME-1.midi"
