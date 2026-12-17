from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "frontend" / "public" / "icons"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def make_icon(size: int, filename: str) -> None:
    img = Image.new("RGB", (size, size), (15, 15, 18))
    draw = ImageDraw.Draw(img)

    # Rounded red YouTube-style badge
    pad_x = int(size * 0.14)
    pad_y = int(size * 0.24)
    radius = int(size * 0.14)
    draw.rounded_rectangle(
        [pad_x, pad_y, size - pad_x, size - pad_y],
        radius=radius,
        fill=(220, 38, 38),
    )

    # Play triangle
    left = int(size * 0.42)
    right = int(size * 0.65)
    top = int(size * 0.37)
    bottom = int(size * 0.63)
    mid_y = size // 2
    draw.polygon([(left, top), (left, bottom), (right, mid_y)], fill=(255, 255, 255))

    img.save(OUT_DIR / filename, format="PNG")


if __name__ == "__main__":
    make_icon(180, "apple-touch-icon.png")
    make_icon(192, "icon-192.png")
    make_icon(512, "icon-512.png")
    print("Generated icons in", OUT_DIR)
