"""Regenerates the Microsoft Store display art in store-listing/ from the app's icon.

    python msix/generate-store-art.py        (or npm run msix:art)

Writes:
  AppTile.<n>x<n>.png              app logo tiles (300, 150, 71)
  BoxArt.<n>x<n>.png               1:1 box art, 1x and 2x (icon + name + tagline)
  PosterArt.<w>x<h>.png            2:3 poster art, 1x and 2x
  KeyArt.584x800.png               3:4 key art
  HeroArt.<w>x<h>.png              16:9 hero art, 1x and 2x, built around the real instances screenshot
and screenshots/1-cover.png, the 1x hero art again as the first screenshot: the Store's thumbnail cover.

Same layout as the generators of the desktop_apps repository, in this app's colours: the navy of the
README banner with its faint dots, and "AI" in the light blue of the icon. Needs Pillow and the Segoe UI
fonts that ship with Windows. Change the wording or colours here and re-run; do not hand-edit the PNGs.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageOps

APP = Path(__file__).resolve().parent
ICON = APP.parent / "build" / "icon.png"
SCREENSHOT = APP / "store-listing" / "screenshots" / "2-instances.png"
COVER = APP / "store-listing" / "screenshots" / "1-cover.png"
OUT = APP / "store-listing"

FONTS = Path("C:/Windows/Fonts")
BOLD, SEMIBOLD, REGULAR = FONTS / "segoeuib.ttf", FONTS / "seguisb.ttf", FONTS / "segoeui.ttf"

EDGE = (10, 15, 31)     # vignette, the dark end of the README banner
MID = (38, 62, 158)     # glow behind the icon, its front blue taken down to navy
DOTS = (200, 212, 255)  # the banner's dots, drawn very faintly over the background
BLUE = (179, 192, 246)  # the icon's back square: "AI" in the name, and the badge
WHITE = (247, 249, 252)
SOFT = (201, 211, 240)
INK = (14, 20, 44)

NAME = [("AI ", BLUE), ("Instances", WHITE)]
TAGLINE = "Work and personal accounts of your AI coding tools. Side by side."
BADGE = "Own login  •  Own settings  •  Own history"


def font(path, size):
    from PIL import ImageFont
    return ImageFont.truetype(str(path), max(1, round(size)))


# ---------- background, icon, screenshot ----------

def background(w, h, cx=0.5, cy=0.4, spread=1.5):
    """Dark vignette with a soft blue glow centred on (cx, cy), as fractions of the canvas, under faint dots."""
    glow = ImageOps.invert(Image.radial_gradient("L")).resize((round(w * spread), round(h * spread)), Image.BICUBIC)
    canvas = Image.new("RGB", (w, h), EDGE)
    canvas.paste(Image.new("RGB", glow.size, MID), (round(w * cx - glow.width / 2), round(h * cy - glow.height / 2)), glow)
    canvas = canvas.convert("RGBA")
    dots = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(dots)
    step = max(w, h) / 54
    radius = max(1, step / 22)
    for i in range(1, round(w / step) + 1):
        for j in range(1, round(h / step) + 1):
            x, y = i * step, j * step
            d.ellipse((x - radius, y - radius, x + radius, y + radius), fill=(*DOTS, 30))
    canvas.alpha_composite(dots)
    return canvas


def with_shadow(base, layer, x, y, blur, dy, opacity):
    """Composite `layer` (RGBA) onto `base` at x, y with a soft drop shadow underneath."""
    shadow = Image.new("RGBA", base.size, (0, 0, 0, 0))
    alpha = layer.getchannel("A").point(lambda a: int(a * opacity))
    shadow.paste((0, 0, 0, 255), (x, y + dy), alpha)
    base.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(blur)))
    base.alpha_composite(layer, (x, y))


def place_icon(img, size, x, y, k):
    icon = Image.open(ICON).convert("RGBA").resize((round(size * k), round(size * k)), Image.LANCZOS)
    halo = Image.new("RGBA", img.size, (0, 0, 0, 0))
    halo.paste((*BLUE, 70), (round(x * k), round(y * k)), icon.getchannel("A"))
    img.alpha_composite(halo.filter(ImageFilter.GaussianBlur(size * k * 0.09)))
    with_shadow(img, icon, round(x * k), round(y * k), size * k * 0.05, round(size * k * 0.04), 0.55)


def rounded(im, radius):
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), radius, fill=255)
    out = im.convert("RGBA")
    out.putalpha(mask)
    return out


# ---------- text ----------

def tokens(runs):
    return [(word, color) for text, color in runs for word in text.split()]


def line_width(f, toks):
    return f.getlength(" ".join(w for w, _ in toks))


def split_lines(toks, f, max_w, by_sentence=False):
    """One line if it fits, else the two-line split with the narrowest widest line (after a full stop if possible)."""
    if line_width(f, toks) <= max_w or len(toks) < 2:
        return [toks]
    widest = lambda i: max(line_width(f, toks[:i]), line_width(f, toks[i:]))
    if by_sentence:
        stops = [i for i in range(1, len(toks)) if toks[i - 1][0].endswith(".") and widest(i) <= max_w]
        if stops:
            best = min(stops, key=widest)
            return [toks[:best], toks[best:]]
    best = min(range(1, len(toks)), key=widest)
    return [toks[:best], toks[best:]]


def fit_title(toks, path, start, max_w, single_ratio=0.72):
    """Largest size (<= start) at which the title fits; stays on one line unless that would shrink it below single_ratio."""
    size = start
    while size > 20:
        f = font(path, size)
        if line_width(f, toks) <= max_w:
            if size >= start * single_ratio:
                return size, [toks]
            break
        size -= 2
    size = start
    while size > 20:
        f = font(path, size)
        lines = split_lines(toks, f, max_w)
        if len(lines) == 2 and max(line_width(f, ln) for ln in lines) <= max_w:
            return size, lines
        size -= 2
    return size, [toks]


def sentences(toks):
    lines, cur = [], []
    for tok in toks:
        cur.append(tok)
        if tok[0].endswith("."):
            lines.append(cur)
            cur = []
    return lines + ([cur] if cur else [])


def fit_text(text, path, start, max_w, max_lines=2, min_size=0.7, per_sentence=False):
    """Largest size at which the tagline fits in max_lines; per_sentence starts each sentence on its own line,
    wrapping a long sentence onto two, so a line never ends in the middle of one sentence and runs into the next."""
    words = text.split()
    if per_sentence:
        size = start
        while size >= start * min_size:
            f = font(path, size)
            lines = [ln for s in sentences([(w, None) for w in words]) for ln in split_lines(s, f, max_w)]
            if len(lines) <= max_lines and max(line_width(f, ln) for ln in lines) <= max_w:
                return size, lines
            size -= 1
    size = start
    while size >= start * min_size:
        f = font(path, size)
        lines = split_lines([(w, None) for w in words], f, max_w, by_sentence=True)
        if len(lines) <= max_lines and max(line_width(f, ln) for ln in lines) <= max_w:
            return size, lines
        size -= 1
    return size, split_lines([(w, None) for w in words], font(path, size), max_w, by_sentence=True)


class Text:
    """Collects lines, then draws them with one soft shadow pass."""

    def __init__(self, img):
        self.img, self.ops = img, []

    def line(self, x, baseline, toks, f, default, align="center"):
        width = line_width(f, toks)
        cursor = x - width / 2 if align == "center" else x
        space = f.getlength(" ")
        for word, color in toks:
            self.ops.append((cursor, baseline, word, f, color or default))
            cursor += f.getlength(word) + space

    def draw(self, shadow_blur):
        layer = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        for x, y, word, f, _ in self.ops:
            d.text((x, y + f.size * 0.05), word, font=f, fill=(0, 0, 0, 200), anchor="ls")
        self.img.alpha_composite(layer.filter(ImageFilter.GaussianBlur(shadow_blur)))
        d = ImageDraw.Draw(self.img)
        for x, y, word, f, color in self.ops:
            d.text((x, y), word, font=f, fill=color, anchor="ls")


# ---------- the three compositions ----------

def centered(base_w, base_h, k, icon_size, title_start, tag_start, max_w, cy):
    """Icon over name over tagline, the whole group centred vertically. Sizes are in 1x units, scaled by k."""
    w, h = base_w * k, base_h * k
    img = background(w, h, 0.5, cy)

    size, title_lines = fit_title(tokens(NAME), BOLD, title_start * k, max_w * k)
    # One line per sentence; a long sentence wraps onto a third line rather than shrinking the whole tagline.
    tag_size, tag_lines = fit_text(TAGLINE, REGULAR, tag_start * k, max_w * k, per_sentence=True)
    if tag_size < tag_start * k * 0.85 or len(tag_lines) > 2:
        tag_size, tag_lines = fit_text(TAGLINE, REGULAR, tag_start * k, max_w * k, max_lines=3, per_sentence=True)
    tf, gf = font(BOLD, size), font(REGULAR, tag_size)

    gap_icon, gap_tag = 58 * k, 26 * k
    title_h = len(title_lines) * size * 1.16
    tag_h = len(tag_lines) * tag_size * 1.34
    group = icon_size * k + gap_icon + title_h + gap_tag + tag_h
    top = (h - group) / 2 - 8 * k

    place_icon(img, icon_size, (base_w - icon_size) / 2, top / k, k)

    text = Text(img)
    y = top + icon_size * k + gap_icon
    for ln in title_lines:
        text.line(w / 2, y + size * 0.92, ln, tf, WHITE)
        y += size * 1.16
    y += gap_tag
    for ln in tag_lines:
        text.line(w / 2, y + tag_size * 0.95, ln, gf, SOFT)
        y += tag_size * 1.34
    text.draw(size * 0.05)
    return img.convert("RGB")


def hero(k):
    """16:9: icon, name, tagline and a badge on the left; the real instances page on the right."""
    w, h = 1920 * k, 1080 * k
    img = background(w, h, 0.72, 0.5, 1.7)

    shot = Image.open(SCREENSHOT)
    sw = 1150
    shot = rounded(shot.resize((sw * k, round(shot.height * sw / shot.width) * k), Image.LANCZOS), 16 * k)
    with_shadow(img, shot, w - (sw + 96) * k, (h - shot.height) // 2, 34 * k, 26 * k, 0.6)

    left, col_w, icon = 110, 520, 132
    size, lines = fit_title(tokens(NAME), BOLD, 112 * k, col_w * k, single_ratio=1.0)
    tag_size, tag_lines = fit_text(TAGLINE, REGULAR, 42 * k, col_w * k, max_lines=3, per_sentence=True)
    tf, gf = font(BOLD, size), font(REGULAR, tag_size)
    label = BADGE
    # The badge stays inside the text column, clear of the screenshot: a longer label gets a smaller font.
    badge_size = 32
    while badge_size > 20 and font(SEMIBOLD, badge_size * k).getlength(label) + 60 * k > col_w * k:
        badge_size -= 1
    badge_f = font(SEMIBOLD, badge_size * k)
    pw, ph = badge_f.getlength(label) + 60 * k, 70 * k

    gaps = (48 * k, 26 * k, 44 * k)
    title_h, tag_h = len(lines) * size * 1.14, len(tag_lines) * tag_size * 1.36
    top = (h - (icon * k + gaps[0] + title_h + gaps[1] + tag_h + gaps[2] + ph)) / 2

    place_icon(img, icon, left, top / k, k)
    text = Text(img)
    y = top + icon * k + gaps[0]
    for ln in lines:
        text.line(left * k, y + size * 0.92, ln, tf, WHITE, align="left")
        y += size * 1.14
    y += gaps[1]
    for ln in tag_lines:
        text.line(left * k, y + tag_size * 0.95, ln, gf, SOFT, align="left")
        y += tag_size * 1.36
    text.draw(size * 0.045)

    px, py = left * k, y + gaps[2]
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((px, py, px + pw, py + ph), ph / 2, fill=BLUE)
    d.text((px + pw / 2, py + ph / 2), label, font=badge_f, fill=INK, anchor="mm")
    return img.convert("RGB")


def tile(size):
    return Image.open(ICON).convert("RGBA").resize((size, size), Image.LANCZOS)


def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)
    print(path.relative_to(APP), img.size)


def main():
    for size in (300, 150, 71):
        save(tile(size), OUT / f"AppTile.{size}x{size}.png")
    for k in (1, 2):
        art = hero(k)
        save(art, OUT / f"HeroArt.{1920 * k}x{1080 * k}.png")
        if k == 1:
            save(art, COVER)
        save(centered(1080, 1080, k, 440, 96, 40, 900, 0.42), OUT / f"BoxArt.{1080 * k}x{1080 * k}.png")
        save(centered(720, 1080, k, 380, 78, 33, 610, 0.40), OUT / f"PosterArt.{720 * k}x{1080 * k}.png")
    save(centered(584, 800, 1, 290, 62, 28, 500, 0.40), OUT / "KeyArt.584x800.png")


if __name__ == "__main__":
    main()
