# Your Geminids sky

A Cool Map: the real sky from wherever the reader is, on the Geminids' peak night (13–14 December 2026).
- It opens on a city in the reader's own time zone; no permission is asked. "Use my location" uses the browser's position, which stays in the browser.
- Four sky darknesses (big city, suburb, countryside, dark site) give four meteor rates.
- The night plays smoothly. The sky turns as one rotation per frame, and star brightness is refreshed every 3 minutes of sky time.
- "Stack an hour" shows an hour's meteors at once, like a composite photo.

The data is stars.csv: the HYG Database v4.1 (Astronexus, CC BY-SA 4.0) cut to magnitude 6.5 by prep.py, with 8,920 stars.

Made in CadYam Data Stories:

    data load stars.csv as stars
    cite stars "Stars to magnitude 6.5 (HYG v4.1, CC BY-SA 4.0)" from "Astronexus HYG Database" https://github.com/astronexus/HYG-Database
    module add geminids-sky view        (geminids-sky.js)
    view add custom module geminids-sky from stars as geminids-sky
    theme mode dark
    export_viz geminids-sky

host.html is the page around it (geminids-sky.html in the gallery).

How the rates are worked out:
- Meteors an hour = ZHR 120 × sin(radiant altitude) × 2.6^(limiting magnitude − 6.5), using IMO's activity profile around the 05:44 UTC peak.
- The limiting magnitudes are 4.0 (big city), 5.3 (suburb), 6.0 (countryside) and 6.5 (dark site).
