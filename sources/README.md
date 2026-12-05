# Sources

The editable originals behind the gallery's examples, so any page can be
reopened in CadYam, improved and re-exported.

- **`.cadyam`** files open directly in CadYam (File › Open).
- **`gen_*.py`** scripts write a `.cadyam` file of CadYam command lines:
  `python3 gen_bookcase.py out.cadyam`. Most take an optional second
  argument (a species or material). Open the result in the app the script
  names, or run its lines through the command line.
- **`.txt`** files are command lines to run in order in a fresh drawing of
  the app they name.

| Page | Source |
|---|---|
| brass-zephyr-airship.html | `brass-zephyr-airship/` (drawing + generator) |
| aurora-bridal-set.html, aurora-pendant.html | `aurora/` (`gen_rings3.py` and `gen_necklace3.py` are the sources; the saved `The Aurora Bridal Set.cadyam` is an older drawing whose materials no longer match — it renders grey stones) |
| gull-rock-lighthouse.html | `gull-rock-lighthouse/` |
| loon-lake-cabin.html | `loon-lake-cabin/` (drawing; paintings in `art/`) |
| willow-creek-farm.html | `willow-creek-farm/` |
| walnut-bookcase.html | `walnut-bookcase/` |
| shaker-rocking-chair.html | `shaker-rocking-chair/gen_chair.py` (Woodworking) |
| ridgeline-house.html | `ridgeline-house/gen_house.py` (Architecture; `python3 gen_house.py` writes `ridgeline-house.txt`, then `cadyam render ridgeline-house.txt --export html`; paintings in `art/`) |
| brookline-tall-case-clock.html | `brookline-tall-case-clock/gen_clock.py` (Woodworking; `python3 gen_clock.py clock.txt`, then `cadyam render clock.txt --export html`) |
| staunton-chess-set.html | `staunton-chess-set/gen_chess.py` |
| shorai-an-tea-garden.html | `shorai-an-tea-garden/gen_tea.py` (Landscape) |
| meridian-pocket-watch.html | `meridian-pocket-watch/gen_watch.py` |
| tweed-sport-coat.html | `menswear/*.txt` (Fashion command lines; camel-overcoat.txt and denim-trucker.txt are parked until garments drape and render like Marvelous Designer) |
| architectural-loft-renovation.html (Grand Courtyard Residence) | `grand-courtyard-residence/` (drawing, generator, paintings in `art/`) |
| pecking-bird-automaton.html | `laser-automaton/` (assembled drawing; `gen_auto.py` writes the flat kit, `assemble.txt` stands it up and wires the crank) |
| nadia-field-notes-before-after.html | `nadia-field-notes-before-after/` (Video project; `make_stickers.py` draws the 15 word-pinned stickers in `stickers/`; the raw iPhone take is not included, relink it with media add) |
| floral-dress.html, couture-evening-gown.html, chalk-stripe-suit.html | `floral-dress/`, `couture-evening-gown/`, `chalk-stripe-suit/` (Fashion drawings, recovered 29 November 2026; open the `.cadyam` — the `.txt` beside each lists its command lines, but some relied on a hand selection and won't replay until fashion scripts name their pieces) |
| heirloom-craftsman-sideboard.html, live-edge-coffee-table.html | `heirloom-craftsman-sideboard/`, `live-edge-coffee-table/` (Woodworking drawings, recovered) |
| hillside-vineyard-estate.html, luxuryhousepond.html, town-center.html | `hillside-vineyard-estate/`, `luxuryhousepond/`, `town-center/` (Landscape drawings, recovered) |
| american-economy-story.html | `american-economy-story/` (Data Stories drawing, recovered) |

Pages not listed here (the other data stories and decks, Nube and Bichito)
were made before sources were kept. Their pages hold what they show, but not
an editable drawing.

## Art

The Ridgeline House paintings in `ridgeline-house/art/` are public-domain works
from the Art Institute of Chicago (CC0): Vasily Kandinsky, *Improvisation No. 30
(Cannons)* and *Landscape with Two Poplars*; Paul Gauguin, *Mahana no atua (Day of
the God)*; Vincent van Gogh, *Grapes, Lemons, Pears, and Apples*; Paul Cézanne,
*The Basket of Apples*; Claude Monet, *Stacks of Wheat (End of Summer)*;
Henri de Toulouse-Lautrec, *At the Moulin Rouge*.


The Loon Lake Cabin paintings in `loon-lake-cabin/art/` are public-domain
works from the Art Institute of Chicago (CC0): Winslow Homer, *North Woods
Club, Adirondacks* and *The Herring Net*; Vincent van Gogh, *The Bedroom*;
Pierre-Auguste Renoir, *Near the Lake*; Camille Corot, *Souvenir of the
Environs of Lake Nemi*; Henri-Joseph Harpignies, *Birches and Oaks*;
Utagawa Hiroshige, *Mishima: Morning Mist*.

The Grand Courtyard Residence paintings in `grand-courtyard-residence/art/`
are public-domain works from the Art Institute of Chicago (CC0): Claude
Monet, *Water Lilies*; Georges Seurat, *A Sunday on La Grande Jatte — 1884*;
Katsushika Hokusai, *Under the Wave off Kanagawa*; Utagawa Hiroshige,
*Hamamatsu* and *Arai* (Fifty-three Stations of the Tokaido); Mary Cassatt,
*The Child's Bath*; Gustave Caillebotte, *Paris Street; Rainy Day*; Vincent
van Gogh, *Self-Portrait*.
| encinitas-street-trees.html | `encinitas-street-trees/` (Data Stories: `prep.py <folder>` turns the city's raw downloads into `data/`; `encinitas-trees.js` is the view's module; `page.html` the article. The `.cadyam` loads its data from the folder it was made in, so reload `data/` with `data load` if you open it elsewhere. `encinitas-trees.js` is newer than the module saved in the drawing: it adds turn/pan/zoom controls and keys. Paste it into the view's module before re-exporting) |
