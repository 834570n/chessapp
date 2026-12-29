# The scene behind the Hydra bay look: a knight on a cliff, and a hydra rising from the water.
# node scripts/draw-scenes.mjs runs this and turns its two SVG files, a tall and a wide one, into the pictures
# the app uses. Everything is drawn here, from curves and a fixed seed.
import math
import random
import sys

R = random.Random(7)


def smooth(points, closed=False):
    """A soft curve through the points (Catmull-Rom as Bezier)."""
    p = points
    d = f'M{p[0][0]:.1f} {p[0][1]:.1f}'
    n = len(p)
    for i in range(n if closed else n - 1):
        a, b, c, e = p[(i - 1) % n] if closed or i else p[0], p[i], p[(i + 1) % n], p[(i + 2) % n] if closed or i + 2 < n else p[-1]
        d += f'C{b[0] + (c[0] - a[0]) / 6:.1f} {b[1] + (c[1] - a[1]) / 6:.1f} {c[0] - (e[0] - b[0]) / 6:.1f} {c[1] - (e[1] - b[1]) / 6:.1f} {c[0]:.1f} {c[1]:.1f}'
    return d + ('Z' if closed else '')


def ridge(x0, x1, base, height, rough, seed, step=7, peaks=()):
    """A mountain line: waves of different size, and named peaks (x, height, width)."""
    r = random.Random(seed)
    waves = [(r.uniform(.008, .02) * k, r.uniform(0, 6.3), height / k) for k in (1, 2, 4)]
    pts = []
    x = x0
    while x <= x1:
        y = base - sum(a * (.5 + .5 * math.sin(f * x + o)) for f, o, a in waves) * .5
        for px, ph, pw in peaks:
            y -= ph * max(0, 1 - abs(x - px) / pw) ** 1.25
        pts.append((x, y + r.uniform(-rough, rough)))
        x += step
    return pts


def land(pts, bottom, fill, extra=''):
    return f'<path d="M{pts[0][0]:.1f} {bottom}' + ''.join(f'L{x:.1f} {y:.1f}' for x, y in pts) + f'L{pts[-1][0]:.1f} {bottom}Z" fill="{fill}" {extra}/>'


def facets(pts, depth, fill, seed, share=.55):
    """Lit faces under a ridge: slivers that run down from the tops, on the side of the light."""
    r = random.Random(seed)
    out = ''
    for i in range(1, len(pts) - 2):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        if y1 > y0 and r.random() < share:
            h = depth * r.uniform(.4, 1)
            out += f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}L{x1 + r.uniform(1, 6):.1f} {y1 + h * .7:.1f}L{x0 + r.uniform(1, 4):.1f} {y0 + h:.1f}L{x0 + r.uniform(-2, 1):.1f} {y0 + h * .4:.1f}Z" fill="{fill}"/>'
    return out


def pines(pts, fill, seed, size=(7, 13), share=.8):
    r = random.Random(seed)
    out = ''
    for x, y in pts:
        if r.random() > share:
            continue
        h = r.uniform(*size)
        w = h * .23
        x += r.uniform(-3, 3)
        out += f'<path d="M{x:.1f} {y - h:.1f}L{x + w * .6:.1f} {y - h * .55:.1f}L{x + w * .3:.1f} {y - h * .55:.1f}L{x + w:.1f} {y + 2:.1f}L{x - w:.1f} {y + 2:.1f}L{x - w * .3:.1f} {y - h * .55:.1f}L{x - w * .6:.1f} {y - h * .55:.1f}Z" fill="{fill}"/>'
    return out


def cloud(x, y, w, fill, op, seed):
    r = random.Random(seed)
    top = [(x + w * t / 9, y - w * .07 * math.sin(math.pi * t / 9) * r.uniform(.5, 1.5)) for t in range(10)]
    bottom = [(x + w * t / 5, y + w * .012 * r.uniform(0, 1.4)) for t in (4, 3, 2, 1)]
    return f'<path d="{smooth(top + bottom, True)}" fill="{fill}" opacity="{op}"/>'


# ---- The hydra ------------------------------------------------------------------------------
def bezier(p, t):
    a, b, c, d = p
    u = 1 - t
    return tuple(u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i] for i in (0, 1))


