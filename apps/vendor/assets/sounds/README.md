# Vendor alert sounds

One file per alert type. The files here are placeholders generated for this project (plain synthesized tones, no third-party audio).

| File | Alert | Android channel id |
|---|---|---|
| `new_order.wav` | New pickup request (rings until answered) | `new_orders` |
| `order_assigned.wav` | Admin assigned you a pickup | `order_assigned` |
| `order_cancelled.wav` | Customer cancelled a pickup | `order_cancelled` |
| `account.wav` | Account news (shop approved, documents) | `account` |

## Swapping in your own sounds
1. Replace a file here with yours. Keep the same file name. WAV, MP3 or OGG, ideally under 30 seconds (Android cuts alert sounds off at 30 s).
2. If the new file has a different extension (for example `.mp3`), update the `asset` path in `lib/data/alert_sounds.dart`, and delete the old `.wav` from `android/app/src/main/res/raw/` so two files do not share a name.
3. Run `tools/sync_alert_sounds.sh` to copy them to `android/app/src/main/res/raw/`, then rebuild.

## Phones that already have the app
Android fixes a notification channel's sound the first time the channel is created. A phone that already installed an earlier build keeps the old sound for that channel. To make a new sound reach everyone, change the channel id in `lib/data/alert_sounds.dart` and in `backend/src/notifications/sender.ts` (`OWN_CHANNEL`) together, for example `order_assigned` to `order_assigned_v2`. Inside the app (foreground) the new file plays straight away.
