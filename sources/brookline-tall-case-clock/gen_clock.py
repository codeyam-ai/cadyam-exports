#!/usr/bin/env python3
"""The Brookline tall-case clock: a Federal grandfather clock for CadYam Woodworking.

Cherry case with maple stringing, ogee bracket feet, an arched waist door,
a hood with turned columns and an arched door round a painted break-arch
dial (moon arch, chapter ring, hour marks and hands), under a swan-neck
pediment with brass rosettes and three brass finials.

Every part is drawn in the front view and the end (side) view with the same
part id, so it assembles in 3D and the cut list comes from the drawing.
Inches. Front view: x across 0..20, y up. End view drawn at x = EX + depth,
depth running front (0) to back (11). Writes clock.txt.
"""
import math, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "clock.txt"
C = []
EX = 40.0
CH = "cherry"
MA = "maple"
BRASS = "#c9a14a"
DIAL = "#efe6cf"
INK = "#1f1b17"
MOON = "#2f4f86"


def f(v):
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def add(*lines):
    C.extend(lines)


def section(t):
    add(f"# === {t} ===")


def board(x0, y0, x1, y1, pid, part, view, thick, sp=CH, extra=""):
    add(f"board {f(x0)},{f(y0)} {f(x1)},{f(y1)} stock Custom thickness {f(thick)} species {sp} "
        f"part {part} part_id {pid} view {view}" + (f" {extra}" if extra else ""))


def curved(pts, pid, part, view, thick, sp=CH):
    add("polyline " + " ".join(f"{f(x)},{f(y)}" for x, y in pts) + " close",
        "make board last",
        f"set last stock Custom thickness {f(thick)} species {sp} part {part} part_id {pid} view {view}")


def end_rect(d0, y0, d1, y1, pid, part, thick, sp=CH):
    board(EX + d0, y0, EX + d1, y1, pid, part, "End", thick, sp)


def both(front, end, pid, part, thick, sp=CH, extra=""):
    """A straight part: front=(x0,y0,x1,y1), end=(d0,y0,d1,y1) in depth."""
    board(*front, pid, part, "Front", thick, sp, extra)
    d0, ey0, d1, ey1 = end
    board(EX + d0, ey0, EX + d1, ey1, pid, part, "End", thick, sp, extra)


def front_shape(pts, depth, pid, part, sp=CH):
    """A part whose outline shows in the front view, `depth`=(d0,d1) deep."""
    curved(pts, pid, part, "Front", depth[1] - depth[0], sp)
    ys = [y for _, y in pts]
    end_rect(depth[0], min(ys), depth[1], max(ys), pid, part, abs(min(ys) - max(ys)) and depth[1] - depth[0], sp)


def arc(cx, cy, r, a0, a1, n=24):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def band(path_out, path_in):
    """A closed outline between two paths (outer forward, inner back)."""
    return path_out + list(reversed(path_in))


W, D = 20.0, 11.0
add("app woodworking", "units imperial")

section("Ogee bracket feet: a reverse curve cut in both views, so each foot swells and tucks")
def ogee(x0, x1, flip):
    # outline in a 5" tall foot, the curve on the outer side
    pts = []
    h = 5.0
    for i in range(13):
        t = i / 12
        y = h * t
        bulge = 0.9 * math.sin(math.pi * t) - 0.35 * math.sin(2 * math.pi * t)
        x = x0 - bulge if not flip else x1 + bulge
        pts.append((x, y))
    inner = (x0 + 3.2, h) if not flip else (x1 - 3.2, h)
    toe = (x0 + 3.2, 1.6) if not flip else (x1 - 3.2, 1.6)
    if not flip:
        return [(x0, 0), (x0 + 2.4, 0), (x0 + 2.4, 1.0), toe] + [inner] + list(reversed(pts[1:]))
    return [(x1, 0), (x1 - 2.4, 0), (x1 - 2.4, 1.0), toe] + [inner] + list(reversed(pts[1:]))
