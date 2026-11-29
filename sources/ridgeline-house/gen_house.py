#!/usr/bin/env python3
"""Generator for "Ridgeline House": a modern two-storey house in CadYam's
Architecture app, for the public gallery.

Writes house.txt (one CadYam command per line). VARIANT=ground leaves the
upper floor and roofs out, for interior pictures of the ground floor;
VARIANT=noroof leaves only the roofs out.

Plan: x runs east, y north, in feet. The garden and the glass face south
(y = 0, toward the web page's opening camera); the street and the front
door are on the north. Ground floor 46' x 32' plus a one-storey study wing
to the north-east; the upper floor sits on the 46' x 32' box.
"""
import os

VARIANT = os.environ.get("VARIANT", "full")
GROUND = VARIANT == "ground"
NO_ROOF = VARIANT in ("ground", "noroof")
# NEW=1 (default) uses features landed 2026-11-28: a U-shaped (switchback) stair in the
# entry hall, and pocket / bifold doors. NEW=0 keeps a straight stair.
NEW = os.environ.get("NEW", "1") == "1"
L = []


def c(*lines):
    L.extend(lines)


def note(s):
    L.append("# " + s)


FRAME = "frame Black aluminum"
# Public-domain paintings from the Art Institute of Chicago (CC0), in ./art
# beside this script; their paths are written into the picture lines when it runs.
ART = os.path.abspath(os.environ.get("ART", os.path.join(os.path.dirname(os.path.abspath(__file__)), "art")))


def pic(name):
    return f' picture "{os.path.join(ART, name + ".jpg")}"'

c("app architecture")
c("units imperial")

# =============================================================== ground floor
note("GROUND FLOOR: one 38' x 32' great room (living, dining, kitchen) behind a")
note("south window wall, an entry & stair hall, powder room, pantry, and a")
note("one-storey study wing on the street side.")
c("wall 0,0 46',0 46',32' 0,32' close")
c("wall 46',12' 56',12' 56',32' 46',32'")
c("wall 38',0 38',32'")
c("wall 38',12' 46',12'")
c("wall 38',6' 46',6'")
for name, pt in [("Great room", "18',16'"), ("Entry", "42',22'"), ("Powder", "42',9'"),
                 ("Pantry", "42',3'"), ("Study", "51',22'")]:
    c(f"room {pt}", f"set last name {name}")

note("Doors where people walk")
c("door 40',32' 42\" style glass hinge right")      # front door, off the street
c("opening 38',28'6\" 60\"" if NEW else "opening 38',24' 60\"")  # entry -> great room
c("door 46',29'6\" 32\"")                           # entry -> study
c("door 40',12' 30\"" + (" style pocket" if NEW else ""))  # powder off the hall
c("door 38',1'9\" 24\"" + (" style pocket" if NEW else ""))
c("window 43',0 24\"", f"set last sill 4'0\" {FRAME}")                            # pantry off the kitchen

note("The south window wall onto the terrace, a glass door, the kitchen window")
c("window 13'6\",0 24' style wall columns 6", f"set last sill 0'2\" head 9'0\" {FRAME}")
c("door 28'6\",0 36\" style glass hinge left opens out")
c("window 33',0 48\"", f"set last sill 3'6\" head 7'0\" {FRAME}")
note("Street side, west and the study")
c("window 6',32' 72\"", f"set last sill 1'6\" head 8'0\" {FRAME}")
c("window 18',32' 36\"", f"set last {FRAME}")
c("window 30',32' 72\"", f"set last sill 3'0\" head 8'0\" {FRAME}")
c("window 0,23' 72\"", f"set last sill 1'6\" head 8'0\" {FRAME}")
c("window 56',22' 60\"", f"set last {FRAME}")
c("window 51',32' 48\"", f"set last {FRAME}")
c("window 51',12' 72\" style wall columns 2", f"set last sill 0'6\" head 8'0\" {FRAME}")


