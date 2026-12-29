# The scene behind the Light trail look: a cyan knight and an orange king on a floor of light.
# node scripts/draw-scenes.mjs runs this and turns its two SVG files into the pictures the app uses.
import random
import sys

CYAN, ORANGE = '#2fe6ff', '#ff8a2b'
KNIGHT = 'M66 150H138V138C138 126 130 121 131 106C133 78 126 48 100 34L96 16L82 30C62 36 52 52 42 70L30 90C27 97 33 106 42 105L50 102C58 103 66 98 74 95C74 108 60 116 60 130V138H54V150Z'
KNIGHT_IN = 'M72 62L80 58M100 48C114 62 118 84 114 108M62 138H136'
KING = 'M60 150H140V138L128 130C124 112 122 98 124 82L136 62C130 52 116 50 106 56V44H114V36H106V26H94V36H86V44H94V56C84 50 70 52 64 62L76 82C78 98 76 112 72 130L60 138Z'
KING_IN = 'M76 82H124M72 130H128M100 60V76'


class View:
    def __init__(self, w, h, cx, horizon, f, eye):
        self.w, self.h, self.cx, self.hz, self.f, self.eye = w, h, cx, horizon, f, eye

    def at(self, x, z, y=0.0):
        return self.cx + self.f * x / z, self.hz + self.f * (self.eye - y) / z


def line(a, b, colour, width, op):
    return f'<path d="M{a[0]:.1f} {a[1]:.1f}L{b[0]:.1f} {b[1]:.1f}" stroke="{colour}" stroke-width="{width:.2f}" opacity="{op:.3f}"/>'


def floor(v):
    o = ''
    steps = [.62, .8, 1.05, 1.5, 2.2, 3.2, 4.6, 6.6, 9.5, 14, 21, 34, 60]
    for x in range(-44, 45):
        for a, b in zip(steps, steps[1:]):
            p, q = v.at(x, a), v.at(x, b)
            if max(p[0], q[0]) < -40 or min(p[0], q[0]) > v.w + 40:
                continue
            m = (a + b) / 2
            o += line(p, q, CYAN, max(.4, 1.7 / m ** .55), min(.42, .5 / m ** .28) * (1 if x % 4 else 1.5))
    z = 1.0
    while z < 60:
        y = v.at(0, z)[1]
        if y < v.h + 20:
            o += line((0, y), (v.w, y), CYAN, max(.35, 1.6 / z ** .6), min(.4, .46 / z ** .3) * (1 if round(z) % 4 else 1.5))
        z += 1 if z < 24 else 4
    return o


def skyline(v, seed):
    r = random.Random(seed)
    o = ''
    x = -20
    while x < v.w + 20:
        w = r.uniform(9, 30) * v.f / 330
        mid = 1 - abs(x + w / 2 - v.cx) / (v.w * .5)
        h = (r.uniform(8, 34) + 46 * max(0, .5 - mid)) * v.f / 330
        top = v.hz - h
        c = ORANGE if x > v.w * .74 else CYAN
        cut = r.choice([0, 0, w * .3])
        o += f'<path d="M{x:.1f} {v.hz}V{top + cut:.1f}L{x + cut:.1f} {top:.1f}H{x + w:.1f}V{v.hz}Z" fill="#050d15" stroke="{c}" stroke-width=".7" stroke-opacity=".6"/>'
        for _ in range(r.randint(1, 3)):
            yy = r.uniform(top + 4, v.hz - 2)
            o += line((x + w * .2, yy), (x + w * r.uniform(.4, .8), yy), c, .9, .75)
        x += w + r.uniform(0, 7)
    return o


def wall(v, path, colour, height):
    """A ribbon of light that stands on the floor along a path with right angles."""
    o = ''
    for a, b in zip(path, path[1:]):
        p, q = v.at(*a), v.at(*b)
        P, Q = v.at(*a, height), v.at(*b, height)
        side = .34 if abs(a[0] - b[0]) < 1e-6 else .2
        o += f'<path d="M{p[0]:.1f} {p[1]:.1f}L{q[0]:.1f} {q[1]:.1f}L{Q[0]:.1f} {Q[1]:.1f}L{P[0]:.1f} {P[1]:.1f}Z" fill="{colour}" opacity="{side}"/>'
        for k in (.33, .66):
            o += line(v.at(*a, height * k), v.at(*b, height * k), colour, .7, .4)
        o += line(p, q, colour, 1.6, .9)
    top = 'L'.join('{:.1f} {:.1f}'.format(*v.at(*p, height)) for p in path)
    return o + ''.join(f'<path d="M{top}" stroke="{c}" stroke-width="{w}" opacity="{op}" {flt}/>' for c, w, op, flt in ((colour, 8, .55, 'filter="url(#glow)"'), (colour, 2.8, 1, ''), ('#fff', 1, .95, '')))


