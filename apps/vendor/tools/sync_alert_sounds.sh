#!/bin/sh
# Copies the alert sounds in assets/sounds to where Android reads them for notification channels.
# Run after swapping a file, then rebuild. Names must stay lowercase with underscores.
set -e
cd "$(dirname "$0")/.."
for f in assets/sounds/*.wav assets/sounds/*.mp3 assets/sounds/*.ogg; do
  [ -f "$f" ] && cp "$f" android/app/src/main/res/raw/
done
echo "Synced alert sounds to android/app/src/main/res/raw"
