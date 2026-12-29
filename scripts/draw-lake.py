"""Draws the pixel landscape of the Quiet lake look: src/art/files/lake.png (the picture on Today) and
lake-far.png (clouds and pines behind the pages). Usage: python3 scripts/draw-lake.py"""
import random
from PIL import Image, ImageDraw

SKY, CLOUD, CLOUD2, CLOUD3 = '#cfe3da', '#f6f6e9', '#e6eee2', '#dbe9df'
LINE, BARK, BARK2 = '#4a2a34', '#7a5358', '#9b7270'
PINE = ['#dfe3b4', '#bcd3ad', '#94bba5', '#6f9f97', '#527f84']
WATER, WATER2, WATER3 = '#8fb8b3', '#a9cbc4', '#74a19f'
GRASS, GRASS2, BANK, BANK2 = '#6f9f8a', '#94bb9a', '#b99a94', '#8f6b6c'
ROSE, ROSE2 = '#ec6a62', '#f3a097'


def cloud(d, x, base, w, h, seed):
    r = random.Random(seed)
    puffs = [(x + r.uniform(-w, w) * .5, r.uniform(.35, 1)) for _ in range(11)]
    for dy, col in ((0, CLOUD), (7, CLOUD2)):
        for px, s in puffs:
            top = base - h * s * (1 - abs(px - x) / w) + dy
            rad = max(5, h * .3 * s)
            d.ellipse((px - rad * 1.25, top, px + rad * 1.25, top + rad * 2), fill=col)
            d.rectangle((px - rad * 1.1, min(base, top + rad), px + rad * 1.1, base), fill=col)
    for _ in range(int(w / 5)):
        px, py = x + r.uniform(-w, w) * .4, base - r.uniform(.05, .5) * h
        d.line((px, py, px + r.randint(3, 8), py), fill=CLOUD3)


