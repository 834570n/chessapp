# The armoured knight that stands behind the Iron knight look: python3 scripts/draw-knight.py
# Flat plates, lit from the left. Each half is drawn from the same plates in its own tones.
LIT = {'hi': '#7f8bb8', 'a': '#56618f', 'b': '#434d78', 'c': '#323a60', 'd': '#232947', 'red': '#d5323f', 'red2': '#a02335'}
SHADE = {'hi': '#56618f', 'a': '#3a4369', 'b': '#2c3355', 'c': '#212744', 'd': '#181d35', 'red': '#a02335', 'red2': '#741a2c'}
INK = '#0a0c1a'

CAPE = [('red2', 'M40 104C120 116 168 196 176 330C184 470 196 610 186 748L96 752L80 300Z'), ('red', 'M52 112C112 128 146 204 150 330C154 470 158 610 146 750L112 752L96 330Z')]
BODY = [
    ('c', 'M20 450L54 468L94 444L86 560L34 566Z'), ('b', 'M24 454L52 470L48 562L34 564Z'),
    ('b', 'M30 598L88 592L80 712L42 714Z'), ('a', 'M34 600L56 598L54 712L43 713Z'),
    ('a', 'M26 562L58 552L92 556L96 588L62 612L24 592Z'), ('hi', 'M34 566L58 558L58 604L30 590Z'),
    ('a', 'M38 712L82 708L104 742L104 750L34 750Z'), ('d', 'M42 722L90 720L96 730L38 734Z'),
    ('c', 'M8 394L90 372L102 440L56 472L12 448Z'), ('a', 'M8 394L48 384L56 472L12 448Z'),
    ('b', 'M0 342L80 326L92 376L0 398Z'), ('a', 'M0 298L66 284L82 328L0 348Z'),
    ('b', 'M0 116L42 110C70 118 94 144 98 178C102 222 88 262 66 288L0 302Z'), ('a', 'M0 116L38 110C58 130 66 170 60 214C56 246 44 272 26 296L0 302Z'),
    ('hi', 'M0 116L10 115L8 299L0 301Z'),
    ('c', 'M98 196L146 212L144 288L104 282Z'), ('a', 'M98 196L118 203L120 285L104 282Z'),
    ('c', 'M110 308L142 322L58 392L30 358Z'), ('b', 'M110 308L122 314L44 376L30 358Z'),
    ('a', 'M100 272L128 262L152 282L150 316L124 332L100 312Z'), ('hi', 'M108 278L126 272L126 322L106 306Z'),
    ('d', 'M96 190L148 208L146 232L94 214Z'), ('c', 'M96 168L152 188L148 216L94 196Z'),
    ('b', 'M44 96C84 74 134 84 152 128C160 152 158 174 152 194L98 174C86 142 72 124 42 114Z'), ('a', 'M44 96C80 78 116 86 132 118C140 142 138 162 134 186L98 174C86 142 72 124 42 114Z'),
    ('hi', 'M44 96C80 78 116 82 138 104C114 92 84 92 56 104Z'),
    ('d', 'M0 84L54 62L72 94L44 118L0 130Z'), ('b', 'M0 100L62 80L72 94L44 118L0 130Z'),
]
HELM = [
    ('b', 'M0 -96C36 -96 62 -68 64 -28L64 -8L0 -4Z'), ('a', 'M0 -96C24 -92 42 -66 44 -26L44 -8L0 -4Z'),
    ('c', 'M0 -14L66 -20L62 22L46 62L16 86L0 92Z'), ('a', 'M0 -14L30 -17L32 30L24 66L12 86L0 92Z'),
    ('b', 'M0 -26L68 -34L69 -18L0 -8Z'), ('hi', 'M0 -26L68 -34L68 -30L0 -21Z'),
    ('hi', 'M0 -100L6 -94L7 82L0 92Z'),
]
VISOR = 'M8 -3L58 -11L56 2L8 11Z'
HOLES = 'M18 34L17 62M30 32L28 56M42 28L39 46'
HAND = [('a', 'M0 340L26 336L46 348L56 382L22 398L0 398Z'), ('d', 'M4 354L40 350L42 356L4 361ZM4 370L46 366L48 372L4 377Z')]


def plates(items, t, w=2.4):
    return ''.join(f'<path d="{d}" fill="{t[c]}" stroke="{INK}" stroke-width="{w if c in "bcd" else 0}" stroke-linejoin="round"/>' for c, d in items)


def halves(draw):
    return f'<g transform="scale(-1 1)">{draw(LIT)}</g>{draw(SHADE)}'


plume = ('<path d="M-4 -92C-22 -128 0 -176 58 -184C116 -190 156 -152 164 -98C176 -66 170 -22 150 8C150 -30 138 -58 116 -74C122 -50 118 -28 108 -12C102 -48 78 -76 44 -84C26 -88 10 -88 -4 -92Z" fill="#d5323f" stroke="#0a0c1a" stroke-width="2.6" stroke-linejoin="round"/>'
         '<path d="M2 -94C10 -132 44 -152 84 -146C120 -140 144 -112 150 -72C130 -108 104 -122 74 -120C44 -118 20 -108 2 -94Z" fill="#a02335"/><path d="M8 -112C20 -144 52 -162 88 -160" stroke="#f2656c" stroke-width="3" fill="none" stroke-linecap="round"/>')
sword = ('<path d="M-10 404L10 404L8 736L0 758L-8 736Z" fill="#8f9ac4" stroke="#0a0c1a" stroke-width="2.4"/><path d="M0 404L10 404L8 736L0 758Z" fill="#56618f"/><path d="M-1.5 412L-1.5 700" stroke="#c9d1ee" stroke-width="2"/>'
         '<path d="M-70 392L70 392L76 400L70 410L-70 410L-76 400Z" fill="#c79a4b" stroke="#0a0c1a" stroke-width="2.4" stroke-linejoin="round"/><path d="M0 392L70 392L76 400L70 410L0 410Z" fill="#8d6a30"/>'
         '<circle cx="0" cy="326" r="13" fill="#c79a4b" stroke="#0a0c1a" stroke-width="2.4"/><circle cx="0" cy="326" r="5.5" fill="#d5323f"/>')
# A chess knight on the breastplate.
crest = '<path transform="translate(0 208) scale(1.05)" d="M-20 34L20 34L18 24C22 4 20 -20 4 -34L2 -42L-6 -35C-18 -28 -24 -14 -32 -2C-35 4 -30 11 -23 10C-14 9 -8 4 -2 2C-4 12 -14 16 -17 25Z" fill="#c79a4b" stroke="#0a0c1a" stroke-width="2.4" stroke-linejoin="round"/>'
helm = halves(lambda t: plates(HELM, t) + f'<path d="{VISOR}" fill="#05060f"/><path d="M20 1L46 -3L45 1L20 5Z" fill="#ff4a52"/><path d="{HOLES}" stroke="#05060f" stroke-width="4" stroke-linecap="round"/>')
figure = (halves(lambda t: plates(CAPE, t, 0)) + plume + halves(lambda t: plates(BODY, t)) + crest + sword + halves(lambda t: plates(HAND, t))
          + helm)
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 960">\n<g transform="translate(296 200)">{figure}</g>\n</svg>\n'
open('src/art/files/knight.svg', 'w').write(svg)
open('src/art/files/helm.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-92 -190 262 290">{plume}{helm}</svg>\n')
