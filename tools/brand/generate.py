"""Regenerate logo, app icons and web icons:  python tools/brand/generate.py
Colours and rules come from docs/brand-guidelines.md and assets/design-tokens.json."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / "assets/brand"
FONT = BRAND / "fonts/Poppins-SemiBold.ttf"
C = json.loads((ROOT / "assets/design-tokens.json").read_text(encoding="utf-8"))["primitive"]["color"]
TEAL, GREEN = C["teal"]["800"], C["green"]["500"]

tt = TTFont(FONT)
glyphs, cmap, UPM = tt.getGlyphSet(), tt.getBestCmap(), tt["head"].unitsPerEm

def path(ch):
    g = glyphs[cmap[ord(ch)]]
    p, b = SVGPathPen(glyphs), BoundsPen(glyphs)
    g.draw(p); g.draw(b)
    return p.getCommands(), b.bounds, g.width

# ---- wordmark: (char, x, baseline_y, scale, colour), in font units
def layout(a, b, tm):
    out, x = [], 0
    for i, ch in enumerate("Scrapwale"):
        out.append((ch, x, 0, 1.0, a if i < 5 else b))
        x += path(ch)[2] - 0.01 * UPM
    x += 0.09 * UPM
    for ch in "TM":
        out.append((ch, x, 0.40 * UPM, 0.30, tm))
        x += path(ch)[2] * 0.30
    cap = path("S")[1][3]
    pad = cap                                   # clear space = height of the S
    top, bottom = cap + pad, path("p")[1][1] - pad
    return out, (-pad, bottom, x + pad, top)

def wordmark_svg(items, box):
    x0, y0, x1, y1 = box
    body = "".join(f'<path fill="{c}" transform="translate({x:.1f} {-y:.1f}) scale({s} {-s})" d="{path(ch)[0]}"/>'
                   for ch, x, y, s, c in items)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.0f} {-y1:.0f} {x1-x0:.0f} {y1-y0:.0f}" '
            f'role="img" aria-label="Scrapwale">{body}</svg>\n')

def wordmark_png(items, box, width):
    x0, y0, x1, y1 = box
    ss = 3
    k = width * ss / (x1 - x0)
    im = Image.new("RGBA", (width * ss, round((y1 - y0) * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for ch, x, y, s, c in items:
        d.text(((x - x0) * k, (y1 - y) * k), ch, font=ImageFont.truetype(str(FONT), k * UPM * s), fill=c, anchor="ls")
    return im.resize((width, round(im.height / ss)), Image.LANCZOS)

# ---- monogram: S centred, `h` = S height as a fraction of the canvas
def icon(size, h, bg=TEAL, radius=0.0, fg=GREEN):
    ss = 4; n = size * ss
    im = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg:
        d.rounded_rectangle([0, 0, n - 1, n - 1], radius=radius * n, fill=bg)
    _, (bx0, by0, bx1, by1), _ = path("S")
    k = h * n / (by1 - by0)
    d.text((n / 2 - (bx0 + bx1) / 2 * k, n / 2 + (by0 + by1) / 2 * k), "S",
           font=ImageFont.truetype(str(FONT), k * UPM), fill=fg, anchor="ls")
    return im.resize((size, size), Image.LANCZOS)

def icon_svg(radius=14):
    d, (x0, y0, x1, y1), _ = path("S")
    k = 64 * 0.60 / (y1 - y0)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="{radius}" fill="{TEAL}"/>'
            f'<path fill="{GREEN}" transform="translate({32-(x0+x1)/2*k:.3f} {32+(y0+y1)/2*k:.3f}) scale({k:.5f} {-k:.5f})" d="{d}"/></svg>\n')

def save(im, p, opaque=False):
    p.parent.mkdir(parents=True, exist_ok=True)
    (im.convert("RGB") if opaque else im).save(p)

def text(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(s, encoding="utf-8", newline="\n")

# ---- logo files
for name, cols in {"light": (C["green"]["700"], C["blue"]["700"], C["neutral"]["600"]),
                   "dark": (C["green"]["400"], C["blue"]["300"], C["teal"]["100"])}.items():
    items, box = layout(*cols)
    text(BRAND / f"wordmark-{name}.svg", wordmark_svg(items, box))
    save(wordmark_png(items, box, 1600), BRAND / f"wordmark-{name}.png")
text(BRAND / "monogram.svg", icon_svg())
save(icon(1024, 0.56, radius=0.22), BRAND / "monogram.png")
save(icon(1024, 0.56), BRAND / "app-icon-1024.png", opaque=True)
save(icon(512, 0.56), BRAND / "play-store-icon-512.png")

# ---- Android + web icons, identical for both apps (they differ by name)
DENSITY = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
ADAPTIVE = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"""
for app in ("customer", "vendor"):
    res = ROOT / f"apps/{app}/android/app/src/main/res"
    for d, f in DENSITY.items():
        save(icon(round(48 * f), 0.60, radius=0.22), res / f"mipmap-{d}/ic_launcher.png")
        save(icon(round(108 * f), 0.44, bg=None), res / f"mipmap-{d}/ic_launcher_foreground.png")
    text(res / "mipmap-anydpi-v26/ic_launcher.xml", ADAPTIVE)
    text(res / "values/ic_launcher_background.xml",
         f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{TEAL}</color>\n</resources>\n')
    web = ROOT / f"apps/{app}/web"
    save(icon(32, 0.66, radius=0.22), web / "favicon.png")
    for s in (192, 512):
        save(icon(s, 0.56, radius=0.22), web / f"icons/Icon-{s}.png")
        save(icon(s, 0.46), web / f"icons/Icon-maskable-{s}.png")
    m = web / "manifest.json"
    if m.exists():
        s = m.read_text(encoding="utf-8").replace("#0175C2", TEAL)
        text(m, s)
text(ROOT / "landing/public/favicon.svg", icon_svg())
print("ok")
