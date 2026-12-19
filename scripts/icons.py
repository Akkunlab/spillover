import sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

S = 1024
TILE_FROM = (58, 70, 230)
TILE_TO = (124, 77, 255)
GLOW = (255, 190, 110, 255)
SCREEN_TOP = (255, 248, 230)
SCREEN_BOTTOM = (255, 214, 102)


def gradient(size, start, end, angle):
    w, h = size
    side = int((w * w + h * h) ** 0.5) + 2
    ramp = Image.linear_gradient("L").resize((side, side)).rotate(90 - angle, expand=False)
    left = (side - w) // 2
    top = (side - h) // 2
    mask = ramp.crop((left, top, left + w, top + h))
    return Image.composite(Image.new("RGB", size, end), Image.new("RGB", size, start), mask)


def rounded(box, radius):
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    return mask


def render(size, margin):
    m = int(S * margin)
    span = S - 2 * m
    at = lambda v: m + int(span * v)
    tile = rounded((m, m, S - 1 - m, S - 1 - m), int(span * 0.22))

    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    img.paste(gradient((S, S), TILE_FROM, TILE_TO, 60), (0, 0), tile)

    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((at(0.0), at(0.18), at(1.0), at(0.84)), fill=GLOW)
    glow = glow.filter(ImageFilter.GaussianBlur(span * 0.1))
    glow.putalpha(ImageChops.multiply(glow.getchannel("A"), tile))
    img.alpha_composite(glow)

    screen = rounded((at(0.24), at(0.32), at(0.76), at(0.68)), int(span * 0.055))
    img.paste(gradient((S, S), SCREEN_TOP, SCREEN_BOTTOM, 90), (0, 0), screen)
    return img.resize((size, size), Image.LANCZOS)


out = sys.argv[1] if len(sys.argv) > 1 else "icons"
for size, margin in ((16, 0.0), (32, 0.03), (48, 0.04), (128, 0.125)):
    render(size, margin).save(f"{out}/icon-{size}.png")
