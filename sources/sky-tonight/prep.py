# Builds dso.csv (deep-sky objects for the sky tour) and lines.csv
# (constellation stick figures as segments) from OpenNGC (CC BY-SA 4.0) and
# d3-celestial (BSD-3). Run: python3 -I prep.py dl/ data/
import csv, json, math, os, sys

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
rows = []
for f in ['NGC.csv', 'addendum.csv']:
    rows += list(csv.DictReader(open(os.path.join(src, f)), delimiter=';'))
by_name = {r['Name']: r for r in rows}
by_m = {}
for r in rows:
    if r['M'] and r['Type'] not in ('Dup',):
        by_m.setdefault(int(r['M']), r)

# id: (catalogue name, display name, fame 1-5, distance in light-years or None, fact)
# Distances are rounded published values; None where estimates disagree widely.
CURATED = {
    'M1': ('NGC1952', 'Crab Nebula', 4, 6500, 'The wreck of a star whose explosion Chinese astronomers recorded in 1054. A pulsar at its heart spins 30 times a second.'),
    'M2': ('NGC7089', None, 2, 37500, 'A ball of about 150,000 stars, one of the larger globular clusters.'),
    'M3': ('NGC5272', None, 3, 33900, 'One of the biggest and brightest globular clusters, with around half a million stars.'),
    'M4': ('NGC6121', None, 3, 7200, 'One of the nearest globular clusters, beside the red supergiant Antares.'),
    'M5': ('NGC5904', None, 3, 24500, 'Among the oldest globular clusters in the Milky Way, over 10 billion years old.'),
    'M6': ('NGC6405', 'Butterfly Cluster', 3, 1600, 'An open cluster whose brightest stars trace a butterfly\'s wings.'),
    'M7': ('NGC6475', 'Ptolemy Cluster', 4, 980, 'Known since antiquity: Ptolemy described it around AD 130.'),
    'M8': ('NGC6523', 'Lagoon Nebula', 5, 4100, 'A stellar nursery split by a dark lane of dust, big enough to see without a telescope from a dark site.'),
    'M10': ('NGC6254', None, 2, 14300, 'A globular cluster near the middle of the sky\'s Ophiuchus.'),
    'M11': ('NGC6705', 'Wild Duck Cluster', 4, 6200, 'One of the richest open clusters, nearly 3,000 stars; its bright stars fan out like a flight of ducks.'),
    'M12': ('NGC6218', None, 2, 16000, 'A loosely packed globular cluster.'),
    'M13': ('NGC6205', 'Great Hercules Cluster', 5, 22200, 'Several hundred thousand stars in a ball. In 1974 the Arecibo radio telescope beamed a message toward it.'),
    'M15': ('NGC7078', None, 3, 35700, 'One of the densest globular clusters; its core may have collapsed.'),
    'M16': ('NGC6611', 'Eagle Nebula', 4, 7000, 'Home of the "Pillars of Creation" that Hubble photographed in 1995.'),
    'M17': ('NGC6618', 'Omega (Swan) Nebula', 4, 5500, 'One of the brightest star-forming clouds in the sky, shaped like a swan.'),
    'M20': ('NGC6514', 'Trifid Nebula', 4, None, 'A glowing cloud split into three by dark lanes of dust, with a blue reflection nebula beside it.'),
    'M22': ('NGC6656', None, 4, 10600, 'One of the nearest and brightest globular clusters.'),
    'M24': ('IC4715', 'Sagittarius Star Cloud', 3, 10000, 'A window through the dust into a crowded arm of the Milky Way.'),
    'M27': ('NGC6853', 'Dumbbell Nebula', 5, 1360, 'The first planetary nebula ever found (1764): the shed outer layers of a dying Sun-like star.'),
    'M31': ('NGC0224', 'Andromeda Galaxy', 5, 2500000, 'Our nearest big neighbour galaxy, about a trillion stars. Its light left it 2.5 million years ago.'),
    'M32': ('NGC0221', None, 2, 2500000, 'A small companion galaxy of Andromeda.'),
    'M33': ('NGC0598', 'Triangulum Galaxy', 4, 2700000, 'The third-largest galaxy in our Local Group, and a test of a truly dark sky.'),
    'M34': ('NGC1039', None, 2, 1500, 'An open cluster of about 100 stars.'),
    'M35': ('NGC2168', None, 3, 2800, 'A rich open cluster at the feet of Gemini.'),
    'M36': ('NGC1960', 'Pinwheel Cluster', 3, 4100, 'One of three bright open clusters in Auriga.'),
    'M37': ('NGC2099', None, 3, 4500, 'The richest of Auriga\'s three open clusters, around 500 stars.'),
    'M38': ('NGC1912', 'Starfish Cluster', 3, 3500, 'One of three bright open clusters in Auriga.'),
    'M39': ('NGC7092', None, 2, 1000, 'A large, loose open cluster in Cygnus.'),
    'M41': ('NGC2287', None, 3, 2300, 'An open cluster 4° south of Sirius, the brightest star in the sky.'),
    'M42': ('NGC1976', 'Orion Nebula', 5, 1344, 'The nearest big star-forming region: a cloud lit by the four young stars of the Trapezium.'),
    'M43': ('NGC1982', 'De Mairan\'s Nebula', 2, 1344, 'A detached part of the Orion Nebula.'),
    'M44': ('NGC2632', 'Beehive Cluster', 5, 577, 'Galileo counted 40 stars here with his first telescope, where the eye sees only a smudge.'),
    'M45': ('Mel022', 'Pleiades', 5, 444, 'The Seven Sisters: young blue stars about 100 million years old, still passing through dust.'),
    'M46': ('NGC2437', None, 3, 5400, 'A rich open cluster with a planetary nebula seen in front of it.'),
    'M47': ('NGC2422', None, 3, 1600, 'A bright, scattered open cluster next to M46.'),
    'M48': ('NGC2548', None, 2, 1500, 'A large open cluster in Hydra.'),
    'M50': ('NGC2323', 'Heart-shaped Cluster', 2, 3200, 'An open cluster between Sirius and Procyon.'),
    'M51': ('NGC5194', 'Whirlpool Galaxy', 5, 23000000, 'The first galaxy seen to be a spiral, sketched by Lord Rosse in 1845; a smaller galaxy is tugging on it.'),
    'M52': ('NGC7654', None, 2, 5000, 'An open cluster in Cassiopeia.'),
    'M53': ('NGC5024', None, 2, 58000, 'A distant globular cluster.'),
    'M57': ('NGC6720', 'Ring Nebula', 5, 2600, 'A smoke ring from a dying star, about a light-year across.'),
    'M63': ('NGC5055', 'Sunflower Galaxy', 3, 29000000, 'A spiral galaxy with short, patchy arms like the seeds of a sunflower.'),
    'M64': ('NGC4826', 'Black Eye Galaxy', 3, 17000000, 'A dark band of dust in front of its core gives it a black eye.'),
    'M65': ('NGC3623', None, 3, 35000000, 'One of the Leo Triplet, three galaxies close together.'),
    'M66': ('NGC3627', None, 3, 35000000, 'The brightest of the Leo Triplet.'),
    'M67': ('NGC2682', None, 2, 2700, 'One of the oldest open clusters known, about 4 billion years old.'),
    'M74': ('NGC0628', 'Phantom Galaxy', 2, 32000000, 'A face-on spiral, faint and hard to see.'),
    'M76': ('NGC0650', 'Little Dumbbell', 2, None, 'A small planetary nebula, one of the faintest Messier objects.'),
    'M77': ('NGC1068', None, 2, 47000000, 'A galaxy with an unusually bright, active core.'),
    'M78': ('NGC2068', None, 3, 1350, 'A reflection nebula: dust lit by young stars in Orion.'),
    'M81': ('NGC3031', 'Bode\'s Galaxy', 5, 11800000, 'A grand spiral galaxy that shares the field with M82.'),
    'M82': ('NGC3034', 'Cigar Galaxy', 4, 12000000, 'A starburst galaxy, making stars ten times faster than the Milky Way after a brush with M81.'),
    'M83': ('NGC5236', 'Southern Pinwheel', 4, 15000000, 'One of the closest and brightest barred spirals.'),
    'M87': ('NGC4486', 'Virgo A', 4, 53000000, 'Its central black hole was the first ever photographed, in 2019.'),
    'M92': ('NGC6341', None, 3, 26700, 'A bright globular cluster often missed beside M13.'),
    'M94': ('NGC4736', None, 2, 16000000, 'A galaxy with a bright ring of new stars round its core.'),
    'M97': ('NGC3587', 'Owl Nebula', 3, 2030, 'A round planetary nebula with two dark patches like an owl\'s eyes.'),
    'M101': ('NGC5457', 'Pinwheel Galaxy', 4, 21000000, 'A huge face-on spiral, nearly twice the Milky Way\'s width.'),
    'M104': ('NGC4594', 'Sombrero Galaxy', 5, 31000000, 'An edge-on galaxy with a bright bulge and a dark lane of dust, like a hat.'),
    'M106': ('NGC4258', None, 3, 24000000, 'A spiral galaxy with a feeding black hole at its centre.'),
    'M110': ('NGC0205', None, 2, 2700000, 'A companion galaxy of Andromeda.'),
    # Not in Messier's list.
    'Double Cluster': ('NGC0869', 'Double Cluster', 5, 7500, 'Two rich clusters side by side, each with hundreds of stars, in Perseus.'),
    'NGC 7293': ('NGC7293', 'Helix Nebula', 4, 650, 'One of the nearest planetary nebulae, about half the Moon\'s width.'),
    'NGC 6992': ('NGC6992', 'Veil Nebula (east)', 4, 2400, 'Wisps left by a star that exploded 10,000 to 20,000 years ago.'),
    'NGC 6960': ('NGC6960', 'Veil Nebula (west)', 3, 2400, 'The western arc of the Veil, running past the star 52 Cygni.'),
    'NGC 7000': ('NGC7000', 'North America Nebula', 4, 2600, 'A glowing cloud shaped like the North American continent, wider than four full Moons.'),
    'NGC 2237': ('NGC2237', 'Rosette Nebula', 4, 5200, 'A rose of glowing gas round a cluster of young stars whose light has blown out its centre.'),
    'NGC 2024': ('NGC2024', 'Flame Nebula', 3, 1350, 'A glowing cloud beside Alnitak, the easternmost star of Orion\'s belt.'),
    'Horsehead': ('B033', 'Horsehead Nebula', 4, 1375, 'A dark cloud of dust shaped like a horse\'s head, against glowing gas.'),
    'NGC 5139': ('NGC5139', 'Omega Centauri', 5, 17000, 'The biggest globular cluster of the Milky Way, about 10 million stars; possibly the core of a swallowed galaxy.'),
    'NGC 104': ('NGC0104', '47 Tucanae', 5, 14700, 'The second-brightest globular cluster, beside the Small Magellanic Cloud.'),
    'NGC 3372': ('NGC3372', 'Carina Nebula', 5, 7500, 'A vast star-forming cloud round Eta Carinae, a giant star that brightened hugely in the 1840s.'),
    'NGC 253': ('NGC0253', 'Sculptor Galaxy', 4, 11400000, 'A bright, dusty spiral seen nearly edge-on.'),
    'NGC 6543': ('NGC6543', 'Cat\'s Eye Nebula', 3, 3300, 'A planetary nebula with intricate shells; small, but bright and blue-green.'),
    'NGC 7662': ('NGC7662', 'Blue Snowball', 3, None, 'A small, bright planetary nebula that looks blue.'),
    'NGC 2392': ('NGC2392', 'Eskimo Nebula', 3, None, 'A planetary nebula whose shells look like a face in a fur hood.'),
    'NGC 2264': ('NGC2264', 'Christmas Tree Cluster', 3, 2500, 'A cluster shaped like a tree, with the Cone Nebula at its tip.'),
    'NGC 1499': ('NGC1499', 'California Nebula', 3, 1000, 'A long cloud of glowing hydrogen shaped like California; easy in photos, hard to see by eye.'),
    'IC 1805': ('IC1805', 'Heart Nebula', 3, 7500, 'A heart-shaped cloud of glowing gas in Cassiopeia.'),
    'NGC 7635': ('NGC7635', 'Bubble Nebula', 3, 7100, 'A bubble blown by the wind of a single massive star.'),
    'NGC 4565': ('NGC4565', 'Needle Galaxy', 3, 40000000, 'A spiral galaxy seen exactly edge-on, a thin needle of light.'),
    'NGC 6946': ('NGC6946', 'Fireworks Galaxy', 3, 25000000, 'A face-on spiral that has had ten supernovae in a century.'),
    'NGC 7009': ('NGC7009', 'Saturn Nebula', 3, None, 'A planetary nebula with faint extensions that look like Saturn\'s rings.'),
    'NGC 3242': ('NGC3242', 'Ghost of Jupiter', 3, None, 'A bright planetary nebula about the size of Jupiter in a telescope.'),
    'NGC 5128': ('NGC5128', 'Centaurus A', 4, 12000000, 'A giant galaxy cut by a band of dust, the remains of a galaxy it swallowed.'),
    'NGC 4755': ('NGC4755', 'Jewel Box', 4, 6400, 'A small cluster of bright blue stars and one red one, beside the Southern Cross.'),
    'NGC 2070': ('NGC2070', 'Tarantula Nebula', 4, 160000, 'The biggest star-forming region in our Local Group, in the Large Magellanic Cloud.'),
    'NGC 457': ('NGC0457', 'Owl Cluster', 3, 7900, 'An open cluster with two bright stars for eyes.'),
    'NGC 7789': ('NGC7789', 'Caroline\'s Rose', 3, 7600, 'A rich cluster found by Caroline Herschel; its stars swirl like rose petals.'),
    'IC 2602': ('IC2602', 'Southern Pleiades', 4, 480, 'A bright cluster round Theta Carinae, the southern sky\'s Pleiades.'),
    'NGC 891': ('NGC0891', None, 2, 30000000, 'An edge-on spiral with a dark lane of dust down its middle.'),
    'NGC 4631': ('NGC4631', 'Whale Galaxy', 3, 25000000, 'An edge-on galaxy shaped like a whale.'),
    'NGC 2903': ('NGC2903', None, 3, 30000000, 'A bright barred spiral that Messier missed.'),
    'NGC 6888': ('NGC6888', 'Crescent Nebula', 3, 5000, 'A shell blown off by a hot Wolf-Rayet star.'),
    'NGC 2359': ('NGC2359', 'Thor\'s Helmet', 3, 12000, 'A bubble blown by a hot star, with wings like a horned helmet.'),
    'NGC 6231': ('NGC6231', None, 3, 5200, 'A cluster of hot blue stars in Scorpius\'s tail.'),
    'NGC 3532': ('NGC3532', 'Wishing Well Cluster', 3, 1300, 'A big, bright cluster that glitters like coins at the bottom of a well.'),
    'NGC 6752': ('NGC6752', None, 3, 13000, 'A bright southern globular cluster.'),
}
# Sizes and brightness the catalogue lacks (V magnitude, major and minor axis in arcmin).
FILL = {
    'NGC2237': {'mag': 6.0}, 'NGC2024': {'mag': 10.0}, 'B033': {'mag': 11.0}, 'NGC4755': {'mag': 4.2},
    'IC2602': {'mag': 1.9}, 'NGC2359': {'mag': 11.5}, 'NGC6992': {'mag': 7.0}, 'NGC6960': {'mag': 7.0},
    'NGC0869': {'mag': 3.7, 'maj': 60, 'min': 30, 'pa': 80},
    'NGC6656': {'mag': 5.1}, 'NGC2168': {'mag': 5.1}, 'NGC6266': {'mag': 6.5}, 'NGC6637': {'mag': 7.6},
    'NGC6681': {'mag': 7.9}, 'NGC6888': {'mag': 10.0}, 'NGC6838': {'mag': 8.2}, 'NGC6171': {'mag': 7.9},
}
# Clouds with a much brighter core than their average glow (magnitudes per
# square arcsecond brighter than the mean): what lets the eye catch them.
CORE = {'NGC1976': 3.0, 'NGC6523': 2.0, 'NGC6618': 2.0, 'NGC3372': 2.0, 'NGC2070': 2.0, 'NGC6611': 1.5, 'NGC6514': 1.5, 'NGC1499': 0.3}
# Not in OpenNGC: the Magellanic Clouds, the Hyades and Melotte 20.
EXTRA = [
    ('LMC', 'Large Magellanic Cloud', 'galaxy', 80.894, -69.756, 0.9, 645, 550, 170, 5, 160000, 'A small galaxy orbiting ours, 160,000 light-years away; plain to the eye from the southern hemisphere.', 'Dor'),
    ('SMC', 'Small Magellanic Cloud', 'galaxy', 13.187, -72.829, 2.7, 320, 205, 45, 4, 200000, 'The Large Cloud\'s smaller partner, also orbiting the Milky Way.', 'Tuc'),
    ('Hyades', 'Hyades', 'cluster', 66.75, 15.87, 0.5, 330, 330, 0, 4, 153, 'The nearest open cluster: a V of stars making the face of Taurus the bull.', 'Tau'),
    ('Mel 20', 'Alpha Persei Cluster', 'cluster', 51.68, 49.86, 1.2, 185, 185, 0, 3, 570, 'A sprawl of bright blue stars round Mirfak, best in binoculars.', 'Per'),
]
KIND = {'G': 'galaxy', 'GPair': 'galaxy', 'GTrpl': 'galaxy', 'GGroup': 'galaxy', 'GCl': 'globular', 'OCl': 'cluster', '*Ass': 'starcloud',
        'Cl+N': 'nebula', 'HII': 'nebula', 'EmN': 'nebula', 'Neb': 'nebula', 'RfN': 'reflection', 'PN': 'planetary', 'SNR': 'remnant', 'DrkN': 'dark'}
