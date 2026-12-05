# CadYam Exports

Static site hosting interactive 2D + 3D HTML drawings exported from CadYam.

## Exports

- **[Encinitas street trees: a palm city with room to grow](encinitas-street-trees.html)** — Data Stories (Exported 5 December 2026)
- **[Ridgeline House — a modern two-storey home with a switchback stair, lap pool and hot tub](ridgeline-house.html)** — Architecture & Floor Plans (Exported 29 November 2026)
- **[The Brookline Tall-Case Clock — a Federal grandfather clock with a moon-phase dial](brookline-tall-case-clock.html)** — Woodworking & Furniture (Exported 29 November 2026)
- **[Bichito lila en la colina](bichito-lila-en-la-colina.html)**: 3D Modeling (Exported 24 November 2026)

- **[Nube: a smiling cloud pavilion in welded steel mesh](nube-cloud-pavilion.html)**: 3D Modeling (Exported 23 November 2026)
- **[The Pecking Bird — a laser-cut automaton you can crank](pecking-bird-automaton.html)** — Laser & CNC Cutting (Exported 29 November 2026)
- **[The Meridian Pocket Watch](meridian-pocket-watch.html)** — Forms (Exported 29 November 2026)
- **[The Staunton Chess Set — Printable](staunton-chess-set.html)** — Forms (Exported 29 November 2026)
- **[Shōrai-an Tea Garden](shorai-an-tea-garden.html)** — Landscape & Garden (Exported 20 November 2026)
- **[The Aurora Pendant — Sapphire & Diamond Halo on a Platinum Chain](aurora-pendant.html)** — Forms (Exported 20 November 2026)
- **[Nadia's Field Notes — Raw Take vs CadYam Edit](nadia-field-notes-before-after.html)** — Video (Exported 19 November 2026)
- **[The Aurora Bridal Set — Halo Engagement Ring & Pavé Band](aurora-bridal-set.html)** — Forms (Exported 20 November 2026)
- **[Willow Creek Farm](willow-creek-farm.html)** — Landscape & Garden (Exported 19 November 2026)
- **[Gull Rock Light — Lighthouse Islet Diorama](gull-rock-lighthouse.html)** — Forms (Exported 29 November 2026)
- **[The Brass Zephyr — Steampunk Airship](brass-zephyr-airship.html)** — Forms (Exported 29 November 2026)
- **[Live-Edge Walnut Coffee Table](live-edge-coffee-table.html)** — Woodworking & Furniture (Exported 29 November 2026)
- **[The Mount Lebanon Rocker — Shaker Ladder-Back Rocking Chair](shaker-rocking-chair.html)** — Woodworking & Furniture (Exported 29 November 2026)
- **[Loon Lake Cabin — walk in from the lake at dusk, up to the loft](loon-lake-cabin.html)** — Landscape & Garden (Exported 29 November 2026)
- **[Navy Chalk-Stripe Suit](chalk-stripe-suit.html)** — Fashion (Exported 29 November 2026)
- **[The 2.5× Rule](film-article.html)** — Data Stories (Exported 6 November 2026)
- **[Hillside Vineyard & Winery Estate](hillside-vineyard-estate.html)** — Landscape & Garden (Exported 29 November 2026)
- **[The Restless Year](quake-explorer.html)** — Data Stories (Exported 6 November 2026)
- **[Couture Botanical Evening Gown](couture-evening-gown.html)** — Fashion (Exported 29 November 2026)
- **[Twenty-Five Years of New Vaccines](vaccines-deck.html)** — Data Stories (Exported 6 November 2026)
- **[Chicago After Dark · Who Takes a Taxi](chicago-dashboard.html)** — Data Stories (Exported 6 November 2026)
- **[Heirloom Walnut & White Oak Craftsman Sideboard](heirloom-craftsman-sideboard.html)** — Woodworking & Furniture (Exported 29 November 2026)
- **[The Height Limit of Trees](trees-exhibit.html)** — Data Stories (Exported 6 November 2026)
- **[Luxury House Pond](luxuryhousepond.html)** — Landscape & Garden (Exported 5 November 2026)
- **[Grand Courtyard Residence — an opened-up plan hung with Monet, Seurat, Hokusai and Cassatt](architectural-loft-renovation.html)** — Interior Design (Exported 29 November 2026)
- **[Floral Dress](floral-dress.html)** — Fashion (Exported 29 November 2026)
- **[Tweed Sport Coat — elbow patches, navy gabardine trousers](tweed-sport-coat.html)** — Fashion (Exported 22 November 2026)
- **[Walnut Arts & Crafts Bookcase — through-tenons and an arched kick rail](walnut-bookcase.html)** — Woodworking & Furniture (Exported 29 November 2026)
- **[Twelve Junes of Bike Share](bikes-deck.html)** — Data Stories (Exported 6 November 2026)
- **[Town Center](town-center.html)** — Landscape & Garden (Exported 5 November 2026)
- **[The American Macro-Economy in 3D & Motion](american-economy-story.html)** — Data Stories (Exported 5 November 2026)

## Rebuilding pages after CadYam improves

`python3 scripts/rebuild-gallery.py` rebuilds every page listed in
`sources/manifest.json` from its source with the current CadYam, gives each its
title and the live page's extras, and writes a review page (live vs rebuilt at
card size, and frames of the rebuilt page turning). Look at the review, then
rerun with `--publish` and the stems you accept. Held pages (waiting on a CadYam
fix) are skipped unless named or `--include-held`.

## Adding a New Export

1. Copy the exported `.html` file into the repository root.
2. Run `python3 scripts/update-exports.py` to automatically render its 2D + 3D thumbnail into `thumbnails/` and update `index.html`.
3. Commit and push to `main`.
