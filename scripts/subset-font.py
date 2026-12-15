"""Builds the Allo web fonts the app serves, from allo-font on npm (SIL OFL 1.1).

The full variable font (opsz, wght, ROND axes) is ~950 KB. The app only needs two
roundness settings, Rounded (ROND 100) and Sharp (ROND 0), so each is pinned into
its own file, keeping the weight and optical-size axes. Each style is split into a
Latin and a Cyrillic file; the browser fetches only the files the page uses.

Usage (after npm ci):
  python3 -m venv .venv && .venv/bin/pip install fonttools brotli
  .venv/bin/python scripts/subset-font.py
"""
import os
import shutil

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SRC = "node_modules/allo-font/fonts/webfonts/AlloVariable.woff2"
OUT = "public/fonts"
FEATURES = ["kern", "mark", "mkmk", "ccmp", "locl", "calt", "case", "tnum", "ss02", "zero", "cv05"]


def r(a, b):
    return list(range(a, b + 1))


RANGES = {
    # Keep in sync with the unicode-range values in src/styles/fonts.css
    "latin": r(0x20, 0x24F) + r(0x300, 0x36F) + r(0x1E00, 0x1EFF) + r(0x2000, 0x206F)
    + r(0x20A0, 0x20CF) + r(0x2190, 0x2193) + [0x2212],
    "cyrillic": r(0x400, 0x4FF),
}
STYLES = {"round": 100, "sharp": 0}

os.makedirs(OUT, exist_ok=True)
for style, rond in STYLES.items():
    for script, unicodes in RANGES.items():
        font = TTFont(SRC)
        opts = subset.Options()
        opts.layout_features = FEATURES
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=unicodes)
        sub.subset(font)
        font = instancer.instantiateVariableFont(font, {"ROND": rond})
        font.flavor = "woff2"
        path = f"{OUT}/allo-{style}-{script}.woff2"
        font.save(path)
        print(f"{path}: {os.path.getsize(path) // 1024} KB")

shutil.copy("node_modules/allo-font/OFL.txt", f"{OUT}/Allo-OFL.txt")