def pine(im, x, base, h, seed):
    r = random.Random(seed)
    layer = Image.new('RGBA', im.size)
    p = layer.load()
    trunk = max(2, h // 14)
    for y in range(base - h // 6 - 2, base):
        for i in range(-trunk, trunk + 1):
            p[x + i, y] = tuple(bytes.fromhex((BARK if i > -trunk // 2 else BARK2)[1:])) + (255,)
    crown = h - h // 9
    tiers = max(4, h // 11)
    for t in range(tiers):
        y0 = base - h + crown * t // tiers
        y1 = base - h + crown * (t + 1) // tiers + 2
        wide = 2 + (h * .27) * (t + 1) / tiers
        for y in range(y0, y1 + 1):
            k = (y - y0) / max(1, y1 - y0)
            half = wide * ((.42 + .58 * k) if t else k * .8) + r.choice((-1, 0, 0, 1))
            for i in range(-int(half), int(half) + 1):
                if not (0 <= x + i < im.width and 0 <= y < im.height):
                    continue
                if y == y1 and (i + t) % 3 == 0:
                    continue
                shade = (t / tiers) * 3.1 + k * 1.1 + (i / max(1, half)) * .55 + r.uniform(-.5, .5)
                p[x + i, y] = tuple(bytes.fromhex(PINE[max(0, min(4, int(shade)))][1:])) + (255,)
    # a dark outline, one pixel wide
    alpha = layer.getchannel('A').load()
    edge = tuple(bytes.fromhex(LINE[1:])) + (255,)
    out = []
    for y in range(max(1, base - h - 2), base):
        for i in range(max(1, x - h // 2), min(im.width - 1, x + h // 2)):
            if not alpha[i, y] and (alpha[i - 1, y] or alpha[i + 1, y] or alpha[i, y - 1] or (y + 1 < im.height and alpha[i, y + 1])):
                out.append((i, y))
    for q in out:
        p[q] = edge
    im.alpha_composite(layer)


def tufts(d, x0, x1, y, seed):
    r = random.Random(seed)
    x = x0
    while x < x1:
        h = r.randint(2, 6)
        lean = r.choice((-1, 0, 1))
        d.line((x, y, x + lean, y - h), fill=r.choice((GRASS, GRASS, GRASS2, LINE)))
        x += r.randint(1, 3)


def rose(d, x, y):
    d.line((x, y, x, y - 7), fill=GRASS)
    d.rectangle((x - 2, y - 11, x + 2, y - 8), fill=ROSE)
    d.rectangle((x - 1, y - 12, x + 1, y - 12), fill=ROSE2)


def bank(d, x0, x1, y):
    d.rectangle((x0, y, x1, y + 5), fill=BANK, outline=LINE)
    r = random.Random(x0)
    for x in range(x0 + 1, x1):
        if r.random() < .5:
            d.point((x, y + r.randint(1, 4)), fill=BANK2)
    d.line((x0, y, x1, y), fill=GRASS)


def water(d, w, y0, y1, seed):
    d.rectangle((0, y0, w, y1), fill=WATER)
    d.line((0, y0, w, y0), fill=LINE)
    r = random.Random(seed)
    for _ in range(w * (y1 - y0) // 60):
        y = r.randint(y0 + 2, y1)
        x = r.randint(-4, w)
        d.line((x, y, x + r.randint(3, 13), y), fill=r.choice((WATER2, WATER2, WATER3)))


SPRITES = {
    # A knight sitting by the water in a red scarf. o outline, w white, s shade, r red, p pink, e eye, m mane
    'knight': '''
.........oo.........
........owoo........
.......owwommo......
.....oowwwwommo.....
....owwwwwwsommo....
...owwwewwwwsommo...
..owwwwewwwwwsomo...
.owwwwwwwwwwwsommo..
owwwwwwwwwwwwwsomo..
owewwwpwwwwwwwsommo.
owwwwwwoowwwwwsomo..
.owwooo.owwwwwsommo.
..ooo..owwwwwwsomo..
.....oorrrrrrrroo...
....orrrrrrrrrrrro..
.....oooooooorrro...
.....owwwwwwworpro..
....owwwwwwwwsorro..
...owwwwwwwwwwsoo...
...owwwwwwwwwwwso...
..oooooooooooooooo..
.owwwwwwwwwwwwwwsso.
.oooooooooooooooooo.''',
}
KEY = {'o': LINE, 'w': '#fdfbf0', 's': '#d8dccb', 'r': ROSE, 'p': ROSE2, 'e': '#2b1a20', 'm': '#7fa9a6'}


def sprite(im, name, x, y):
    for j, row in enumerate(SPRITES[name].strip('\n').split('\n')):
        for i, c in enumerate(row):
            if c in KEY:
                im.putpixel((x + i, y + j), tuple(bytes.fromhex(KEY[c][1:])) + (255,))


def hero():
    w, h = 190, 100
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cloud(d, 130, 78, 62, 52, 5)
    for x, t, s in ((184, 62, 4), (166, 42, 2)):
        pine(im, x, 78, t, s)
    d = ImageDraw.Draw(im)
    water(d, w, 83, h, 3)
    bank(d, 106, w, 77)
    tufts(d, 140, w, 76, 8)
    rose(d, 149, 76)
    sprite(im, 'knight', 118, 54)
    d.line((122, 73, 101, 58), fill=LINE)
    d.line((121, 73, 101, 57), fill=BARK)
    d.line((101, 58, 101, 86), fill=LINE)
    for x, y, n in ((95, 88, 13), (98, 91, 7), (91, 86, 4), (122, 88, 12), (126, 91, 6)):
        d.line((x, y, x + n, y), fill='#e6efe6' if x < 120 else '#d98a83')
    d.rectangle((100, 84, 102, 86), fill=ROSE)
    im.save('src/art/files/lake.png', optimize=True)


def far():
    w, h = 480, 150
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for x, cw, ch, s in ((90, 80, 90, 1), (250, 70, 60, 2), (390, 84, 110, 3)):
        cloud(d, x, 138, cw, ch, s)
    for x, t, s in ((22, 96, 11), (52, 70, 12), (78, 46, 13), (160, 40, 14), (330, 44, 15), (430, 64, 16), (456, 90, 17), (404, 50, 18)):
        pine(im, x, 144, t, s)
    d = ImageDraw.Draw(im)
    bank(d, -1, w, 143)
    tufts(d, 0, w, 142, 21)
    for x in (110, 205, 300, 372):
        rose(d, x, 142)
    im.save('src/art/files/lake-far.png', optimize=True)


def knight():
    rows = SPRITES['knight'].strip('\n').split('\n')
    im = Image.new('RGBA', (len(rows[0]), len(rows) + 1), (0, 0, 0, 0))
    sprite(im, 'knight', 0, 0)
    im.save('src/art/files/lake-knight.png', optimize=True)


hero()
knight()
far()