for pid, part, x0, x1, flip, d0, d1, dflip in (
        ("FFL", "Front Left Foot", 0.0, 4.0, False, 0.0, 4.0, False),
        ("FFR", "Front Right Foot", 16.0, 20.0, True, 0.0, 4.0, False),
        ("BFL", "Back Left Foot", 0.0, 4.0, False, 7.0, 11.0, True),
        ("BFR", "Back Right Foot", 16.0, 20.0, True, 7.0, 11.0, True)):
    curved(ogee(x0, x1, flip), pid, part, "Front", 4.0)
    curved([(EX + x, y) for x, y in ogee(d0, d1, dflip)], pid, part, "End", 4.0)

section("The base case: front panel with a raised, stringed panel, sides and a moulded top")
both((0.75, 5, W - 0.75, 20), (0.25, 5, 1.0, 20), "BF", "Base Front", 0.75)
for pid, part, x in (("BSL", "Base Left Side", 0.75), ("BSR", "Base Right Side", W - 1.5)):
    both((x, 5, x + 0.75, 20), (1.0, 5, D - 0.5, 20), pid, part, 0.75, extra="joint Dado joint_depth 0.25")
both((1.5, 5, W - 1.5, 20), (D - 1.25, 5, D - 0.5, 20), "BB", "Base Back", 0.5, extra="joint Rabbet joint_depth 0.375")
# a raised panel on the base front, with maple stringing round it
both((3.5, 8, W - 3.5, 17), (0.0, 8, 0.25, 17), "BP", "Base Raised Panel", 0.25)
for pid, part, fr in (("BS1", "Base Stringing Left", (3.2, 7.7, 3.35, 17.3)), ("BS2", "Base Stringing Right", (W - 3.35, 7.7, W - 3.2, 17.3)),
                      ("BS3", "Base Stringing Bottom", (3.2, 7.7, W - 3.2, 7.85)), ("BS4", "Base Stringing Top", (3.2, 17.15, W - 3.2, 17.3))):
    both(fr, (0.15, fr[1], 0.25, fr[3]), pid, part, 0.1, sp=MA)
both((-0.25, 4.5, W + 0.25, 5.25), (-0.25, 4.5, D, 5.25), "BMB", "Base Bottom Moulding", 0.75)
both((-0.5, 20, W + 0.5, 21), (-0.5, 20, D, 21), "BMT", "Base Top Moulding", 1.0)
both((0.5, 21, W - 0.5, 21.75), (0.0, 21, D - 0.25, 21.75), "BMC", "Base Cove", 0.75)

section("The waist: a narrower case with fluted quarter columns and an arched, stringed door")
WX0, WX1, WY0, WY1 = 2.5, W - 2.5, 21.75, 57.0
both((WX0, WY0, WX0 + 0.75, WY1), (1.25, WY0, D - 1.0, WY1), "WSL", "Waist Left Side", 0.75)
both((WX1 - 0.75, WY0, WX1, WY1), (1.25, WY0, D - 1.0, WY1), "WSR", "Waist Right Side", 0.75)
both((WX0 + 0.75, WY0, WX1 - 0.75, WY1), (D - 1.5, WY0, D - 1.0, WY1), "WB", "Waist Back", 0.5, extra="joint Rabbet joint_depth 0.375")
both((WX0, WY0, WX1, WY1), (1.0, WY0, 1.75, WY1), "WF", "Waist Front Frame", 0.75)
# quarter columns: a maple capital and base on a cherry shaft, three brass flutes
for side, x in (("Left", WX0 - 0.9), ("Right", WX1 - 0.1)):
    both((x, WY0 + 1.2, x + 1.0, WY1 - 1.2), (0.4, WY0 + 1.2, 1.4, WY1 - 1.2), f"QC{side[0]}", f"{side} Quarter Column", 1.0)
    for k, (y0, y1) in enumerate(((WY0, WY0 + 1.2), (WY1 - 1.2, WY1))):
        both((x - 0.15, y0, x + 1.15, y1), (0.25, y0, 1.55, y1), f"QK{side[0]}{k}", f"{side} Column {'Base' if k == 0 else 'Capital'}", 1.3, sp=BRASS)
    for j in range(3):
        fx = x + 0.2 + 0.3 * j
        both((fx, WY0 + 2.2, fx + 0.08, WY1 - 2.2), (0.3, WY0 + 2.2, 0.4, WY1 - 2.2), f"QF{side[0]}{j}", f"{side} Column Flute", 0.08, sp=MA)
