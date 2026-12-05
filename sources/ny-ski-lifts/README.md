# Opening day: which New York ski lifts have passed inspection (2026–27)

A Cool Map. Every ski lift mapped in New York, grouped into 43 ski areas on the state's relief; each area is a stack of blocks, one per lift, lit green once the state Department of Labor posts that lift's inspection permit. Pick an area to fly down to its mountain (terrain with 20 m contours) and see every lift as a cable up the real slope.

The page reads the permit list live from Open NY's Ski Tows Registration (https://data.ny.gov/resource/9vmq-ij2t.json, CORS open) and matches each permit to an area (alias table, then name stems) and a lift (shared name words, then edit distance). If the live read fails it uses the snapshot of 5 December 2026 baked into the page.

Data: OpenStreetMap (ODbL) aerialway ways and landuse=winter_sports areas in New York via Overpass (`out tags geom`, saved as dl/osm.json); unnamed lift clusters are named by hand in prep.py (SEEDS). Terrain: AWS Terrain Tiles (Terrarium; z13 per area on a 56×56 grid, z9 for the 3 km statewide relief). State outline: Census cb_2023_us_state_20m.

- prep.py → data/areas.csv, lifts.csv, state.csv, relief.csv (run with `python3 -E`; downloads tiles into dl/).
- ski-lifts.js: the CadYam module (reads every table with ctx.table('dataset:…') written literally, so the export ships it). ski-story.cadyam: the story (view "lifts").
- host.html: the page as built (the gallery copy points at assets/cadyam-viz-1.0.js and ny-ski-lifts.viz.html).
