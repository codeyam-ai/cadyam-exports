# Do you have to move your car? (Cambridge snow emergencies)

A Cool Map and a lookup tool. Type a Cambridge address: is that side of the street a snow-emergency tow route, and where are the nearest free resident garage and salt barrel? Shown on the city in 3D at night.

All data: City of Cambridge GIS (https://github.com/cambridgegis/cambridgegis_data, ODC PDDL): Address Points, Street Centerlines, Snow Emergency Tow Routes (DPW, last modified 2 Feb 2023), Snow Emergency Parking, Salt Barrels, Buildings, CDD Neighborhoods. Garage list checked against https://www.cambridgema.gov/snow on 5 Dec 2026.

- prep.py: matches each address to its block of street centreline, the block to the tow route over it, and the house number to the side (odd/even) the route covers; finds the nearest garage and salt barrel. Writes data/addresses.csv and the map layers.
- prep2.py: rewrites buildings, streets and tow routes as plain tables of local-metre points (the export keeps a map layer's text only and rounds its coordinates to ~10 m; tables keep full precision).
- snow-map.js: the CadYam module. snow-story.cadyam: the story it lives in (view "snow").
- host.html: the page.

The downloads (dl/) are not kept here: fetch the GeoJSON files named above from the repository's raw URLs into dl/ (centerlines.geojson for Trans/Street_Centerlines) and run prep.py then prep2.py.
