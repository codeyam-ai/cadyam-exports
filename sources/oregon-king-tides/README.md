# King tides on the Oregon coast: a tide clock (22–26 December 2026)

A Cool Map on one screen. Move through the five days of December king tides and watch the predicted tide rise and fall in a glass gauge at each of twelve NOAA tide stations from Hammond to Brookings, on the coast and seafloor in 3D. Daylight high tides are marked as photo windows (an hour either side of the peak, cut by sunrise and sunset).

Data: NOAA CO-OPS tide predictions (MLLW, feet, local time; 10-minute curves and high/low times; public domain), https://api.tidesandcurrents.noaa.gov/api/prod/datagetter. Brookings (a subordinate station) has only highs and lows; its curve is drawn between them with NOAA's cosine method. Terrain: AWS Terrain Tiles (Terrarium, z9), resampled to 1.5 km. King Tides dates: Oregon DLCD release, 19 Nov 2026 (https://content.govdelivery.com/accounts/ORDLCD/bulletins/4337109).

- prep.py: reads dl/ (fetch each station's predictions with product=predictions, interval=10 and interval=hilo for 20261221–20261227, datum=MLLW, time_zone=lst_ldt, units=english, as dl/<id>-10.json and dl/<id>-hilo.json; plus mdapi stations.json?type=tidepredictions and ?type=waterlevels as dl/stations.json and dl/wl.json). Computes sunrise/sunset, photo windows and the terrain grid (downloads tiles into dl/). Writes data/stations.csv and data/terrain.csv.
- tide-clock.js: the CadYam module (reads both tables with ctx.table, not ctx.data — see below). tide-story.cadyam: the story (view "tides").
- host.html: the page as built (the gallery copy points at assets/cadyam-viz-1.0.js and oregon-king-tides.viz.html).

Why ctx.table: in CadYam builds up to 0.9.0+f7544b05, a story's column pool merges text columns whose values are all distinct, so ctx.data.value('name', i) returned the events text.
