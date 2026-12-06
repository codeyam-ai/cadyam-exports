# Harvard Square walk (harvard-walk.html)

A 700 × 700 m block of Cambridge, Massachusetts around Harvard Square and Harvard Yard, drawn in raw WebGL2 by a custom vizkit module (adapted from the Utrecht walk's).

- `prep.py` reads the City of Cambridge 3D data for tile E-3 (download the 2023 building models OBJ, 2018 terrain mesh OBJ and 2025 orthophoto from cambridgema.gov/GIS/3D into `dl/`) plus the city's GitHub GIS layers, the assessor database (Socrata `waa7-ibdu`) and FY2026 parcels, and writes `data/buildings.csv` (columns as Utrecht's plus `mat`, `name`, `kind`), `ground.csv`, `photo.csv`, `trees.csv` and `props.csv` (street lights, park benches). Local frame: x east, z south, metres, centred on -71.1180, 42.3738 (EPSG:2249 for the city files).
  - Each model reaches ~3 m below grade, so a building's ground is the lowest terrain under its outline; the eave is the area-weighted median of its roof triangles' low edges.
  - Years: Harvard Yard from the buildings' histories (Wikipedia), then Wikidata items inside the outline, then the assessor's year where the parcel holds one building.
  - Wall type from the assessor (brick, wood, stucco, ...); University Hall overridden to stone.
- `ground.py` writes `data/gclass.csv`: a 0.5 m PNG with the ground class (street, concrete/brick/asphalt sidewalk, plaza, tree well, driveway, island, stairs; 0 = inside a parcel, where the photo decides) in R and the distance to the nearest mapped curb in G.
- `outer.py` makes `data/outer.csv` from MassGIS 2023 orthophoto web tiles (4 km frame). `preptex.py` packs eleven ambientCG materials into `data/tex.csv`.
- `photo.csv`, `outer.csv` and `tex.csv` are left out here (large; regenerate them).
- `harvard.js` is the module; `harvard-story.cadyam` the story (stub module: reinject with `scripts/inject-module.py harvard-story.cadyam harvard.js "// Walk Harvard Square and Harvard Yard"`, then export the `city` view). A story keeps its own copy of each table: after changing a CSV, `data drop <name>` and load it again.
- `host.html` is the page.

check_viz times out on this view (software WebGL), so the manifest's params list is empty.