SKIP_M = {40, 73, 102}

def hms(s, scale):
    sign = -1 if s.strip().startswith('-') else 1
    p = [float(x) for x in s.strip().lstrip('+-').split(':')]
    return sign * (p[0] + p[1] / 60 + p[2] / 3600) * scale

def num(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return None

out_rows = []
seen = set()
def add(oid, cat, name, fame, dist, fact):
    r = by_name[cat]
    kind = KIND.get(r['Type'])
    if cat == 'NGC1976': kind = 'nebula'
    if cat == 'Mel022': kind = 'cluster'
    if not kind:
        return
    f = FILL.get(cat, {})
    mag = f.get('mag') or num(r['V-Mag'])
    if mag is None and num(r['B-Mag']) is not None:
        mag = num(r['B-Mag']) - (0.8 if kind == 'galaxy' else 0.4)
    maj = f.get('maj') or num(r['MajAx']) or 1.0
    mn = f.get('min') or num(r['MinAx']) or maj
    pa = f.get('pa') if 'pa' in f else (num(r['PosAng']) or 0)
    common = (r['Common names'] or '').split(',')[0]
    out_rows.append({
        'id': oid, 'name': name or common or oid, 'kind': kind,
        'ra_deg': round(hms(r['RA'], 15), 4), 'dec_deg': round(hms(r['Dec'], 1), 4),
        'mag': round(mag, 2) if mag is not None else '', 'major_arcmin': round(maj, 2), 'minor_arcmin': round(mn, 2), 'pa_deg': round(pa),
        'surface_brightness': num(r['SurfBr']) or '', 'constellation': r['Const'], 'distance_ly': dist or '', 'fame': fame, 'fact': fact or '',
        'catalog': cat, 'core_boost': CORE.get(cat, ''),
    })
    seen.add(cat)

for m in range(1, 111):
    if m in SKIP_M or m not in by_m:
        continue
    key = 'M%d' % m
    if key in CURATED:
        cat, name, fame, dist, fact = CURATED[key]
    else:
        r = by_m[m]
        cat, name, fame, dist, fact = r['Name'], None, 2, None, None
    add(key, cat, name, fame, dist, fact)
for key, (cat, name, fame, dist, fact) in CURATED.items():
    if not key.startswith('M') or key == 'Mel 20':
        if cat not in seen:
            add(key, cat, name, fame, dist, fact)
for e in EXTRA:
    oid, name, kind, ra, dec, mag, maj, mn, pa, fame, dist, fact, con = e
    out_rows.append({'id': oid, 'name': name, 'kind': kind, 'ra_deg': ra, 'dec_deg': dec, 'mag': mag, 'major_arcmin': maj, 'minor_arcmin': mn, 'pa_deg': pa,
                     'surface_brightness': '', 'constellation': con, 'distance_ly': dist, 'fame': fame, 'fact': fact, 'catalog': '', 'core_boost': ''})

cols = ['id', 'name', 'kind', 'ra_deg', 'dec_deg', 'mag', 'major_arcmin', 'minor_arcmin', 'pa_deg', 'surface_brightness', 'constellation', 'distance_ly', 'fame', 'fact', 'catalog', 'core_boost']
with open(os.path.join(out, 'dso.csv'), 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=cols, lineterminator='\n')
    w.writeheader()
    w.writerows(out_rows)

# Constellation figures: d3-celestial gives RA as longitude in -180..180.
lines = json.load(open(os.path.join(src, 'constellations.lines.json')))
with open(os.path.join(out, 'lines.csv'), 'w', newline='') as fh:
    w = csv.writer(fh, lineterminator='\n')
    w.writerow(['constellation', 'ra1', 'dec1', 'ra2', 'dec2'])
    n = 0
    for f in lines['features']:
        for strip in f['geometry']['coordinates']:
            for a, b in zip(strip, strip[1:]):
                w.writerow([f['id'], round(a[0] % 360, 3), round(a[1], 3), round(b[0] % 360, 3), round(b[1], 3)])
                n += 1
print(len(out_rows), 'objects;', n, 'line segments')