# the arched waist door, proud of the frame
DX0, DX1, DY0, DY1 = 5.0, W - 5.0, 25.0, 49.0
DR = (DX1 - DX0) / 2
door = [(DX0, DY0), (DX1, DY0)] + arc((DX0 + DX1) / 2, DY1, DR, 0, 180, 24)
curved(door, "WD", "Waist Door", "Front", 0.75)
end_rect(0.25, DY0, 1.0, DY1 + DR, "WD", "Waist Door", 0.75)
# maple stringing following the door's arch, and an oval inlay
inset = 0.6
outer = [(DX0 + inset, DY0 + inset)] + [(DX0 + inset, DY1)] + arc((DX0 + DX1) / 2, DY1, DR - inset, 180, 0, 24)[1:-1] + [(DX1 - inset, DY1), (DX1 - inset, DY0 + inset)]
inner = [(DX0 + inset + 0.15, DY0 + inset + 0.15)] + [(DX0 + inset + 0.15, DY1)] + arc((DX0 + DX1) / 2, DY1, DR - inset - 0.15, 180, 0, 24)[1:-1] + [(DX1 - inset - 0.15, DY1), (DX1 - inset - 0.15, DY0 + inset + 0.15)]
curved(band(outer, inner), "WDS", "Waist Door Stringing", "Front", 0.1, sp=MA)
end_rect(0.15, DY0 + inset, 0.25, DY1 + DR - inset, "WDS", "Waist Door Stringing", 0.1, sp=MA)
oval = [((DX0 + DX1) / 2 + 3.2 * math.cos(t), 36 + 5.0 * math.sin(t)) for t in [2 * math.pi * i / 36 for i in range(36)]]
oval_in = [((DX0 + DX1) / 2 + 3.0 * math.cos(t), 36 + 4.8 * math.sin(t)) for t in [2 * math.pi * i / 36 for i in range(36)]]
curved(oval, "WDO", "Waist Door Oval Inlay", "Front", 0.1, sp=MA)
end_rect(0.15, 31, 0.25, 41, "WDO", "Waist Door Oval Inlay", 0.1, sp=MA)
curved(oval_in, "WDV", "Waist Door Oval Veneer", "Front", 0.12, sp="#8a3b22")
end_rect(0.13, 31.2, 0.25, 40.8, "WDV", "Waist Door Oval Veneer", 0.12, sp="#8a3b22")
# a brass escutcheon
both((W / 2 - 0.25, 30.0, W / 2 + 0.25, 30.9), (0.05, 30.0, 0.25, 30.9), "WK", "Door Escutcheon", 0.2, sp=BRASS)
both((-0.25 + 1.5, WY1, W + 0.25 - 1.5, WY1 + 1.0), (0.25, WY1, D - 0.5, WY1 + 1.0), "WMT", "Waist Top Moulding", 1.0)
both((0.25, WY1 + 1.0, W - 0.25, WY1 + 2.0), (-0.25, WY1 + 1.0, D, WY1 + 2.0), "HMB", "Hood Bottom Moulding", 1.0)

section("The hood: sides, turned columns, and an arched door framing the dial")
HY0, HY1 = WY1 + 2.0, WY1 + 23.0
both((0.75, HY0, 1.5, HY1), (0.5, HY0, D - 0.75, HY1), "HSL", "Hood Left Side", 0.75)
both((W - 1.5, HY0, W - 0.75, HY1), (0.5, HY0, D - 0.75, HY1), "HSR", "Hood Right Side", 0.75)
both((1.5, HY0, W - 1.5, HY1), (D - 1.25, HY0, D - 0.75, HY1), "HB", "Hood Back", 0.5)
# turned columns: a vase profile in both views, brass capitals and bases
def turned(x0, x1, y0, y1):
    cx = (x0 + x1) / 2
    r = (x1 - x0) / 2
    left, right = [], []
    for i in range(21):
        t = i / 20
        y = y0 + (y1 - y0) * t
        rr = r * (0.72 + 0.28 * math.cos(2 * math.pi * t) * 0.5 + 0.14 * math.sin(math.pi * t))
        left.append((cx - rr, y))
        right.append((cx + rr, y))
    return left + list(reversed(right))
