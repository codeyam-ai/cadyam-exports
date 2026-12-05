# Somewhere to sit (Montgomery County bus stops)

A Cool Map. Every bus stop in Montgomery County, Maryland, coloured by what the county's records list there (a shelter, a bench, or nothing) and raised by how many Ride On buses stop there on a weekday. Readers can find their own stop.

- prep.py: joins the county's Bus Stops dataset (dataMontgomery m7bi-gqx6, created 10 Nov 2026) to weekday Ride On trips per stop from the Ride On GTFS feed (version 13, 6 Sep 2026 – 9 Jan 2027), by stop number. Writes data/stops.csv.
- basemap.py: the county outline (US Census cartographic boundary 2023, 1:500k) and each Ride On route's main pattern from the GTFS shapes. Writes data/county.geojson and data/routes.geojson.
- bus-stops.js: the CadYam module (states all, busy, bare, corridor, find).
- bus-story.cadyam: the CadYam story (datasets stops, routes, county; view bus-stops), exported with export_viz.
- mkpage.py / host.html: the page, built on the street-trees page's frame (controls, sticky map, phone layout).

The downloads (dl/) are not kept here. Fetch the dataset CSV from https://data.montgomerycountymd.gov/resource/m7bi-gqx6.csv?$limit=10000, the GTFS zip from the Ride On site, and the Census county file, then run prep.py and basemap.py.
