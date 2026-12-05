# What can you see tonight? (sky tour)

A Cool Map. Pick a place, a night, your gear (eyes, 10x50 binoculars, an 8-inch telescope, or a smart telescope) and how dark your sky is. It gives a tour of the best things above you. Each stop has:
- directions from a bright star, in hand widths;
- a simulated eyepiece view;
- what you'll actually see, and one fact.

- sky-tour.js: the CadYam module.
  - Planets, the Sun and the Moon come from JPL's approximate Keplerian elements. Checked against JPL Horizons on 14 Dec 2026: planets within 1–4 arcminutes, the Moon within 0.4°.
  - It holds the what-you-can-see model and the tour picker.
- see.js: the visibility model on its own, for testing (node table.cjs in the scratch folder printed it against known observing experience).
- prep.py: builds dso.csv (148 objects: Messier plus showpieces, with facts) from OpenNGC (CC BY-SA 4.0), and lines.csv from d3-celestial's constellation lines (BSD-3, licence alongside).
- The stars are HYG v4.1 (see sources/geminids-sky/stars.csv).
- sky-story.cadyam: the CadYam story (datasets stars, dso, lines; view sky-tour), exported with export_viz.
- host.html: the page (sky-tonight.html in the gallery).

The visibility ratings are an estimate. The eyepiece views are simulations, drawn on the page.
