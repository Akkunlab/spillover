import sys
from PIL import Image, ImageDraw, ImageFilter

def render(size: int) -> Image.Image:
    s = 1024
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    base = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(base).rounded_rectangle((0, 0, s - 1, s - 1), radius=220, fill=(22, 23, 28, 255))
    img.alpha_composite(base)
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    g.rounded_rectangle((70, 300, 954, 724), radius=90, fill=(244, 162, 89, 200))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    img.alpha_composite(glow)
    side = ImageDraw.Draw(img)
    for x0 in (110, 750):
        side.rounded_rectangle((x0, 360, x0 + 164, 664), radius=26, outline=(255, 214, 170, 150), width=18)
    screen = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(screen)
    d.rounded_rectangle((300, 300, 724, 724), radius=48, fill=(255, 244, 224, 255))
    grad = Image.new("RGBA", (424, 424))
    gd = ImageDraw.Draw(grad)
    for y in range(424):
        t = y / 423
        gd.line((0, y, 423, y), fill=(int(70 + 180 * t), int(60 + 90 * t), int(140 - 70 * t), 255))
    mask = Image.new("L", (424, 424), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 423, 423), radius=40, fill=255)
    screen.paste(grad, (300, 300), mask)
    ImageDraw.Draw(screen).ellipse((452, 452, 572, 572), fill=(255, 236, 180, 255))
    img.alpha_composite(screen)
    return img.resize((size, size), Image.LANCZOS)

out = sys.argv[1] if len(sys.argv) > 1 else "icons"
for size in (16, 32, 48, 128):
    render(size).save(f"{out}/icon-{size}.png")