def upper_floor():
    note("UPPER FLOOR, 10' up: the primary suite over the garden with its own")
    note("balcony, two bedrooms and a family bath on the street side, a laundry,")
    note("and a sunny loft over the stair.")
    c("level 10'")
    c("wall 0,0 46',0 46',32' 0,32' close")
    c("wall 0,18' 38',18'" if NEW else "wall 0,18' 42',18'")
    if NEW:
        c("wall 38',18' 38',32'")   # laundry closet beside the open stair hall
    else:
        c("wall 42',18' 42',32'")
    c("wall 14',18' 14',32'")
    c("wall 22',18' 22',32'")
    c("wall 34',18' 34',32'")
    c("wall 0,13' 36',13'")
    c("wall 36',0 36',13'")
    c("wall 20',0 20',13'")
    c("wall 30',0 30',13'")
    for name, pt in [("Bedroom 2", "7',25'"), ("Bath", "18',25'"), ("Bedroom 3", "28',25'"),
                     ("Laundry", "36',25'" if NEW else "38',25'"), ("Hall", "40',16'"), ("Primary", "10',7'"),
                     ("Primary bath", "25',7'"), ("Closet", "33',7'")]:
        c(f"room {pt}", f"set last name {name}")
    c("door 7',18' 32\"")
    c("door 18',18' 30\"")
    c("door 28',18' 32\"")
    c("door 36',18' 30\" style bifold" if NEW else "door 38',18' 30\"")
    c("door 10',13' 32\"")
    c("door 20',9' 30\"")
    c("door 30',3' 30\"" + (" style pocket" if NEW else ""))
    note("Upper windows; the primary opens onto its balcony through a glass door")
    c("window 7',32' 60\"", f"set last {FRAME}")
    c("window 18',32' 24\"", f"set last sill 5'0\" {FRAME}")
    c("window 28',32' 60\"", f"set last {FRAME}")
    c("window 0,25' 36\"", f"set last {FRAME}")
    c("window 0,7' 48\"", f"set last {FRAME}")
    c("door 5',0 36\" style glass opens out")
    c("window 12',0 9' style wall columns 3", f"set last sill 1'0\" head 8'0\" {FRAME}")
    c("window 25',0 36\"", f"set last sill 4'6\" {FRAME}")
    c("window 41',0 8' style wall columns 2", f"set last sill 1'0\" head 8'0\" {FRAME}")
    c("window 46',6' 48\"", f"set last {FRAME}")
    c("window 46',23' 8' style wall columns 2", f"set last sill 1'6\" head 8'0\" {FRAME}")
    if not NO_ROOF:
        c("roof 0,0 46',0 46',32' 0,32' shed 2/12 ridge 180 overhang 2'")
        c("set last material Metal roof gable_siding #d9d5cc")


if not GROUND:
    upper_floor()

c("level 0")
note("The stair rises from the entry along its east wall, toward the garden")
if NEW:
    note("A switchback stair: up along the hall's west wall, a landing across both")
    note("flights at the north end, and back down-hall to arrive by the loft")
    c("staircase 39'11\",15' 39'11\",22' width 40\" U right gap 4\"" + (" to 10'" if GROUND else ""))
else:
    c("staircase 43'11\",27' 43'11\",15' width 42\"" + (" to 10'" if GROUND else ""))
if not NO_ROOF:
    note("A planted roof on the study wing")
    c("roof 46',12' 56',12' 56',32' 46',32' flat overhang 1'6\"")
    c("set last material #6f8a4c")

# =============================================================== finishes
UPPER_ROOMS = {"Hall", "Primary", "Bedroom 2", "Bedroom 3", "Bath", "Primary bath",
               "Laundry", "Closet"}


def finish(surface, what, room):
    if GROUND and room in UPPER_ROOMS:
        return
    c(f"finish {surface} {what} in {room}")


note("Finishes: herringbone oak and warm white below, calm colour above")
finish("floor", "herringbone oak", "Great room")
finish("walls", "warm white", "Great room")
finish("floor", "slate tile", "Entry")
finish("walls", "warm white", "Entry")
finish("floor", "white tile", "Powder")
finish("walls", "#8fa392", "Powder")
finish("floor", "oak", "Pantry")
finish("floor", "herringbone walnut", "Study")
# The study's own walls stay plain: a one-storey room's wall finish also
# paints the two-storey wall above it outside (see the report), so only its
# far east wall, one storey high, gets the wood panelling.
finish("walls", "#d9d5cc", "Study")  # the outside plaster's own colour
c("finish Study east wall wood paneling")
c("finish Study north wall wood paneling")
finish("floor", "oak", "Hall")
finish("walls", "warm white", "Hall")
finish("floor", "oak", "Primary")
finish("walls", "greige", "Primary")
finish("floor", "grey carpet", "Bedroom 2")
finish("walls", "sage", "Bedroom 2")
finish("floor", "grey carpet", "Bedroom 3")
finish("walls", "sky blue", "Bedroom 3")
finish("floor", "white tile", "Bath")
finish("walls", "subway tile", "Bath")
finish("floor", "slate tile", "Primary bath")
finish("walls", "white tile", "Primary bath")
finish("floor", "white tile", "Laundry")
finish("floor", "oak", "Closet")

