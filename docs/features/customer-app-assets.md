# Customer app assets

Status: splash, notification icon and Play Store art done (2026-12-16).

- Regenerate: `python tools/brand/generate_customer.py` (needs `assets/brand/`; does not touch launcher icons or the vendor app).
- Splash background in the script must equal `AppColors.bg` (light and dark).
- Store art: `assets/store/customer/` (feature graphic, 4 screenshots at 1080x1920, `preview.png`).
- Screenshots were captured from a web build at 360x640, scale 3. They show mock data; retake once the backend is live.
- Notification icon `@drawable/ic_stat_scrapwale` and `@color/notification_color` are not referenced yet. Add them to the manifest when FCM is added, and keep them from resource shrinking.
- No in-app illustrations: screens must match the prototype.
- Verified: debug APK builds. Splash seen on a TECNO BG6 (Android 13, dark mode).
