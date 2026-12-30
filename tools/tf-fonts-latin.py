"""Cuts the two TF2 fonts of the site to the letters nearly every page uses.

    pip install fonttools brotli
    python tools/tf-fonts-latin.py [folder]

Reads tf2-build.woff2 and tf2-secondary.woff2 in the folder (default
apps/web/public/assets/tf2) and writes tf2-build-latin.woff2 and
tf2-secondary-latin.woff2 next to them. It prints both unicode-range lines
for apps/web/src/styles/base/fonts.css: the first for the small file, the
second for the letters that only the whole file has. The fonts are Valve's,
so add the new files to the store (tools/tf-assets/README.md), not to git.
"""

import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

# Plain English, the marks the site's own words use, and the signs of money.
BASIC = {*range(0x20, 0x7F), 0xA0, 0xA3, 0xA9, 0xAE, 0xB0, 0xB1, 0xB7, 0xD7}
BASIC |= {0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026}
BASIC |= {0x20AC, 0x2122, 0x2212}


def ranges(letters):
    runs = []
    for letter in sorted(letters):
        if runs and runs[-1][1] == letter - 1:
            runs[-1][1] = letter
        else:
            runs.append([letter, letter])
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in runs)


def main():
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else "apps/web/public/assets/tf2")
    for name in ("tf2-build", "tf2-secondary"):
        font = TTFont(folder / f"{name}.woff2", recalcTimestamp=False)
        # Below the space there are only control characters.
        letters = {letter for letter in font.getBestCmap() if letter >= 0x20}
        options = subset.Options(
            drop_tables=["FFTM"], flavor="woff2", layout_features=["*"], name_IDs=["*"]
        )
        cutter = subset.Subsetter(options)
        cutter.populate(unicodes=BASIC & letters)
        cutter.subset(font)
        font.flavor = "woff2"
        small = folder / f"{name}-latin.woff2"
        font.save(small)
        print(f"{small.name}: {small.stat().st_size} bytes")
        print(f"  small: {ranges(BASIC & letters)}")
        print(f"  whole: {ranges(letters - BASIC)}")


if __name__ == "__main__":
    main()