# =============================================================== furniture
note("Living, by the glass: a sectional round a marble fireplace on the west wall")
c("place marble fireplace 0'9\",9' facing east")
c("place large framed art above marble fireplace" + pic("kandinsky-improvisation-30"))
c("place rug, 9×12′ 9',9'")
c("place sectional with left chaise 12',9' facing west")
c("place coffee table 7',9'")
c("place accent chair 5',3' facing 30°")
c("place arc floor lamp 15',14'")
c("place fiddle-leaf fig 1'6\",1'6\"")
note("Dining on the window wall under a globe chandelier")
c("place trestle table 20',8'")
c("place upholstered dining chairs around trestle table")
c("place globe chandelier 20',8'")
note("Kitchen: a run on the east wall, a long island, pendants")
X = "36'9\""
c(f"place dishwasher {X},5' facing west")
c(f"place shaker base cabinet, 36×24″ {X},7'6\" facing west")
c(f"place kitchen sink {X},10'6\" facing west")
c(f"place range {X},13'9\" facing west")
c("place range hood, 36×22″ 36'10\",13'9\" facing west")
c(f"place shaker base cabinet, 36×24″ {X},16'6\" facing west")
c("place refrigerator 36'6\",19'6\" facing west")
for y in ["7'6\"", "10'6\"", "16'6\""]:
    c(f"place shaker upper cabinet, 36×12″ 37'3\",{y} facing west")
c("backsplash white tile")
c("place island 31',11' facing west")
c("place 3 bar stools around island")
c("place pendant light 31',9'")
c("place pendant light 31',13'")
note("The street half: a reading lounge with bookcases and a TV wall")
c("place rug, 8×10′ 15',25'")
c("place sofa 15',22' facing north")
c("place tv console 15',31' facing south")
c("place round coffee table 15',25'")
c("place armchair 9',26' facing east")
c("place bookcase 24',31' facing south")
c("place bookcase 27',31' facing south")
c("place floor lamp 21',22'")
c("place monstera 34',30'")
note("Entry, powder room, pantry and study")
if NEW:
    c("place console table 45',26'6\" facing west")
    c("place round mirror in Entry on east wall")
else:
    c("place console table in Entry against west wall")
    c("place round mirror in Entry on west wall")
c("place toilet in Powder against east wall")
c("place pedestal sink in Powder against south wall")
c("place pantry in Pantry against east wall")
c("place pantry in Pantry against south wall")
c("place desk in Study against east wall")
c("place desk chair in Study at desk")
c("place bookcase in Study against north wall")
c("place armchair in Study near 49',16'")
c("place table lamp on desk")
c("place framed art in Study on west wall" + pic("lautrec-moulin-rouge"))

if not GROUND:
    c("level 10'")
    c("place king bed in Primary against west wall")
    c("place nightstand in Primary left of king bed")
    c("place nightstand in Primary right of king bed")
    c("place table lamp on nightstand")
    c("place dresser in Primary against east wall")
    c("place accent chair in Primary near 15',4'")
    c("place rug, 8×10′ in Primary centre")
    c("place bathtub in Primary bath against south wall")
    c("place shower in Primary bath against north wall")
    c("place double vanity in Primary bath against east wall")
    c("place toilet in Primary bath against west wall")
    c("place wardrobe in Closet against east wall")
    c("place queen bed in Bedroom 2 against west wall")
    c("place nightstand in Bedroom 2 left of queen bed")
    c("place desk in Bedroom 2 against east wall")
    c("place full bed in Bedroom 3 against east wall")
    c("place dresser in Bedroom 3 against west wall")
    c("place bathtub in Bath against north wall")
    c("place vanity, 36×21″ in Bath against east wall")
    c("place toilet in Bath against west wall")
    c("place stacked washer-dryer in Laundry against east wall")
    c("place utility sink in Laundry against north wall")
    c("place sofa in Hall near 41',6' facing north")
    c("place bookcase in Hall against west wall")
    c("place framed art in Primary on east wall" + pic("gauguin-day-of-the-god"))
    c("place floor lamp in Primary near 16',11'")
    c("place framed art in Bedroom 2 on south wall" + pic("van-gogh-grapes-lemons"))
    c("place table lamp on desk")
    c("place round mirror in Bath on east wall")
    c("place wall sconce in Primary bath on east wall")
    c("place snake plant in Primary bath near 28',11'")
    c("place framed art in Bedroom 3 on west wall" + pic("cezanne-basket-of-apples"))
    c("place floor lamp in Bedroom 3 near 23',30'")
    c("place arc floor lamp in Hall near 44',8'")
    c("place monstera in Hall near 37',2'")
    c("place framed art in Hall on north wall left" + pic("monet-stacks-of-wheat"))
    c("place framed art in Hall on north wall right" + pic("kandinsky-two-poplars"))

# =============================================================== outside
c("level 0")
note("Cedar boards wrap the study wing's outside: 1\" panels on its south and")
note("east faces, cut round the windows (the walls' outside face is fixed plaster)")


def ft(v):
    """Feet (float) to a CadYam feet-inches length."""
    sign = "-" if v < 0 else ""
    v = abs(v)
    f = int(v)
    i = round((v - f) * 12, 2)
    return sign + (f"{f}'{i:g}\"" if i else f"{f}'")