for side, x in (("Left", 0.0), ("Right", W - 1.6)):
    pid = f"HC{side[0]}"
    curved(turned(x, x + 1.6, HY0 + 1.0, HY1 - 1.0), pid, f"{side} Hood Column", "Front", 1.6)
    curved([(EX + d, y) for d, y in turned(-0.2, 1.4, HY0 + 1.0, HY1 - 1.0)], pid, f"{side} Hood Column", "End", 1.6)
    for k, (y0, y1) in enumerate(((HY0, HY0 + 1.0), (HY1 - 1.0, HY1))):
        both((x - 0.1, y0, x + 1.7, y1), (-0.3, y0, 1.5, y1), f"{pid}{k}", f"{side} Column {'Plinth' if k == 0 else 'Capital'}", 1.8, sp=BRASS)
# the dial: a painted break-arch dial board, its moon arch, chapter ring, marks and hands
DCX, DCY, DRAD = W / 2, HY0 + 8.0, 5.6
dial = [(DCX - 6.0, HY0 + 1.6), (DCX + 6.0, HY0 + 1.6), (DCX + 6.0, HY0 + 14.0)] + arc(DCX, HY0 + 14.0, 6.0, 0, 180, 30)[1:] + [(DCX - 6.0, HY0 + 1.6)]
curved(dial[:-1], "DL", "Painted Dial", "Front", 0.25, sp=DIAL)
end_rect(2.0, HY0 + 1.6, 2.25, HY0 + 20.0, "DL", "Painted Dial", 0.25, sp=DIAL)
# the moon arch: a blue half disc with a smaller cream one in front of it
# (a band-shaped part came out in the wrong colour, a CadYam bug)
curved(arc(DCX, HY0 + 14.0, 5.2, 0, 180, 24), "DM", "Moon Arch", "Front", 0.2, sp=MOON)
end_rect(1.8, HY0 + 14.0, 2.0, HY0 + 19.2, "DM", "Moon Arch", 0.2, sp=MOON)
curved(arc(DCX, HY0 + 14.0, 3.2, 0, 180, 24), "DMC", "Moon Arch Ground", "Front", 0.1, sp=DIAL)
end_rect(1.7, HY0 + 14.0, 1.8, HY0 + 17.2, "DMC", "Moon Arch Ground", 0.1, sp=DIAL)
# a gold moon and stars on the arch
for i, (a, rr) in enumerate(((60, 4.2), (95, 4.4), (125, 4.0))):
    sx, sy = DCX + rr * math.cos(math.radians(a)), HY0 + 14.0 + rr * math.sin(math.radians(a))
    star = [(sx + (0.32 if k % 2 == 0 else 0.13) * math.cos(math.pi / 2 + k * math.pi / 5),
             sy + (0.32 if k % 2 == 0 else 0.13) * math.sin(math.pi / 2 + k * math.pi / 5)) for k in range(10)]
    curved(star, f"DS{i}", "Dial Star", "Front", 0.06, sp=BRASS)
    end_rect(1.64, sy - 0.3, 1.7, sy + 0.3, f"DS{i}", "Dial Star", 0.06, sp=BRASS)
ring = arc(DCX, DCY, DRAD, 0, 360, 48)[:-1]
ring_in = arc(DCX, DCY, DRAD - 0.18, 0, 360, 48)[:-1]
# the chapter ring as two half bands (one outline with a slit crashes the mesher)
for k, (a0, a1) in enumerate(((0, 180), (180, 360))):
    half = band(arc(DCX, DCY, DRAD, a0, a1, 24), arc(DCX, DCY, DRAD - 0.18, a0, a1, 24))
    curved(half, f"DR{k}", "Chapter Ring", "Front", 0.04, sp=INK)
    ys = [p[1] for p in half]
    end_rect(1.94, min(ys), 1.98, max(ys), f"DR{k}", "Chapter Ring", 0.04, sp=INK)
for h in range(12):
    a = math.radians(90 - 30 * h)
    big = h % 3 == 0
    r0, r1 = DRAD - (1.1 if big else 0.8), DRAD - 0.3
    wdt = 0.16 if big else 0.08
    nx, ny = math.cos(a), math.sin(a)
    px, py = -ny * wdt / 2, nx * wdt / 2
    pts = [(DCX + nx * r0 + px, DCY + ny * r0 + py), (DCX + nx * r1 + px, DCY + ny * r1 + py),
           (DCX + nx * r1 - px, DCY + ny * r1 - py), (DCX + nx * r0 - px, DCY + ny * r0 - py)]
    curved(pts, f"DH{h}", "Hour Mark", "Front", 0.04, sp=INK)
    end_rect(1.94, min(p[1] for p in pts), 1.98, max(p[1] for p in pts) + 0.01, f"DH{h}", "Hour Mark", 0.04, sp=INK)
