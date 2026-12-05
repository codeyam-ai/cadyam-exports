# Utrecht walk (utrecht-walk.html)

A 700 × 700 m block of Utrecht's old centre around the Dom tower, drawn in raw WebGL2 by a custom vizkit module.

- `fetch.py` downloads the 3D BAG buildings (each page carries its own `metadata.transform`, so each feature stores it), the PDOK aerial photos, the AHN4 DTM/DSM and the BGT water and tree points into `dl/`.
- `prep.py` writes `data/buildings.csv`, `ground.csv` and `trees.csv`, plus `photo.csv` and `outer.csv` (the aerial photos as base64 JPEG chunks, left out here because they can be regenerated).
- `fetch2.py` downloads BGT street lamps and bollards (`paal`), benches (`straatmeubilair`), house-number points and bridge decks into `dl/`; `prep2.py` turns them into `data/props.csv` (doors, gables, cornices, pipes, lamps, bollards, benches, simulated boats) and `data/bridges.csv`, and marks bridge cells as `2` in `ground.csv`. Rerun it from `ground.pre2.csv` (prep.py's output).
- `preptex.py` packs ten CC0 ambientCG materials (colour and normal maps, 512 px) into `data/tex.csv` (left out here: download the 1K-JPG zips named in the script and rerun).
- `prep3.py` reads an OpenStreetMap extract (`dl/osm.json`, Overpass) and writes `data/bikes.csv` (bikes in the mapped bike parking, plus some leaning by doors) and `data/terrace.csv` (tables and parasols outside cafés with outdoor seating); `rd.py` converts RD New ↔ WGS84. The module still has walkers and cyclists switched off (`people = 0`).
- `prep4.py` adds species, planting year and purple-leaf cultivars to `data/trees.csv` from Gemeente Utrecht's Bomenkaart WFS (`bomenkaart_2026:Park_en_Straatbomen`, CC BY-SA 4.0). Fetch it as GML with `srsName=EPSG:28992`: the service's GeoJSON output is about 100 m off. 434 of 540 trees match within 4 m; the rest take the nearest registered tree's species.
- `utrecht.js` is the module: photo roofs, procedural walls by age, quay walls, trees, water, sun shadows, walk/fly cameras, the year filter, street detail and bridges you can walk over, and day/dusk/night (the `sun` param: lit windows and lamp pools after about 20:00).
- `utrecht-story.cadyam` is the Data Story that loads and cites those tables. Reinject the module with `scripts/inject-module.py`, then export the `city` view.
- `host.html` is the page before the gallery's renames.

check_viz times out on this view (software WebGL is too slow for it), so the manifest's params list is empty. There's a plan to fix that in CadYam.