def clad(x0, y0, x1, y1, z0, z1):
    c(f"rect {ft(x0)},{ft(y0)} {ft(x1)},{ft(y1)}")
    c(f"extrude last {ft(z1 - z0)} from {ft(z0)}")
    c("set last material Cedar")


OUT = 3.25 / 12          # half the 6-1/2" exterior wall
T = 1 / 12               # board thickness
S = 12 - OUT             # wing south face, y
E = 56 + OUT             # wing east face, x
clad(46 + OUT, S - T, 48, S, 0, 8)                 # south, left of the glass
clad(54, S - T, E + T, S, 0, 8)                    # south, right of the glass
clad(E, S - T, E + T, 19.5, 0, 8)                  # east, south of the window
clad(E, 24.5, E + T, 32 + OUT + T, 0, 8)           # east, north of the window
clad(E, 19.5, E + T, 24.5, 0, 3)                   # under the sill
clad(E, 19.5, E + T, 24.5, 7, 8)                   # over the head
note("...and the same cedar wraps the main house's south-east corner below")
note("(round the pantry window) and fills the blank bath wall upstairs")
X0 = 46 + OUT            # main box east face, x
Y0 = -OUT                # main box south face, y
clad(36, Y0 - T, 42, Y0, 0, 8)
clad(44, Y0 - T, X0 + T, Y0, 0, 8)
clad(42, Y0 - T, 44, Y0, 0, 4)
clad(42, Y0 - T, 44, Y0, 7, 8)
clad(X0, Y0 - T, X0 + T, S, 0, 8)
if not GROUND:
    clad(27, Y0 - T, 36.8, Y0, 10, 18)
note("The lot: a round lawn plinth the house and garden sit on")
c("circle 28',5' 46'")
c("extrude last 8\" from -8-1/2\"")
c("set last material Lawn")
note("The garden terrace: ipe decking, a lap pool, dining and loungers")
c("deck 0,-26' 40',0 height 6\"")
c("set last material Ipe")
c("rect 6',-23' 36',-15'")
c("extrude last 1\" from 6\"")
c("set last material Water")
# Between the balcony's posts (2' and 10' along its outer edge), not on one
c("place dining table 6',-6' facing east")
c("place dining chairs around it")
c("place chaise 12'6\",-11' facing south")
c("place side table 16'3\",-11'")
c("place chaise 20',-11' facing south")
c("place side table 23'9\",-11'")
c("place chaise 27'6\",-11' facing south")
c("place snake plant 38',-8'")
c("place olive tree in a pot 38',-12'")
c("place snake plant 38',-16'")
c("place olive tree in a pot 37',-3'")
c("place olive tree in a pot 2',-24'")
if not GROUND:
    note("The primary bedroom's balcony, railed in glass")
    c("deck 2',-6' 18',0 height 10'")
    c("set last material Ipe railing Glass")
note("A cedar hot tub on its own small deck, and a paver path to it")
c("deck 44',-20' 54',-10' height 6\"")
c("set last material Ipe")
# (place cedar hot tub isn't in this app's catalog, so the tub is drawn:
# a cedar drum with steaming water just under its rim)
c("circle 49',-15' 3'6\"")
c("extrude last 2'8\" from 6\"")
c("set last material Cedar")
c("circle 49',-15' 3'1\"")
c("extrude last 1\" from 3'2\"")
c("set last material Water")
c("rect 40',-16' 44',-14'")
c("extrude last 1\" from 0")
c("set last material Pavers")
c("place japanese maple 62',-12' height 9'")
c("place serviceberry 16',-36' height 11'")
note("A front stoop at the street door")
c("deck 37'6\",32' 43',36' height 6\"")
c("set last material Ipe")
note("Trees: tall ones to the street side, ornamentals by the terrace")
c("place red oak -10',24' height 30'")
c("place paper birch 6',40' height 26'")
c("place sugar maple 30',44' height 28'")
c("place paper birch 62',30' height 26'")
c("place japanese maple 58',42' height 12'")
c("place serviceberry -8',-18' height 16'")
c("place dogwood -10',-2' height 14'")
note("A concrete walk from the street to the door, and a lounge corner by the pool")
c("deck 38',36' 42',49' height 2\"")
c("set last material Concrete")
c("place round coffee table 37',-20'")
c("place accent chair 37',-17' facing south")
c("place accent chair 37',-23'6\" facing north")
c(f"lighting {os.environ.get('LIGHT', 'day')}")
c("lighting detail high")
c("sun 1pm on Jun 21")

out = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                   "ridgeline-house.txt" if VARIANT == "full" else f"ridgeline-house-{VARIANT}.txt")
open(out, "w").write("\n".join(L) + "\n")
print(out, len(L))
