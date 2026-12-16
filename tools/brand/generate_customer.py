"""Customer-only assets: native splash, notification icon, Play feature graphic.

    python tools/brand/generate_customer.py

Separate from generate.py so running it never rewrites the launcher icons or the vendor app.
Needs assets/brand/ (wordmarks and font) from generate.py. Screenshots are captured from the
running app, not drawn here."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / "assets/brand"
STORE = ROOT / "assets/store/customer"
RES = ROOT / "apps/customer/android/app/src/main/res"
FONT = str(BRAND / "fonts/Poppins-SemiBold.ttf")
C = json.loads((ROOT / "assets/design-tokens.json").read_text(encoding="utf-8"))["primitive"]["color"]
TEAL, GREEN = C["teal"]["800"], C["green"]["500"]
# Must equal AppColors.bg in lib/core/theme/app_theme.dart, or the splash flashes at handoff.
BG_LIGHT, BG_DARK = "#FFFFFF", "#0A2C33"
DENSITY = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

XML = '<?xml version="1.0" encoding="utf-8"?>\n'


def save(im, p):
    p.parent.mkdir(parents=True, exist_ok=True)
    im.save(p)


def text(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(XML + s, encoding="utf-8", newline="\n")


def letter(canvas, h, fill, cx=None, cy=None):
    """Draw the monogram S, `h` pixels tall, centred on (cx, cy)."""
    cx = canvas.width / 2 if cx is None else cx
    cy = canvas.height / 2 if cy is None else cy
    probe = ImageFont.truetype(FONT, 1000)
    x0, y0, x1, y1 = probe.getbbox("S")
    font = ImageFont.truetype(FONT, 1000 * h / (y1 - y0))
    x0, y0, x1, y1 = font.getbbox("S")
    ImageDraw.Draw(canvas).text((cx - (x0 + x1) / 2, cy - (y0 + y1) / 2), "S", font=font, fill=fill)


def wordmark(variant, width):
    im = Image.open(BRAND / f"wordmark-{variant}.png").convert("RGBA")
    im = im.crop(im.getbbox())
    return im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)


# ---- native splash
def splash():
    for d, f in DENSITY.items():
        # Android 11 and lower: the wordmark, as on the Flutter splash screen.
        save(wordmark("light", round(168 * f)), RES / f"drawable-{d}/splash_wordmark.png")
        save(wordmark("dark", round(168 * f)), RES / f"drawable-night-{d}/splash_wordmark.png")
        # Android 12+: system splash. 288dp canvas, only the middle 192dp circle is visible.
        n, ss = round(288 * f), 4
        im = Image.new("RGBA", (n * ss, n * ss), (0, 0, 0, 0))
        r = 80 * f * ss
        mid = n * ss / 2
        ImageDraw.Draw(im).ellipse([mid - r, mid - r, mid + r, mid + r], fill=TEAL)
        letter(im, r * 1.05, GREEN)
        save(im.resize((n, n), Image.LANCZOS), RES / f"drawable-{d}/splash_icon.png")

    launch = ('<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n'
              '    <item android:drawable="@color/splash_background" />\n'
              '    <item>\n'
              '        <bitmap android:gravity="center" android:src="@drawable/splash_wordmark" />\n'
              '    </item>\n'
              '</layer-list>\n')
    for folder in ("drawable", "drawable-v21"):
        text(RES / folder / "launch_background.xml", launch)
    for folder, color in (("values", BG_LIGHT), ("values-night", BG_DARK)):
        text(RES / folder / "splash_colors.xml",
             f'<resources>\n    <color name="splash_background">{color}</color>\n</resources>\n')
    for folder, parent in (("values-v31", "Light"), ("values-night-v31", "Black")):
        text(RES / folder / "styles.xml",
             '<resources>\n'
             f'    <style name="LaunchTheme" parent="@android:style/Theme.{parent}.NoTitleBar">\n'
             '        <item name="android:windowBackground">@drawable/launch_background</item>\n'
             '        <item name="android:windowSplashScreenBackground">@color/splash_background</item>\n'
             '        <item name="android:windowSplashScreenAnimatedIcon">@drawable/splash_icon</item>\n'
             '    </style>\n'
             f'    <style name="NormalTheme" parent="@android:style/Theme.{parent}.NoTitleBar">\n'
             '        <item name="android:windowBackground">?android:colorBackground</item>\n'
             '    </style>\n'
             '</resources>\n')


# ---- notification small icon: white on transparent, 24dp with 2dp padding
def notification():
    for d, f in DENSITY.items():
        n, ss = round(24 * f), 8
        im = Image.new("RGBA", (n * ss, n * ss), (0, 0, 0, 0))
        letter(im, 19 * f * ss, "#FFFFFF")
        save(im.resize((n, n), Image.LANCZOS), RES / f"drawable-{d}/ic_stat_scrapwale.png")
    text(RES / "values/notification_color.xml",
         f'<resources>\n    <color name="notification_color">{GREEN}</color>\n</resources>\n')


# ---- Play Store feature graphic, 1024x500, no alpha
def feature_graphic():
    ss = 3
    im = Image.new("RGB", (1024 * ss, 500 * ss), TEAL)
    d = ImageDraw.Draw(im)
    s = lambda *v: [x * ss for x in v]
    mark = wordmark("dark", 340 * ss)
    im.paste(mark, (64 * ss, 92 * ss), mark)
    head = ImageFont.truetype(FONT, 46 * ss)
    for i, line in enumerate(("Sell your scrap", "without leaving home.")):
        d.text(s(64, 212 + i * 62), line, font=head, fill="#FFFFFF")
    d.text(s(64, 360), "See rates first. Pickup at your time.",
           font=ImageFont.truetype(FONT, 22 * ss), fill=C["teal"]["100"])

    # flat pickup cart with paper bundles and metal, brand colours only
    d.ellipse(s(600, 60, 980, 440), fill="#144B55")
    box = lambda xy, r, c: d.rounded_rectangle(s(*xy), radius=r * ss, fill=c)
    box((668, 214, 756, 292), 10, C["green"]["400"])      # paper bundle
    box((706, 214, 718, 292), 0, "#FFFFFF")
    box((764, 184, 834, 292), 14, C["blue"]["300"])       # can
    box((764, 208, 834, 216), 0, C["blue"]["500"])
    box((764, 260, 834, 268), 0, C["blue"]["500"])
    box((840, 238, 902, 292), 10, C["teal"]["100"])       # carton
    box((865, 238, 877, 292), 0, "#FFFFFF")
    box((646, 290, 924, 340), 14, GREEN)                  # cart bed
    d.line(s(920, 306, 952, 250, 968, 250), fill=GREEN, width=12 * ss, joint="curve")
    for cx in (704, 866):
        d.ellipse(s(cx - 34, 322, cx + 34, 390), fill="#FFFFFF")
        d.ellipse(s(cx - 14, 342, cx + 14, 370), fill=TEAL)
    STORE.mkdir(parents=True, exist_ok=True)
    im.resize((1024, 500), Image.LANCZOS).save(STORE / "feature-graphic-1024x500.png")


if __name__ == "__main__":
    splash()
    notification()
    feature_graphic()
    print("ok")
