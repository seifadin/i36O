#!/usr/bin/env python3
"""Draws every icon and splash file of the app from the masters in brand/ (ARCHITECTURE.md §7,
Icons and splash screens).

  pip install cairosvg==2.9.1 pillow==13.0.0.post1   # another version may draw a few pixels differently
  python3 scripts/draw-icons.py

The masters, by the size shown on screen: logo-woven.svg from 48 px up, logo-open.svg below,
favicon-16.svg for the 16 px favicon only.
Each file keeps its name and size; run it again after a master changes and commit what it writes.
"""
import io
import math
import os

import cairosvg
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IVORY = (250, 247, 242)   # the theme's ivory, #FAF7F2: also ic_launcher_background and the splash colour
MASTER_PX = 2048
OVERSAMPLE = 4

ICONS = 'public/assets/icons'
RES = 'android/app/src/main/res'
XCASSETS = 'ios/App/App/Assets.xcassets'

# How far the logo reaches from the centre, as a share of the file's side.
EDGE = 0.484        # transparent logos: almost to the edge
APP_ICON = 0.40     # icons a system rounds or masks: inside the maskable icon's safe circle (0.40)
ADAPTIVE = 0.30     # Android's adaptive layer: inside its 66 dp safe circle of 108 dp (0.305)
SPLASH = 0.215      # of the shorter side

DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
SPLASHES = {
    'drawable': (480, 320),
    'drawable-land-mdpi': (480, 320), 'drawable-land-hdpi': (800, 480), 'drawable-land-xhdpi': (1280, 720),
    'drawable-land-xxhdpi': (1600, 960), 'drawable-land-xxxhdpi': (1920, 1280),
    'drawable-port-mdpi': (320, 480), 'drawable-port-hdpi': (480, 800), 'drawable-port-xhdpi': (720, 1280),
    'drawable-port-xxhdpi': (960, 1600), 'drawable-port-xxxhdpi': (1280, 1920),
}


def render(name, px):
    path = os.path.join(ROOT, 'brand', f'{name}.svg')
    png = cairosvg.svg2png(url=path, output_width=px, output_height=px)
    return Image.open(io.BytesIO(png)).convert('RGBA')


def master(name):
    """The drawing cut to its own edges, and how far it reaches from its centre."""
    image = render(name, MASTER_PX)
    image = image.crop(image.getchannel('A').getbbox())
    alpha = image.getchannel('A').load()
    cx, cy = (image.width - 1) / 2, (image.height - 1) / 2
    reach = max(math.hypot(x - cx, y - cy) for y in range(image.height) for x in range(image.width) if alpha[x, y] > 127)
    return image, reach


def draw(source, size, share, background=None, shape=None):
    """The logo in the middle of a file of this size: share is its reach over the shorter side; the background is a
    colour (none: transparent), over the whole file or only a 'circle' or 'rounded' square."""
    image, reach = source
    width, height = size
    # Small files are drawn larger and scaled down once, for smooth edges.
    k = OVERSAMPLE if max(size) <= MASTER_PX / OVERSAMPLE else 1
    canvas = Image.new('RGBA', (width * k, height * k), (*background, 255) if background and not shape else (0, 0, 0, 0))
    if shape:
        side = width * k - 1
        radius = side / 2 if shape == 'circle' else side * 0.2
        ImageDraw.Draw(canvas).rounded_rectangle((0, 0, side, side), radius, fill=(*background, 255))
    scale = share * min(size) * k / reach
    logo = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
    canvas.alpha_composite(logo, ((canvas.width - logo.width) // 2, (canvas.height - logo.height) // 2))
    canvas = canvas if k == 1 else canvas.resize(size, Image.LANCZOS)
    return canvas.convert('RGB') if background and not shape else canvas


def save(image, *path):
    image.save(os.path.join(ROOT, *path), optimize=True)
    print(f'{image.width}x{image.height} {image.mode:4} {"/".join(path)}')


def main():
    woven, opened = master('logo-woven'), master('logo-open')

    for px in (512, 192):
        save(draw(woven, (px, px), EDGE), ICONS, f'logo-{px}.png')
    save(draw(opened, (96, 96), EDGE), ICONS, 'logo-open-96.png')   # the app's header, about 32 px
    save(draw(woven, (512, 512), APP_ICON, IVORY), ICONS, 'maskable-512.png')
    save(draw(woven, (180, 180), APP_ICON, IVORY), ICONS, 'apple-touch-icon.png')
    save(draw(woven, (48, 48), EDGE), ICONS, 'favicon-48.png')
    save(draw(opened, (32, 32), EDGE), ICONS, 'favicon-32.png')
    save(render('favicon-16', 16), ICONS, 'favicon-16.png')

    for density, factor in DENSITIES.items():
        folder = f'{RES}/mipmap-{density}'
        icon, layer = round(48 * factor), round(108 * factor)
        save(draw(woven, (layer, layer), ADAPTIVE), folder, 'ic_launcher_foreground.png')
        # Android 7 and older, which has no adaptive icons.
        save(draw(woven, (icon, icon), APP_ICON, IVORY, 'rounded'), folder, 'ic_launcher.png')
        save(draw(woven, (icon, icon), APP_ICON, IVORY, 'circle'), folder, 'ic_launcher_round.png')
    for folder, size in SPLASHES.items():
        save(draw(woven, size, SPLASH, IVORY), RES, folder, 'splash.png')

    save(draw(woven, (1024, 1024), APP_ICON, IVORY), XCASSETS, 'AppIcon.appiconset', 'AppIcon-512@2x.png')
    splash = draw(woven, (2732, 2732), SPLASH, IVORY)
    for name in ('splash-2732x2732', 'splash-2732x2732-1', 'splash-2732x2732-2'):
        save(splash, XCASSETS, 'Splash.imageset', f'{name}.png')


if __name__ == '__main__':
    main()