def neck(curve, w0, w1, tone, flip=1):
    """One neck from the water to the head: body, belly plates, spines and a rim of light."""
    n = 44
    mid = [bezier(curve, i / n) for i in range(n + 1)]
    left, right = [], []
    dirs = []
    for i, (x, y) in enumerate(mid):
        a, b = mid[max(0, i - 1)], mid[min(n, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dx, dy) or 1
        nx, ny = -dy / ln, dx / ln
        t = i / n
        w = w0 + (w1 - w0) * (t ** .72)
        dirs.append((nx, ny, w, dx / ln, dy / ln))
        left.append((x + nx * w, y + ny * w))
        right.append((x - nx * w, y - ny * w))
    front, back = (right, left) if flip > 0 else (left, right)
    s = -1 if flip > 0 else 1
    out = ''
    # Spines down the back.
    for i in range(3, n - 1, 3):
        nx, ny, w, tx, ty = dirs[i]
        bx, by = back[i]
        h = w * .62 + 1.6
        out += f'<path d="M{bx - tx * h * .55:.1f} {by - ty * h * .55:.1f}L{bx - s * nx * h - tx * h * .7:.1f} {by - s * ny * h - ty * h * .7:.1f}L{bx + tx * h * .55:.1f} {by + ty * h * .55:.1f}Z" fill="{tone["spine"]}"/>'
    out += f'<path d="{smooth(left)}L{right[-1][0]:.1f} {right[-1][1]:.1f}{smooth(right[::-1])[1:].replace("M", "L", 1) if False else ""}{"".join(f"L{x:.1f} {y:.1f}" for x, y in right[::-1])}Z" fill="{tone["body"]}"/>'
    # The belly, in plates.
    inner = [(m[0] + (f[0] - m[0]) * .3, m[1] + (f[1] - m[1]) * .3) for m, f in zip(mid, front)]
    out += '<path d="M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in front) + 'L' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in inner[::-1]) + f'Z" fill="{tone["belly"]}"/>'
    for i in range(1, n, 2):
        out += f'<path d="M{front[i][0]:.1f} {front[i][1]:.1f}L{inner[i][0]:.1f} {inner[i][1]:.1f}" stroke="{tone["body"]}" stroke-width=".9"/>'
    # Scales catch the light, then the lit edge itself.
    r = random.Random(int(curve[3][0] * 7))
    for i in range(3, n - 1):
        for k in (.1, -.25, -.6):
            if r.random() < .5:
                nx, ny, w, tx, ty = dirs[i]
                x, y = mid[i][0] + s * nx * w * k, mid[i][1] + s * ny * w * k
                q = .5 + w * .1
                out += f'<path d="M{x - q:.1f} {y:.1f}Q{x:.1f} {y + q * 1.5:.1f} {x + q:.1f} {y:.1f}" stroke="{tone["scale"]}" stroke-width=".7" fill="none"/>'
    lit = front if tone['sun'] * flip < 0 else back
    out += f'<path d="{smooth(lit[2:])}" stroke="{tone["rim"]}" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".95"/>'
    return out


def head(x, y, angle, size, tone, flip=1, open_=1.0):
    """A head that looks left (flip 1) or right (-1)."""
    j = 15 * open_
    teeth = ''.join(f'<path d="M{a} {b}l2.6 {c}l2.4 -{c - .8}Z" fill="#f4f3dc"/>' for a, b, c in ((-53, 3.5, 7), (-46, 3.4, 5), (-39, 3.2, 5), (-32, 3, 4.5), (-25, 3, 4)))
    low = ''.join(f'<path d="M{a} {b}l2 -{c}l2.400 {c - 1}Z" fill="#f4f3dc"/>' for a, b, c in ((-46, 21, 6.5), (-39, 19, 4.5), (-32, 17, 4.500)))
    return (f'<g transform="translate({x:.1f} {y:.1f}) scale({flip * size:.3f} {size:.3f}) rotate({angle})" stroke-linejoin="round">'
            f'<path d="M4 -13C16 -25 32 -31 52 -27C38 -22 28 -13 18 -3Z" fill="{tone["horn"]}"/><path d="M12 -5C24 -13 36 -15 48 -10C36 -8 26 -1 18 6Z" fill="{tone["horn"]}"/><path d="M12 8C22 5 32 7 40 13C29 13 20 17 12 18Z" fill="{tone["spine"]}"/>'
            f'<path d="M-14 2L-50 5L-44 {8 + j}L-8 {6 + j * .6}Z" fill="#5a1626"/><path d="M-12 {8 + j * .5:.1f}C-24 {4 + j * .6:.1f} -34 {4 + j * .75:.1f} -44 {1 + j * .6:.1f}" stroke="#c8455a" stroke-width="3.4" fill="none" stroke-linecap="round"/>'
            f'<g transform="rotate({-(open_ - 1) * 12:.1f} -6 6)"><path d="M-6 5L-46 21C-52 23 -52 27 -46 28C-28 30 -6 28 16 18L18 2Z" fill="{tone["jaw"]}"/>{low}</g>'
            f'{teeth}<path d="M20 14C24 -4 14 -18 -2 -20C-12 -21 -17 -16 -26 -15C-32 -18 -36 -16 -38 -13C-48 -12 -58 -8 -61 -2C-62 3 -58 6 -53 5C-40 3 -26 4 -14 5C-10 10 0 16 12 20Z" fill="{tone["body"]}"/>'
            f'<path d="M-2 -20C-12 -21 -17 -16 -26 -15C-32 -18 -36 -16 -38 -13C-48 -12 -58 -8 -61 -2" stroke="{tone["rim"]}" stroke-width="2" fill="none" stroke-linecap="round"/>'
            f'<path d="M-24 -12L-6 -14L-10 -6Z" fill="#06201f"/><ellipse cx="-13.5" cy="-9.800" rx="4.400" ry="2.700" fill="#ffd257"/><ellipse cx="-14" cy="-9.800" rx="1.100" ry="2.500" fill="#2b1500"/><circle cx="-54" cy="-5" r="1.500" fill="#06201f"/></g>')


def hydra(sun):
    """Drawn around (0, 0), the point where it leaves the water; it looks left."""
    far = {'body': '#2b7a78', 'belly': '#58a394', 'spine': '#1f6466', 'scale': '#4a978f', 'rim': '#c9efc9', 'horn': '#a9cfb8', 'jaw': '#256e6e', 'sun': sun}
    mid = {'body': '#1c6163', 'belly': '#5aa28a', 'spine': '#123f47', 'scale': '#3a8a82', 'rim': '#dcf5c8', 'horn': '#c9dcb6', 'jaw': '#185457', 'sun': sun}
    near = {'body': '#124a50', 'belly': '#5f9f80', 'spine': '#0b2f38', 'scale': '#2c7672', 'rim': '#eefbcf', 'horn': '#e2e6bf', 'jaw': '#0e3f46', 'sun': sun}
    o = ''
    # The tail comes up again further out.
    o += neck([(92, 8), (104, -46), (138, -44), (134, -12)], 7, 5, far, -1) + neck([(134, -12), (132, 6), (150, 6), (158, -22)], 5, 1, far, -1)
    o += neck([(34, 8), (74, -50), (44, -92), (66, -124)], 13, 6.5, far, 1) + head(66, -126, 6, .5, far, 1, 1.05)
    o += neck([(-16, 8), (-66, -40), (-6, -96), (-30, -146)], 13, 6.5, far, 1) + head(-32, -149, -8, .52, far, 1, .9)
    # The back of the beast.
    o += f'<path d="M-62 12C-52 -16 -26 -34 6 -36C40 -38 70 -20 86 12Z" fill="{mid["body"]}"/><path d="M-40 -14C-26 -30 -8 -36 8 -36C36 -37 58 -26 74 -8" stroke="{mid["rim"]}" stroke-width="1.300" fill="none"/>'
    for x, y, h in ((-8, -35, 11), (10, -36, 13), (28, -34, 12), (45, -28, 10), (60, -18, 8)):
        o += f'<path d="M{x - 6} {y + 2}L{x + 5} {y - h}L{x + 8} {y + 3}Z" fill="{mid["spine"]}"/>'
    o += neck([(30, 6), (74, -58), (8, -108), (24, -176)], 16, 8, mid, 1) + head(23, -180, -4, .66, mid, 1, 1.1)
    o += neck([(-30, 10), (-20, -52), (-104, -62), (-86, -116)], 14, 7, mid, 1) + head(-88, -119, 8, .58, mid, 1, 1)
    o += neck([(-6, 12), (52, -44), (-54, -76), (-34, -124)][:1] + [(44, -46), (-52, -64), (-42, -104)], 19, 8.5, near, 1) + head(-44, -108, 2, .74, near, 1, 1.25)
    return o


def foam(x0, x1, y, seed, n=26, op=.9):
    r = random.Random(seed)
    o = ''
    for _ in range(n):
        x = r.uniform(x0, x1)
        w = r.uniform(5, 20)
        o += f'<ellipse cx="{x:.1f}" cy="{y + r.uniform(-1.500, 5):.1f}" rx="{w:.1f}" ry="{r.uniform(.8, 2.4):.1f}" fill="#eefaf0" opacity="{op * r.uniform(.35, 1):.2f}"/>'
    for _ in range(n):
        x = r.uniform(x0, x1)
        o += f'<circle cx="{x:.1f}" cy="{y - abs(r.gauss(0, 9)):.1f}" r="{r.uniform(.4, 1.5):.1f}" fill="#f6fff4" opacity="{r.uniform(.4, .95):.2f}"/>'
    return o


# ---- The knight -------------------------------------------------------------------------------
def knight():
    """Stands on (0, 0), about 62 high, and faces right."""
    steel, dark, lit, red, red2, gold = '#6f8fa3', '#263f55', '#e6f6ea', '#d8493f', '#96283a', '#f0c25e'
    return (
        # the cape in the wind
        f'<path d="M-3 -44C-14 -40 -22 -30 -36 -29C-31 -24 -40 -17 -46 -16C-36 -13 -34 -6 -40 -1C-24 -3 -12 -8 -4 -16Z" fill="{red2}"/><path d="M-3 -44C-12 -38 -18 -29 -30 -27C-25 -21 -31 -14 -36 -12C-24 -11 -14 -14 -3 -22Z" fill="{red}"/>'
        # legs: a wide stance
        f'<path d="M-5 -24L-10 -11L-14 0H-5.500L-3 -10L2 -21Z" fill="{dark}"/><path d="M1 -24L7 -13L8 0H17L15.500 -3L13 -4L13.500 -15L8 -25Z" fill="{steel}"/><path d="M8 -25L13.500 -15L13 -4" stroke="{lit}" stroke-width="1" fill="none"/>'
        # body
        f'<path d="M-6 -44C-1 -47 6 -47 9 -43L9.500 -33L8 -23H-6L-7 -34Z" fill="{steel}"/><path d="M9 -43L9.500 -33L8 -23" stroke="{lit}" stroke-width="1.200" fill="none"/><path d="M-6 -27H8.500L8 -23H-6Z" fill="{gold}"/>'
        # shield arm, behind the shield
        f'<path d="M1 -40L13 -44L21 -41V-32C21 -26 17 -22 11.500 -19.500C6 -22 1 -26 1 -32Z" fill="#1d5a78" stroke="{gold}" stroke-width="1.500" stroke-linejoin="round"/><path d="M11 -41V-22M3 -34H20" stroke="{gold}" stroke-width="1.700"/>'
        # helmet and plume
        f'<path d="M-4 -58C-10 -66 -20 -66 -27 -60C-21 -61 -17 -58 -14 -54C-11 -52 -7 -52 -4 -54Z" fill="{red}"/><path d="M-5 -46V-54C-5 -60 0 -62.500 4 -62C9 -61 11 -57 11 -53L10 -46C5 -44 -1 -44 -5 -46Z" fill="{steel}"/><path d="M3 -55.500H11V-53H3Z" fill="#0a1c28"/><path d="M4 -62C9 -61 11 -57 11 -53L10 -46" stroke="{lit}" stroke-width="1.200" fill="none"/>'
        # the sword arm, raised back over the shoulder
        f'<path d="M-6 -43L-15 -47L-14 -52L-11 -52L-2 -45Z" fill="{dark}"/><path d="M-14.500 -53.500L-10.500 -56L-9 -53L-13 -50.500Z" fill="{gold}"/><path d="M-17 -57L-8 -52" stroke="{gold}" stroke-width="2" stroke-linecap="round"/><path d="M-13.800 -55.500L-29 -86L-10.800 -57Z" fill="#dcebf0"/><path d="M-29 -86L-10.800 -57L-12.300 -56.200Z" fill="#ffffff"/>')


def grass(points, fill, seed, h=(4, 9), n=3):
    r = random.Random(seed)
    o = ''
    for x, y in points:
        for _ in range(n):
            a, b = x + r.uniform(-5, 5), r.uniform(*h)
            o += f'<path d="M{a - .8:.1f} {y + 2:.1f}Q{a:.1f} {y - b * .5:.1f} {a + r.uniform(1, 5):.1f} {y - b:.1f}Q{a + .9:.1f} {y - b * .4:.1f} {a + 1:.1f} {y + 2:.1f}Z" fill="{fill}"/>'
    return o


def cliff(top, tip, bottom, side):
    """From the edge of the picture to its tip over the water. side 1: from the left; -1: from the right."""
    r = random.Random(5)
    s = side
    edge = tip[0] - s * 330
    plate = [(edge, top - 26), (tip[0] - s * 190, top - 14), (tip[0] - s * 150, top - 5), (tip[0] - s * 96, top - 1), (tip[0] - s * 40, top), (tip[0] - s * 6, top + 2), (tip[0], top + 9)]
    face = [(tip[0], top + 9), (tip[0] - s * 13, top + 32), (tip[0] - s * 8, top + 50), (tip[0] - s * 30, top + 84), (tip[0] - s * 25, top + 118), (tip[0] - s * 46, top + 160), (tip[0] - s * 40, top + 210), (tip[0] - s * 62, top + 290), (tip[0] - s * 52, top + 380), (tip[0] - s * 80, bottom)]
    line = lambda pts: 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts)
    o = f'<path d="M{line(plate + face)}L{edge:.1f} {bottom}Z" fill="#0f3440"/>'
    # rock faces, lit from the water
    for i in range(len(face) - 1):
        (x0, y0), (x1, y1) = face[i], face[i + 1]
        w = r.uniform(12, 26)
        o += f'<path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}L{x1 - s * w:.1f} {y1 + 10:.1f}L{x0 - s * w * .7:.1f} {y0 + 14:.1f}Z" fill="{"#2f7271" if i % 2 else "#24606a"}"/>'
        o += f'<path d="M{x0 - s * w * .7:.1f} {y0 + 14:.1f}L{x1 - s * w:.1f} {y1 + 10:.1f}L{x1 - s * w * 2.2:.1f} {y1 + 24:.1f}L{x0 - s * w * 1.700:.1f} {y0 + 24:.1f}Z" fill="#184b56"/>'
    for i in range(20):
        x, y = tip[0] - s * r.uniform(60, 300), top + r.uniform(26, 420)
        o += f'<path d="M{x:.1f} {y:.1f}l{r.uniform(8, 22):.1f} {r.uniform(6, 16):.1f}l{r.uniform(-8, 6):.1f} {r.uniform(16, 38):.1f}l{-r.uniform(10, 24):.1f} {-r.uniform(8, 20):.1f}Z" fill="{r.choice(["#134049", "#17474f", "#0c2c37"])}"/>'
    turf = [(x, y - 1) for x, y in plate]
    o += f'<path d="M{line(turf)}L{tip[0] - s * 10:.1f} {top + 13}L{tip[0] - s * 42:.1f} {top + 9}L{tip[0] - s * 70:.1f} {top + 14}L{tip[0] - s * 110:.1f} {top + 8}L{tip[0] - s * 160:.1f} {top + 10}L{edge:.1f} {top - 8}Z" fill="#3f8f5e"/><path d="M{line(turf)}" stroke="#a9dd83" stroke-width="1.700" fill="none" stroke-linecap="round"/>'
    spots = []
    for (x0, y0), (x1, y1) in zip(turf, turf[1:]):
        k = max(1, int(abs(x1 - x0) / 9))
        spots += [(x0 + (x1 - x0) * t / k, y0 + (y1 - y0) * t / k) for t in range(k)]
    return o + grass(spots, '#4fa066', 3) + grass(spots[::2], '#8fcf7a', 4, (3, 7), 2)


