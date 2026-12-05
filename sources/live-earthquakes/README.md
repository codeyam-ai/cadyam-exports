# Earthquakes right now

A live Cool Map: USGS's past-day earthquake feed on a turning globe. The page refetches the feed every 60 s in the reader's browser.

Made in CadYam Data Stories (live data prototype on rapid-cad-22):

    data load https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson as quakes fresh
    data live quakes every 60s
    module add live-quakes view        (live-quakes.js)
    view add custom module live-quakes from quakes as live-quakes
    theme mode dark
    export_viz live-quakes

host.html is the page around it (live-earthquakes.html in the gallery).