# hands at ten past ten, the classic clock-face time
for pid, part, ang, ln, wd, d in (("HH", "Hour Hand", 145, 3.0, 0.22, 1.85), ("MH", "Minute Hand", 30, 4.4, 0.14, 1.8)):
    a = math.radians(ang)
    nx, ny = math.cos(a), math.sin(a)
    px, py = -ny, nx
    pts = [(DCX - nx * 0.6 + px * wd, DCY - ny * 0.6 + py * wd), (DCX + nx * ln * 0.8 + px * wd * 1.6, DCY + ny * ln * 0.8 + py * wd * 1.6),
           (DCX + nx * ln, DCY + ny * ln), (DCX + nx * ln * 0.8 - px * wd * 1.6, DCY + ny * ln * 0.8 - py * wd * 1.6),
           (DCX - nx * 0.6 - px * wd, DCY - ny * 0.6 - py * wd)]
    curved(pts, pid, part, "Front", 0.05, sp=INK)
    end_rect(d, min(p[1] for p in pts), d + 0.05, max(p[1] for p in pts), pid, part, 0.05, sp=INK)
both((DCX - 0.3, DCY - 0.3, DCX + 0.3, DCY + 0.3), (1.7, DCY - 0.3, 1.95, DCY + 0.3), "HUB", "Hand Boss", 0.25, sp=BRASS)
# the hood door: stiles and bottom rail with an arched top rail round the dial's break arch
for pid, part, x in (("HDL", "Hood Door Left Stile", DCX - 7.0), ("HDR", "Hood Door Right Stile", DCX + 6.0)):
    both((x, HY0 + 0.6, x + 1.0, HY0 + 14.0), (0.75, HY0 + 0.6, 1.5, HY0 + 14.0), pid, part, 0.75)
both((DCX - 7.0, HY0 + 0.6, DCX + 7.0, HY0 + 1.6), (0.75, HY0 + 0.6, 1.5, HY0 + 1.6), "HDB", "Hood Door Bottom Rail", 0.75)
top = arc(DCX, HY0 + 14.0, 7.0, 0, 180, 30)
top_in = arc(DCX, HY0 + 14.0, 6.0, 0, 180, 30)
curved(band(top, top_in), "HDA", "Hood Door Arched Rail", "Front", 0.75)
end_rect(0.75, HY0 + 14.0, 1.5, HY0 + 21.0, "HDA", "Hood Door Arched Rail", 0.75)
# the fretwork-free hood face above the stiles: two spandrel boards beside the arch
for side, sx0, sx1 in (("Left", 1.5, DCX - 7.0), ("Right", DCX + 7.0, W - 1.5)):
    pts = [(sx0, HY0 + 14.0), (sx1, HY0 + 14.0)] + ([(sx1, HY1)] if side == "Left" else [])
    if side == "Left":
        sp_pts = [(sx0, HY0 + 0.6), (sx1, HY0 + 0.6), (sx1, HY1), (sx0, HY1)]
    else:
        sp_pts = [(sx0, HY0 + 0.6), (sx1, HY0 + 0.6), (sx1, HY1), (sx0, HY1)]
    both((sp_pts[0][0], sp_pts[0][1], sp_pts[1][0], sp_pts[2][1]), (1.25, HY0 + 0.6, 1.75, HY1), f"HP{side[0]}", f"Hood {side} Pilaster", 0.5)
# the corners above the arch, up to where the arch meets the cornice
meet = math.degrees(math.asin((HY1 - HY0 - 14.0) / 7.0))
for side, a0, a1, xe in (("Left", 180, 180 - meet, DCX - 7.0), ("Right", meet, 0, DCX + 7.0)):
    face = arc(DCX, HY0 + 14.0, 7.0, a0, a1, 12) + [(xe, HY1)]
    curved(face, f"HSP{side[0]}", f"Hood {side} Spandrel", "Front", 0.5)
    end_rect(1.25, HY0 + 14.0, 1.75, HY1, f"HSP{side[0]}", f"Hood {side} Spandrel", 0.5)
