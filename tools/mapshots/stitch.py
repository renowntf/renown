# Joins the top-down tiles into one picture, makes the empty space around the
# map see-through, and trims it.

import os

from .plan import HEIGHT, WIDTH


def _mask(channel, test):
    return channel.point([255 if test(v) else 0 for v in range(256)])


def build_overview(tile_paths, overview, out_path):
    """Returns the overview's description for map.json, or None without tiles."""
    from PIL import Image, ImageChops

    canvas = Image.new("RGB", (overview["cols"] * WIDTH, overview["rows"] * HEIGHT), (0, 255, 0))
    used = 0
    for tile in overview["tiles"]:
        path = tile_paths.get((tile["row"], tile["col"]))
        if not path:
            continue
        with Image.open(path) as image:
            canvas.paste(image.convert("RGB").resize((WIDTH, HEIGHT)), (tile["col"] * WIDTH, tile["row"] * HEIGHT))
        used += 1
    if not used:
        return None
    # The game clears the overview to pure green where there is no map.
    red, green, blue = canvas.split()
    empty = ImageChops.multiply(ImageChops.multiply(_mask(red, lambda v: v <= 8), _mask(green, lambda v: v >= 247)),
                                _mask(blue, lambda v: v <= 8))
    alpha = ImageChops.invert(empty)
    box = alpha.getbbox() or (0, 0, canvas.width, canvas.height)
    picture = Image.merge("RGBA", (red, green, blue, alpha)).crop(box)
    picture.save(out_path, optimize=True)
    scale = overview["unitsPerPixel"]
    return {
        "file": os.path.basename(out_path), "height": picture.height, "left": overview["left"] + box[0] * scale,
        "tilesMissing": len(overview["tiles"]) - used, "top": overview["top"] - box[1] * scale,
        "unitsPerPixel": scale, "width": picture.width,
    }