def piece(v, spot, tall, outline, inside, colour, dark, flip=1):
    x, y = v.at(*spot)
    s = tall * v.f / spot[1] / 134
    k = 1 / s
    body = (f'<path d="{outline}" fill="{dark}" fill-opacity=".93"/><path d="{outline}" stroke="{colour}" stroke-width="{11 * k ** .3:.1f}" opacity=".55" filter="url(#glow)"/>'
            f'<path d="{outline}{inside}" stroke="{colour}" stroke-width="{2.9 * k ** .6:.2f}"/><path d="{outline}" stroke="#fff" stroke-width="{1.1 * k ** .6:.2f}" opacity=".9"/>')
    place = lambda up: f'transform="translate({x:.1f} {y:.1f}) scale({s * flip:.4f} {s * up:.4f}) translate(-98 -150)" stroke-linejoin="round" stroke-linecap="round"'
    return (f'<g opacity=".2" filter="url(#soft)" {place(-.55)}>{body}</g><ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{70 * s:.1f}" ry="{11 * s:.1f}" fill="{colour}" opacity=".32" filter="url(#glow)"/><g {place(1)}>{body}</g>')


def picture(v, cyan_path, knight, orange_path, king, seed):
    r = random.Random(seed)
    w, h, hz = v.w, v.h, v.hz
    big = v.f / 330
    o = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" fill="none"><defs>'
         '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#020408"/><stop offset=".55" stop-color="#04101a"/><stop offset=".88" stop-color="#083246"/><stop offset="1" stop-color="#0f6a82"/></linearGradient>'
         '<linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#0a3d50"/><stop offset=".08" stop-color="#062230"/><stop offset=".35" stop-color="#04111a"/><stop offset="1" stop-color="#02060a"/></linearGradient>'
         f'<radialGradient id="warm" gradientUnits="userSpaceOnUse" cx="{w}" cy="{hz}" r="{230 * big}">' + ''.join(f'<stop offset="{t / 8}" stop-color="#ff8a2b" stop-opacity="{.42 * (1 - t / 8) ** 2.200:.3f}"/>' for t in range(9)) + '</radialGradient>'
         f'<filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="{6 * big ** .5:.1f}"/></filter><filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5"/></filter></defs>'
         f'<rect width="{w}" height="{hz}" fill="url(#sky)"/><rect width="{w}" height="{hz}" fill="url(#warm)"/>')
    # Light falls and rises between the city and the sky.
    for _ in range(int(16 * w / 393)):
        x, y = r.uniform(0, w), r.uniform(0, hz * .7)
        c = ORANGE if x > w * .74 else CYAN
        o += line((x, y), (x, y + r.uniform(14, 90) * big), c, r.uniform(.4, 1), r.uniform(.12, .4))
    for i, q in enumerate((92, 118, 124)):
        o += f'<circle cx="{v.cx:.0f}" cy="{hz}" r="{q * big:.0f}" stroke="{CYAN}" stroke-width="{(1.4, .6, 2.2)[i]}" opacity="{(.5, .35, .22)[i]}"/>'
    o += skyline(v, seed)
    o += f'<rect y="{hz}" width="{w}" height="{h - hz}" fill="url(#ground)"/>' + floor(v)
    o += f'<rect y="{hz - 5}" width="{w}" height="10" fill="{CYAN}" opacity=".55" filter="url(#glow)"/>' + line((0, hz), (w, hz), '#d9fbff', 1.2, .95)
    o += wall(v, orange_path, ORANGE, .34) + piece(v, king, 1.5, KING, KING_IN, ORANGE, '#1a0a02')
    o += wall(v, cyan_path, CYAN, .34) + piece(v, knight, 1.5, KNIGHT, KNIGHT_IN, CYAN, '#031018', -1)
    return o + '</svg>'


if __name__ == '__main__':
    out = sys.argv[1]
    open(f'{out}/tall.svg', 'w').write(picture(View(393, 852, 196, 268, 330, 1.25), [(-.2, .6), (-.2, 2.2), (-2.2, 2.2), (-2.2, 4.6), (-1.35, 4.6)], (-1.2, 4.6), [(9, 4.200), (3.400, 4.200), (3.400, 7.500), (2.300, 7.500)], (2.150, 6.9), 4))
    open(f'{out}/wide.svg', 'w').write(picture(View(1600, 1000, 1080, 400, 620, 1.35), [(-3.6, 1.5), (-3.6, 3.2), (-1.3, 3.2), (-1.3, 5.4), (-.35, 5.4)], (-.2, 5.2), [(12, 3.600), (2.700, 3.600), (2.700, 7), (2.500, 7)], (2.450, 6.600), 4))