both((-0.25, HY1, W + 0.25, HY1 + 1.25), (-0.25, HY1, D, HY1 + 1.25), "HMT", "Hood Cornice", 1.25)

section("Swan-neck pediment: two scrolled mouldings rising to brass rosettes, a centre plinth and finials")
PY = HY1 + 1.25
tymp = [(0.5, PY), (W - 0.5, PY)]
def scroll(sign):
    # an S rising from the outer corner to a rosette near the centre
    pts_o, pts_i = [], []
    for i in range(25):
        t = i / 24
        x = W / 2 + sign * (W / 2 - 0.5 - (W / 2 - 3.2) * t)
        # a swan's neck: rises gently off the corner, steepens, then rolls over
        y = PY + 0.8 + 5.0 * (math.sin(math.pi / 2 * t) ** 2) + 0.6 * math.sin(math.pi * t)
        pts_o.append((x, y + 1.3))
        pts_i.append((x, y))
    return pts_o, pts_i
for side, sign in (("Left", -1), ("Right", 1)):
    o, i = scroll(sign)
    curved(band(o, i), f"PS{side[0]}", f"{side} Swan-Neck Moulding", "Front", 1.0)
    end_rect(-0.25, min(p[1] for p in i), 0.75, max(p[1] for p in o), f"PS{side[0]}", f"{side} Swan-Neck Moulding", 1.0)
    # the tympanum under each scroll
    under = [(W / 2 + sign * (W / 2 - 0.5), PY)] + i + [(W / 2 + sign * 3.2, PY)]
    curved(under, f"PT{side[0]}", f"{side} Tympanum", "Front", 0.75)
    end_rect(0.75, PY, 1.5, max(p[1] for p in i), f"PT{side[0]}", f"{side} Tympanum", 0.75)
    # a brass rosette where the scroll ends
    rx, ry = o[-1][0], (o[-1][1] + i[-1][1]) / 2
    ros = arc(rx, ry, 1.05, 0, 360, 24)[:-1]
    curved(ros, f"PR{side[0]}", f"{side} Rosette", "Front", 0.4, sp=BRASS)
    end_rect(-0.55, ry - 1.05, -0.15, ry + 1.05, f"PR{side[0]}", f"{side} Rosette", 0.4, sp=BRASS)
# finials: an urn and flame on a plinth, at the centre and both corners
def urn(cx, y0, s):
    prof = [(0.0, 0.0), (0.45, 0.0), (0.45, 0.15), (0.25, 0.3), (0.55, 0.75), (0.6, 1.1), (0.4, 1.4), (0.18, 1.55),
            (0.3, 1.8), (0.22, 2.2), (0.08, 2.8), (0.0, 3.1)]
    right = [(cx + r * s, y0 + y * s) for r, y in prof]
    left = [(cx - r * s, y0 + y * s) for r, y in reversed(prof)]
    return right + left[1:-1]
for pid, part, cx, cy, cd in (("FC", "Centre Finial", W / 2, PY + 6.8, 0.6), ("FL", "Left Finial", 1.1, PY + 1.0, 0.6), ("FR", "Right Finial", W - 1.1, PY + 1.0, 0.6)):
    both((cx - 0.9, cy - 1.0, cx + 0.9, cy), (cd - 0.9, cy - 1.0, cd + 0.9, cy), pid + "P", part.replace("Finial", "Finial Plinth"), 1.8)
    curved(urn(cx, cy, 1.6), pid, part, "Front", 1.9, sp=BRASS)
    curved([(EX + x - cx + cd, y) for x, y in urn(cx, cy, 1.6)], pid, part, "End", 1.9, sp=BRASS)
centre = [(W / 2 - 1.2, PY), (W / 2 + 1.2, PY), (W / 2 + 1.2, PY + 5.8), (W / 2 - 1.2, PY + 5.8)]
both((W / 2 - 1.2, PY, W / 2 + 1.2, PY + 5.8), (0.75, PY, 1.5, PY + 5.8), "PCB", "Pediment Centre Block", 0.75)

open(OUT, "w").write("\n".join(C) + "\n")
print(f"wrote {OUT}: {len(C)} lines")