def picture(w, h, horizon, sun, beast, tip, side, far_shift=0, scale=1.0):
    bx, by = beast
    sx, sy = sun
    r = random.Random(21)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>'
         '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0a2c46"/><stop offset=".3" stop-color="#125069"/><stop offset=".62" stop-color="#2f8f93"/><stop offset=".84" stop-color="#8fcdb0"/><stop offset="1" stop-color="#e4efbd"/></linearGradient>'
         '<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a5d9b6"/><stop offset=".05" stop-color="#5fb3a6"/><stop offset=".17" stop-color="#2a8088"/><stop offset=".42" stop-color="#145566"/><stop offset="1" stop-color="#072536"/></linearGradient>'
         f'<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="{sx}" cy="{sy}" r="{300 * scale}">' + ''.join(f'<stop offset="{t / 12:.3f}" stop-color="#fbf5c4" stop-opacity="{.8 * math.exp(-(t / 12 * 2.5) ** 2 * 1.15) * (1 - t / 12):.3f}"/>' for t in range(13)) + '</radialGradient>'
         '<linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#dcf0cc" stop-opacity="0"/><stop offset="1" stop-color="#dcf0cc" stop-opacity=".75"/></linearGradient>'
         f'<linearGradient id="deep" gradientUnits="userSpaceOnUse" x1="0" y1="{by - 60}" x2="0" y2="{by + 12}"><stop offset=".55" stop-color="#7cc3ad" stop-opacity="0"/><stop offset="1" stop-color="#7cc3ad" stop-opacity=".6"/></linearGradient>'
         '<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3.2"/></filter><filter id="blur" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="7"/></filter></defs>']
    o.append(f'<rect width="{w}" height="{horizon + 2}" fill="url(#sky)"/><rect width="{w}" height="{horizon + 2}" fill="url(#glow)" style="mix-blend-mode:soft-light"/><rect width="{w}" height="{horizon + 2}" fill="url(#glow)" opacity=".55"/>')
    for _ in range(int(w * .12)):
        y = abs(r.gauss(0, horizon * .28))
        o.append(f'<circle cx="{r.uniform(0, w):.1f}" cy="{y:.1f}" r="{r.uniform(.3, .95):.2f}" fill="#e9fbf3" opacity="{max(.1, .8 - y / horizon * 1.500):.2f}"/>')
    o.append(f'<circle cx="{sx}" cy="{sy}" r="{27 * scale}" fill="#fffbe0"/>')
    for i in range(8 if w < 800 else 15):
        o.append(cloud(r.uniform(-60, w), horizon * r.uniform(.28, .8), r.uniform(70, 170) * (1 if w < 800 else 1.7), r.choice(['#e9f5d3', '#a8dac0', '#5fb0ab']), round(r.uniform(.16, .42), 2), i + 40))
    peaks = [(w * f + far_shift, a, b) for f, a, b in ((.08, 72, 78), (.3, 42, 60), (.93, 88, 96), (.66, 34, 70))]
    a = ridge(-10, w + 10, horizon - 8, 22, 1.600, 3, 6, peaks)
    o.append(land(a, horizon + 2, '#86c4b2') + facets(a, 26, '#b9dfbd', 1))
    b = ridge(-10, w + 10, horizon - 4, 26, 1.800, 9, 6, [(w * .02, 46, 70), (w * .99, 62, 90)])
    o.append(land(b, horizon + 2, '#52a19c') + facets(b, 20, '#7dbfa9', 2))
    o.append(f'<rect y="{horizon - 46}" width="{w}" height="48" fill="url(#mist)"/>')
    c = [(x, min(y, horizon + 1)) for x, y in ridge(-10, w + 10, horizon + 6, 10, 1, 31, 5, [(-10, 46, 95), (w + 5, 40, 110)])]
    o.append(pines(c, '#2c7a78', 8, (6, 12), .9) + land(c, horizon + 2, '#2c7a78'))
    # the sea
    o.append(f'<rect y="{horizon}" width="{w}" height="{h - horizon}" fill="url(#sea)"/>')
    for i in range(int(130 * w / 393)):
        d = r.random() ** 1.700
        y = horizon + 2 + d * (h - horizon) * .75
        near = max(0, 1 - abs(y - horizon) / 170)
        x = sx + r.gauss(0, 26 + d * 90) if i % 2 else r.uniform(0, w)
        o.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{4 + d * 34 * r.uniform(.4, 1.200):.1f}" ry="{.5 + d * 1.700:.2f}" fill="{"#fbf6cf" if i % 2 else "#8fd3bd"}" opacity="{(.2 + .5 * near) * r.uniform(.5, 1) if i % 2 else .14 + .1 * near:.2f}"/>')
    # the beast: mirrored in the water, then itself
    k = 1.12 * scale
    flip = side
    beast_art = hydra(1)
    place = f'translate({bx} {by}) scale({k * flip} {k})'
    o.append(f'<g opacity=".24" filter="url(#soft)" transform="translate({bx} {by + 14}) scale({k * flip} {-k * .55})">{beast_art}</g>')
    o.append(f'<ellipse cx="{bx}" cy="{by - 70 * k}" rx="{110 * k}" ry="{84 * k}" fill="#eaf5c4" opacity=".12" filter="url(#blur)"/>')
    o.append(f'<g transform="{place}">{beast_art}</g>')
    o.append(f'<g transform="{place}"><ellipse cx="10" cy="8" rx="128" ry="9" fill="#2a8088"/><ellipse cx="6" cy="12" rx="150" ry="10" fill="#2a8088"/>{foam(-84, 112, 3, 12, 46)}{foam(126, 168, 3, 13, 12)}</g>')
    for i in range(5):
        o.append(f'<ellipse cx="{bx + 6}" cy="{by + 18 + i * 9}" rx="{(150 + i * 26) * k * .9}" ry="{8 + i * 3}" fill="none" stroke="#d9f3dc" stroke-width="{1.300 - i * .15:.2f}" stroke-dasharray="{r.uniform(30, 60):.0f} {r.uniform(14, 40):.0f} {r.uniform(60, 90):.0f} {r.uniform(20, 50):.0f}" opacity="{.5 - i * .08:.2f}"/>')
    # birds that have seen enough
    for x, y, q in ((-.34, -150, 1), (-.39, -160, .8), (-.3, -168, .7), (-.42, -146, .6)):
        X, Y = bx + side * x * 393, by + y
        o.append(f'<path d="M{X - 6 * q:.1f} {Y - 2 * q:.1f}Q{X - 3 * q:.1f} {Y - 4 * q:.1f} {X:.1f} {Y:.1f}Q{X + 3 * q:.1f} {Y - 4 * q:.1f} {X + 6 * q:.1f} {Y - 2 * q:.1f}" stroke="#0d3a4a" stroke-width="1.100" fill="none" stroke-linecap="round"/>')
    # the cliff and the knight
    o.append(cliff(tip[1], tip, h, side))
    for i in range(3):
        o.append(foam(tip[0] - side * 90 - 24, tip[0] - side * 30 + 20, tip[1] + 330 + i * 9, 50 + i, 8, .6) if h > 1200 else '')
    o.append(f'<g transform="translate({tip[0] - side * 44} {tip[1]}) scale({side * scale} {scale})">{knight()}</g>')
    return ''.join(o) + '</svg>'


if __name__ == '__main__':
    out = sys.argv[1]
    open(f'{out}/tall.svg', 'w').write(picture(393, 852, 316, (212, 268), (282, 352), (142, 330), 1))
    R.seed(7)
    open(f'{out}/wide.svg', 'w').write(picture(1600, 1000, 470, (1010, 404), (1130, 540), (1385, 520), -1, scale=1.5))
