#!/usr/bin/env python3
"""Generate thumbnails and rebuild index.html for all CadYam HTML exports in the repo root."""

import hashlib
import html
import json
import os
import re
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THUMB_DIR = ROOT / "thumbnails"
ASSETS_DIR = ROOT / "assets"
SITE_BASE_URL = os.environ.get(
    "CADYAM_EXPORTS_BASE_URL", "https://codeyam-ai.github.io/cadyam-exports"
).rstrip("/")
CHROME_PATHS = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "google-chrome",
    "chromium",
]


def find_chrome():
    for path in CHROME_PATHS:
        if os.path.exists(path):
            return path
    return None


def image_dimensions(path: Path) -> tuple[int, int]:
    try:
        header = path.read_bytes()[:24]
        if len(header) >= 24 and header[:8] == b"\x89PNG\r\n\x1a\n":
            w, h = struct.unpack(">II", header[16:24])
            return int(w), int(h)
    except OSError:
        pass
    return 1600, 840


def short_file_hash(path: Path) -> str:
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()[:8]
    except OSError:
        return "1"


def extract_metadata(export_path: Path):
    content = export_path.read_text(encoding="utf-8", errors="replace")
    title_match = re.search(r"<title>(.*?)</title>", content, re.S)
    byline_match = re.search(r'<p class="byline">(.*?)</p>', content, re.S)
    meta_byline_match = re.search(
        r'<meta\s+name="cadyam:byline"\s+content="([^"]*)"', content
    )
    title = html.unescape(title_match.group(1).strip()) if title_match else export_path.stem.replace("-", " ").title()
    if byline_match:
        raw_byline = re.sub(r"<button\b.*?</button>", "", byline_match.group(1), flags=re.S)
        # Anything else a page puts in its byline (a download link, say)
        # is the page's, not the card's: drop the element, words and all,
        # so no markup reaches the index as text.
        raw_byline = re.sub(r"<a\b.*?</a>", "", raw_byline, flags=re.S)
        raw_byline = re.sub(r"<[^>]+>", "", raw_byline)
    elif meta_byline_match:
        raw_byline = meta_byline_match.group(1)
    elif "<cadyam-viz" in content:
        raw_byline = "Data Stories · Exported 6 November 2026"
    else:
        raw_byline = "CadYam Export"
    byline = html.unescape(raw_byline.strip())
    if byline.startswith("CadYam · "):
        byline = byline[len("CadYam · "):]
    return title, byline


def build_social_meta(
    title: str,
    description: str,
    page_url: str,
    image_url: str,
    image_mime: str = "image/jpeg",
    width: int = 1600,
    height: int = 840,
) -> str:
    esc_title = html.escape(title, quote=True)
    esc_desc = html.escape(description, quote=True)
    esc_page = html.escape(page_url, quote=True)
    esc_img = html.escape(image_url, quote=True)
    return "\n".join(
        [
            "<!-- cadyam-social-meta:start -->",
            f'<meta name="description" content="{esc_desc}">',
            '<meta property="og:type" content="website">',
            '<meta property="og:site_name" content="CadYam Exports">',
            f'<meta property="og:title" content="{esc_title}">',
            f'<meta property="og:description" content="{esc_desc}">',
            f'<meta property="og:url" content="{esc_page}">',
            f'<meta property="og:image" content="{esc_img}">',
            f'<meta property="og:image:secure_url" content="{esc_img}">',
            f'<meta property="og:image:type" content="{image_mime}">',
            f'<meta property="og:image:width" content="{width}">',
            f'<meta property="og:image:height" content="{height}">',
            f'<meta property="og:image:alt" content="{esc_title} — preview">',
            '<meta name="twitter:card" content="summary_large_image">',
            f'<meta name="twitter:title" content="{esc_title}">',
            f'<meta name="twitter:description" content="{esc_desc}">',
            f'<meta name="twitter:image" content="{esc_img}">',
            f'<meta name="twitter:image:alt" content="{esc_title} — preview">',
            "<!-- cadyam-social-meta:end -->",
        ]
    )


def externalize_heavy_payload(export_path: Path, content: str) -> str:
    """Move multi-megabyte inline #plan-view SVG and #drawing JSON into assets/<slug>-data.js.

    Keeping each HTML file ~85 KB ensures iMessage (LPMetadataProvider), Slack,
    Discord, and X/Twitter never abort metadata fetching due to their ~1 MB HTML
    response size limits, while a synchronous <script src="assets/<slug>-data.js">
    restores #plan-view and #drawing before the viewer script executes.
    """
    m_plan = re.search(
        r'(<div id="plan-view">)(<svg\b.*?</svg>\s*)(</div>\s*</section>)',
        content,
        re.S,
    )
    m_json = re.search(
        r'<script type="application/json" id="drawing">(.*?)</script>',
        content,
        re.S,
    )
    if not m_plan or not m_json:
        ASSETS_DIR.mkdir(exist_ok=True)
        root_data = ROOT / f"{export_path.stem}-data.js"
        asset_rel = f"assets/{export_path.stem}-data.js"
        asset_path = ROOT / asset_rel
        m_story = re.search(
            r'<script type="application/json" id="story-data">(.*?)</script>',
            content,
            re.S,
        )
        if m_story and len(m_story.group(1)) > 20_000:
            story_json = m_story.group(1).strip()
            asset_path.write_text(
                f"window.__VIZKIT_STORY__ = {story_json};\n", encoding="utf-8"
            )
            data_ver = short_file_hash(asset_path)
            content = (
                content[: m_story.start()]
                + f'<script src="{asset_rel}?v={data_ver}"></script>'
                + content[m_story.end() :]
            )
            return content
        if root_data.exists():
            shutil.move(str(root_data), str(asset_path))
        if asset_path.exists():
            data_ver = short_file_hash(asset_path)
            content = re.sub(
                rf'<script src="(?:assets/)?{re.escape(export_path.stem)}-data\.js(?:\?v=[^"]*)?"></script>',
                f'<script src="{asset_rel}?v={data_ver}"></script>',
                content,
            )
        return content

    svg_markup = m_plan.group(2)
    drawing_json = m_json.group(1).strip()
    if len(svg_markup) + len(drawing_json) < 20_000:
        return content

    ASSETS_DIR.mkdir(exist_ok=True)
    asset_rel = f"assets/{export_path.stem}-data.js"
    asset_path = ROOT / asset_rel
    js_payload = (
        "// Auto-extracted by scripts/update-exports.py so HTML stays lightweight for social/iMessage link previews.\n"
        "(function(){\n"
        "  var planHost = document.getElementById('plan-view');\n"
        "  if (planHost) planHost.innerHTML = " + json.dumps(svg_markup) + ";\n"
        "  var drawingEl = document.getElementById('drawing');\n"
        "  if (drawingEl) drawingEl.textContent = " + json.dumps(drawing_json) + ";\n"
        "})();\n"
    )
    asset_path.write_text(js_payload, encoding="utf-8")

    loader_tag = f'<script src="{asset_rel}"></script>'
    updated = (
        content[: m_plan.start(2)]
        + content[m_plan.end(2) : m_json.start(1)]
        + "{}"
        + content[m_json.end(1) :]
    )
    if loader_tag not in updated:
        updated = updated.replace(
            '<script type="application/json" id="drawing">{}</script>',
            '<script type="application/json" id="drawing">{}</script>\n' + loader_tag,
            1,
        )
    return updated


def point_loading_picture_at_card(export_path: Path, content: str) -> str:
    """Repoint the loading picture's <img> from <stem>.png to the card in thumbnails/."""
    stem = export_path.stem
    for ext in ("jpg", "png"):
        card = THUMB_DIR / f"{stem}.{ext}"
        if card.exists():
            break
    else:
        return content
    src = f"thumbnails/{card.name}?v={short_file_hash(card)}"
    return re.sub(
        rf'(<div class="loading"[^>]*>\s*<img src=")(?:thumbnails/)?{re.escape(stem)}\.(?:png|jpg)(?:\?v=[^"]*)?"',
        rf'\g<1>{src}"',
        content,
    )


def upgrade_export_html(
    export_path: Path,
    title: str,
    byline: str,
    social_thumb_rel: str,
    image_mime: str,
    width: int,
    height: int,
):
    """Ensure the exported HTML opens in 3D mode by default, externalizes multi-MB data, and includes OG/Twitter meta tags."""
    content = export_path.read_text(encoding="utf-8", errors="replace")
    original = content

    # 1. Switch to 3D mode by default after 2D getBBox() + scaleLabels() initialization
    #    so opening the page starts in 3D view while preserving 2D framing when switching modes.
    default_3d_tail = '  inspect(null);\n  scaleLabels();\n  if (data.scene) setMode("3d");\n})();'
    if 'if (data.scene) setMode("3d");' not in content:
        content = content.replace(
            "  inspect(null);\n  scaleLabels();\n})();",
            default_3d_tail,
            1,
        )

    # 2. Externalize multi-megabyte inline #plan-view SVG and #drawing JSON into assets/<slug>-data.js
    #    so the HTML document is ~85 KB and unfurls reliably in iMessage & social media crawlers.
    content = externalize_heavy_payload(export_path, content)

    # 2b. The export shows its preview picture (<stem>.png beside the page)
    #     while the model loads, but ensure_thumbnail moves that picture into
    #     thumbnails/, so point the loading picture at the card instead.
    content = point_loading_picture_at_card(export_path, content)

    # 3. Inject or update Open Graph & Twitter Card meta tags in <head>.
    page_url = f"{SITE_BASE_URL}/{export_path.name}"
    image_url = f"{SITE_BASE_URL}/{social_thumb_rel}"
    # A page can say what it is for link previews; otherwise the generic line.
    own_desc = re.search(r'<meta\s+name="cadyam:description"\s+content="([^"]*)"', content)
    description = (
        html.unescape(own_desc.group(1))
        if own_desc
        else f"Interactive 3D model & 2D plan — {byline}"
    )
    meta_block = build_social_meta(
        title, description, page_url, image_url, image_mime, width, height
    )

    meta_pattern = re.compile(
        r"<!-- cadyam-social-meta:start -->.*?<!-- cadyam-social-meta:end -->",
        re.S,
    )
    if meta_pattern.search(content):
        content = meta_pattern.sub(meta_block, content, count=1)
    else:
        content = re.sub(
            r"(<title>.*?</title>)(?:\s*<meta\s+(?:name=\"(?:description|twitter:[^\"]*)\"|property=\"og:[^\"]*\")[^>]*>)*",
            r"\1\n" + meta_block,
            content,
            count=1,
            flags=re.S,
        )

    if content != original:
        export_path.write_text(content, encoding="utf-8")


def ensure_thumbnail(export_path: Path) -> str:
    THUMB_DIR.mkdir(exist_ok=True)
    thumb_rel = f"thumbnails/{export_path.stem}.png"
    thumb_path = ROOT / thumb_rel
    root_png = ROOT / f"{export_path.stem}.png"
    # A re-export writes a fresh <stem>.png beside the page: it replaces the
    # old thumbnail, so a card never shows an earlier version of the drawing.
    if root_png.exists() and (
        not thumb_path.exists() or root_png.stat().st_mtime > thumb_path.stat().st_mtime
    ):
        shutil.move(str(root_png), str(thumb_path))
    if thumb_path.exists():
        jpg_path = ROOT / f"thumbnails/{export_path.stem}.jpg"
        if not jpg_path.exists() or thumb_path.stat().st_mtime > jpg_path.stat().st_mtime:
            subprocess.run(
                [
                    "sips",
                    "-s",
                    "format",
                    "jpeg",
                    "-s",
                    "formatOptions",
                    "88",
                    str(thumb_path),
                    "--out",
                    str(jpg_path),
                ],
                check=False,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        return thumb_rel

    chrome = find_chrome()
    if not chrome:
        return ""

    raw_html = export_path.read_text(encoding="utf-8", errors="replace")
    is_vizkit = 'content="CadYam vizkit"' in raw_html
    is_cadyam_viz = "<cadyam-viz" in raw_html
    is_scrolly_article = is_cadyam_viz and ".prologue" in raw_html
    is_placard_exhibit = is_cadyam_viz and ".placards" in raw_html
    if is_vizkit:
        clean_html = raw_html
    elif is_scrolly_article:
        clean_html = raw_html.replace(
            "</style>",
            "header { min-height: 0 !important; padding: 24px 20px 28px !important; } "
            "header h1 { font-size: 64px !important; margin-top: 8px !important; } "
            "header .trim { margin: 12px auto !important; } "
            "header .dek { font-size: 18px !important; } "
            "header .billing, .prologue, .scene:not(:first-child) { display: none !important; } "
            ".screen { top: 2vh !important; height: 66vh !important; } "
            ".scenes { padding: 2vh 0 !important; } "
            ".scene { min-height: 66vh !important; } "
            ".scene:first-child > div { opacity: 1 !important; border-color: var(--brass) !important; }\n</style>",
            1,
        )
    elif is_placard_exhibit:
        clean_html = raw_html.replace(
            "</style>",
            "header { padding: 20px 24px 12px !important; } "
            "header h1 { font-size: 52px !important; margin: 8px 0 8px !important; } "
            "header .dek { font-size: 18px !important; } "
            "header .strip, .placard:not(:first-child), footer { display: none !important; } "
            ".scene { height: 74vh !important; } "
            ".ruler { top: 6vh !important; bottom: 8vh !important; } "
            ".placards { margin-top: -74vh !important; padding: 6vh 0 !important; } "
            ".placard { margin-bottom: 0 !important; }\n</style>",
            1,
        )
    elif is_cadyam_viz:
        clean_html = raw_html
    else:
        clean_html = raw_html.replace(
            "</style>",
            "header, .tools, .zoom-controls, #inspector, #model-pins { display: none !important; }\n</style>",
            1,
        )
    clean_html = clean_html.replace(
        "<head>",
        f'<head>\n<base href="file://{ROOT}/">',
        1,
    )
    tmp_dir = tempfile.mkdtemp(prefix="cadyam-thumb-")
    tmp_path = os.path.join(tmp_dir, "export.html")
    with open(tmp_path, "w", encoding="utf-8") as tmp:
        tmp.write(clean_html)

    try:
        subprocess.run(
            [
                chrome,
                "--headless=new",
                f"--user-data-dir={os.path.join(tmp_dir, 'profile')}",
                "--window-size=1600,900" if is_cadyam_viz else ("--window-size=1600,840" if is_vizkit else "--window-size=1920,1200"),
                "--virtual-time-budget=3500",
                f"--screenshot={thumb_path}",
                f"file://{tmp_path}",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if thumb_path.exists():
            jpg_path = ROOT / f"thumbnails/{export_path.stem}.jpg"
            subprocess.run(
                [
                    "sips",
                    "-s",
                    "format",
                    "jpeg",
                    "-s",
                    "formatOptions",
                    "88",
                    str(thumb_path),
                    "--out",
                    str(jpg_path),
                ],
                check=False,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    return thumb_rel


PREFERRED_ORDER = [
    # The launch order: the most striking, detailed pieces first, kinds
    # interleaved so the first screen shows the range.
    "aurora-bridal-set.html",
    "brass-zephyr-airship.html",
    "meridian-pocket-watch.html",
    "shorai-an-tea-garden.html",
    "staunton-chess-set.html",
    "cool-maps.html",
    "quake-explorer.html",
    "sky-tonight.html",
    "ny-ski-lifts.html",
    "utrecht-walk.html",
    "harvard-walk.html",
    "harvard-river.html",
    "oregon-king-tides.html",
    "somewhere-to-sit.html",
    "cambridge-snow-emergency.html",
    "vaccines-deck.html",
    "gull-rock-lighthouse.html",
    "couture-evening-gown.html",
    "nadia-field-notes-before-after.html",
    "aurora-pendant.html",
    "architectural-loft-renovation.html",
    "ridgeline-house.html",
    "pecking-bird-automaton.html",
    "film-article.html",
    "shaker-rocking-chair.html",
    "willow-creek-farm.html",
    "bichito-lila-en-la-colina.html",
    "brookline-tall-case-clock.html",
    "chicago-dashboard.html",
    "loon-lake-cabin.html",
    "town-center.html",
    "hillside-vineyard-estate.html",
    "trees-exhibit.html",
    "tweed-sport-coat.html",
    "bikes-deck.html",
    "chalk-stripe-suit.html",
    "floral-dress.html",
    "luxuryhousepond.html",
    "american-economy-story.html",
    "nube-cloud-pavilion.html",
    "heirloom-craftsman-sideboard.html",
    "walnut-bookcase.html",
    "live-edge-coffee-table.html",
]


# Pieces shown twice the size on the unfiltered index, and which side of the
# grid each sits on: spaced down the page and alternating, so the big cards
# break the grid up rather than stacking. The rest flow round them.
FEATURED = {
    "aurora-bridal-set.html": "left",
    "cool-maps.html": "right",
    "vaccines-deck.html": "left",
    "ridgeline-house.html": "right",
    "brookline-tall-case-clock.html": "left",
}


# Pages that stay published at their own URL (to share by link) but get no
# card on the index page, and ask search engines not to list them.
UNLISTED = {
    "farm-house.html",
    "impulsor-replica.html",
    # Held back until it teaches something clearer (to become a general sky map).
    "geminids-sky.html",
}

NOINDEX = '<meta name="robots" content="noindex, nofollow">'

# The Cool Maps page (cool-maps.html): maps of real places and real data to
# fly round and share, in this order. Each one also gets a link back to the
# page at its foot.
COOL_MAPS = [
    "live-earthquakes.html",
    "sky-tonight.html",
    "ny-ski-lifts.html",
    "utrecht-walk.html",
    "harvard-walk.html",
    "harvard-river.html",
    "oregon-king-tides.html",
    "somewhere-to-sit.html",
    "cambridge-snow-emergency.html",
    "encinitas-street-trees.html",
    "quake-explorer.html",
]
# Each map's reach, for the Global / Local filter on the Cool Maps page:
# global works anywhere or covers the world; local is one place's own data.
COOL_SCOPE = {
    "live-earthquakes.html": "global",
    "sky-tonight.html": "global",
    "quake-explorer.html": "global",
    "ny-ski-lifts.html": "local",
    "utrecht-walk.html": "local",
    "harvard-walk.html": "local",
    "harvard-river.html": "local",
    "oregon-king-tides.html": "local",
    "somewhere-to-sit.html": "local",
    "cambridge-snow-emergency.html": "local",
    "encinitas-street-trees.html": "local",
}
COOL_SCOPES = [("global", "Global", "#1473e6"), ("local", "Local", "#e8590c")]
COOL_MARK = "data-cool-maps-footer"
COOL_FOOTER = (
    '<div ' + COOL_MARK + ' style="clear:both;position:relative;z-index:3;margin:56px auto 0;padding:28px 20px 40px;max-width:760px;'
    'text-align:center;font:15px/1.5 -apple-system,BlinkMacSystemFont,\'Segoe UI\',system-ui,sans-serif;'
    'color:inherit;background:none;border:0;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent);'
    'display:block;box-sizing:border-box;width:100%">'
    '<p style="margin:0 0 14px;opacity:.8;color:inherit">Made with CadYam. More maps of real places and real data to explore and share:</p>'
    '<a href="cool-maps.html" style="display:inline-block;width:auto;padding:11px 18px;border-radius:10px;background:#1473e6;'
    'color:#fff;font-weight:600;text-decoration:none;border:0">See all Cool Maps &rarr;</a></div>'
)


def add_cool_maps_footer(export_path: Path):
    """Put the 'See all Cool Maps' link at the foot of a cool map's page,
    replacing an earlier one so a change here reaches every page."""
    original = export_path.read_text(encoding="utf-8", errors="replace")
    content = re.sub(r"\n?<(?:aside|div) " + COOL_MARK + r" .*?</a></(?:aside|div)>", "", original, flags=re.S)
    at = content.rfind("</body>")
    if at < 0:
        return
    content = content[:at] + COOL_FOOTER + "\n" + content[at:]
    if content != original:
        export_path.write_text(content, encoding="utf-8")

# The filter chips on the index: each card's category is the CadYam app its
# byline names ("Fashion · Exported …"), in this order, with a short label
# and the #hash that links straight to it.
CATEGORIES = [
    ("Forms", "3D Objects & Jewellery", "objects"),
    ("3D Modeling", "Sculpture & Pavilions", "modeling"),
    ("Fashion", "Fashion", "fashion"),
    ("Woodworking & Furniture", "Furniture", "furniture"),
    ("Landscape & Garden", "Landscapes & Homes", "landscapes"),
    ("Architecture & Floor Plans", "Architecture", "architecture"),
    ("Interior Design", "Interiors", "interiors"),
    ("Video", "Video", "video"),
    ("Data Stories", "Data Stories", "data"),
    # A page of other pages (cool-maps.html): a card, but no filter chip.
    ("Collection", "Collection", "collection"),
]
# Each kind's colour, on its filter pill and its cards' label.
CATEGORY_COLOURS = {
    "objects": "#7c4dff",
    "modeling": "#3b5bdb",
    "fashion": "#d63384",
    "furniture": "#b7791f",
    "landscapes": "#2f9e44",
    "architecture": "#5f3dc4",
    "interiors": "#0c8599",
    "video": "#e8590c",
    "data": "#1c7ed6",
    "collection": "#e8590c",
}


def category_of(byline: str):
    """The (app, label, slug) a card files under, from its byline's app name."""
    app = byline.split(" · ")[0].strip()
    for cat in CATEGORIES:
        if cat[0] == app:
            return cat
    return (app, app, re.sub(r"[^a-z0-9]+", "-", app.lower()).strip("-") or "other")


BACK_MARK = "data-back-to-demos"

# A CadYam export's header (logo or brand, then the 2D/3D buttons on the
# right): the link sits first in it, before the logo.
BACK_IN_HEADER = (
    '<a ' + BACK_MARK + ' href="./" title="All CadYam demos" '
    'style="flex:none;align-self:center;margin-right:10px;padding:5px 10px;border-radius:99px;'
    'font:600 12px/1.2 -apple-system,BlinkMacSystemFont,\'Segoe UI\',system-ui,sans-serif;'
    'text-decoration:none;white-space:nowrap;color:inherit;'
    'border:1px solid color-mix(in srgb,currentColor 22%,transparent)">← <span>All demos</span></a>'
)
# On a phone the header's title needs the room: the link shrinks to its arrow.
BACK_STYLE = (
    '<style ' + BACK_MARK + '>@media (max-width: 560px) {'
    '[data-back-to-demos] span { display: none; } }</style>'
)

# Any other page (data stories, decks): a small pill floating in the top
# right corner, which those layouts leave clear.
BACK_FLOATING = (
    '<a ' + BACK_MARK + ' href="./" title="All CadYam demos" '
    'style="position:fixed;top:10px;right:10px;z-index:2147483000;padding:6px 12px;border-radius:99px;'
    'font:600 12px/1.2 -apple-system,BlinkMacSystemFont,\'Segoe UI\',system-ui,sans-serif;'
    'text-decoration:none;white-space:nowrap;color:#fff;background:rgba(20,22,26,.72);'
    'box-shadow:0 2px 10px rgba(0,0,0,.25);backdrop-filter:blur(6px)">← All demos</a>'
)


def add_back_link(export_path: Path):
    """Give a demo page a link back to the gallery's index, replacing an
    earlier one so a change here reaches every page."""
    original = export_path.read_text(encoding="utf-8", errors="replace")
    content = re.sub(r"\n?<style " + BACK_MARK + r">.*?</style>", "", original, flags=re.S)
    content = re.sub(r"\n?<a " + BACK_MARK + r" .*?</a>", "", content, flags=re.S)
    header = re.search(r"<body[^>]*>\s*<header[^>]*>", content)
    body_head = content[header.end():header.end() + 400] if header else ""
    if header and ('class="logo"' in body_head or 'class="brand"' in body_head):
        at = header.end()
        content = content[:at] + "\n" + BACK_IN_HEADER + BACK_STYLE + content[at:]
    else:
        body = re.search(r"<body[^>]*>", content)
        if not body:
            return
        at = body.end()
        content = content[:at] + "\n" + BACK_FLOATING + content[at:]
    if content != original:
        export_path.write_text(content, encoding="utf-8")


def mark_unlisted(export_path: Path):
    """Add a robots noindex tag to an unlisted page's <head>, once."""
    content = export_path.read_text(encoding="utf-8", errors="replace")
    if NOINDEX in content:
        return
    content = content.replace("<head>", "<head>\n" + NOINDEX, 1)
    export_path.write_text(content, encoding="utf-8")


def build_index():
    order_Index = {name: i for i, name in enumerate(PREFERRED_ORDER)}
    exports = sorted(
        (
            p
            for p in ROOT.glob("*.html")
            if p.name != "index.html" and not p.name.endswith(".viz.html")
        ),
        key=lambda p: (order_Index.get(p.name, len(PREFERRED_ORDER)), p.name),
    )
    items_html = []
    cards = {}
    seen_cats = {}
    first_social_thumb = "thumbnails/film-article.jpg"
    first_social_mime = "image/jpeg"
    first_dims = (1600, 840)
    for idx, exp in enumerate(exports):
        title, byline = extract_metadata(exp)
        png_rel = ensure_thumbnail(exp) or f"thumbnails/{exp.stem}.png"
        jpg_rel = f"thumbnails/{exp.stem}.jpg"
        w, h = image_dimensions(ROOT / png_rel)
        if (ROOT / jpg_rel).exists():
            ver = short_file_hash(ROOT / jpg_rel)
            social_thumb_rel = f"{jpg_rel}?v={ver}"
            social_mime = "image/jpeg"
            card_thumb_rel = f"{jpg_rel}?v={ver}"
        else:
            ver = short_file_hash(ROOT / png_rel)
            social_thumb_rel = f"{png_rel}?v={ver}"
            social_mime = "image/png"
            card_thumb_rel = f"{png_rel}?v={ver}"
        upgrade_export_html(exp, title, byline, social_thumb_rel, social_mime, w, h)
        add_back_link(exp)
        if exp.name in COOL_MAPS:
            add_cool_maps_footer(exp)
        if exp.name in UNLISTED:
            mark_unlisted(exp)
            continue
        if not items_html:
            first_social_thumb = social_thumb_rel
            first_social_mime = social_mime
            first_dims = (w, h)
        replay_rel = f"thumbnails/{exp.stem}-replay.gif"
        replay_attr = (
            f' data-replay="{html.escape(replay_rel)}?v={short_file_hash(ROOT / replay_rel)}"'
            if (ROOT / replay_rel).exists()
            else ""
        )
        replay_badge = '<span class="replay-badge">&#9654; Watch it being made</span>' if replay_attr else ""
        thumb_markup = (
            f'<div class="export-thumb"{replay_attr}><img src="{html.escape(card_thumb_rel)}" alt="{html.escape(title)} preview" loading="lazy">{replay_badge}</div>'
            if (ROOT / png_rel).exists() or (ROOT / jpg_rel).exists()
            else ""
        )
        cat = category_of(byline)
        seen_cats[cat[2]] = seen_cats.get(cat[2], (cat[1], 0))[0], seen_cats.get(cat[2], (cat[1], 0))[1] + 1
        side = FEATURED.get(exp.name)
        feature_cls = f" featured {side}" if side else ""
        items_html.append(
            f"""    <li class="export-item{feature_cls}" data-cat="{html.escape(cat[2])}">
      <a href="{html.escape(exp.name)}">
        {thumb_markup}
        <div class="export-body">
          <div class="export-info">
            <span class="export-kind" style="--c:{CATEGORY_COLOURS.get(cat[2], '#6b6b76')}">{html.escape(cat[1])}</span>
            <h3 class="export-title">{html.escape(title)}</h3>
            <p class="export-meta">{html.escape(byline)}</p>
          </div>
          <span class="export-action">Open &rarr;</span>
        </div>
      </a>
    </li>"""
        )
        cards[exp.name] = items_html[-1].replace(feature_cls, "")

    # Filter chips: All, then each category present, in CATEGORIES order,
    # with its count; #slug in the URL picks one (shareable).
    order = [c[2] for c in CATEGORIES]
    present = sorted(seen_cats.items(), key=lambda kv: order.index(kv[0]) if kv[0] in order else len(order))
    total = sum(n for _, (_, n) in present)
    chips_html = (
        '  <nav class="filters" aria-label="Filter examples">\n'
        f'    <button class="chip on" data-filter="all" aria-pressed="true">All <span>{total}</span></button>\n'
        + "".join(
            f'    <button class="chip" data-filter="{html.escape(slug)}" style="--c:{CATEGORY_COLOURS.get(slug, "#6b6b76")}" aria-pressed="false">{html.escape(label)} <span>{n}</span></button>\n'
            for slug, (label, n) in present
            if slug != "collection"
        )
        + "  </nav>"
    )
    filter_css = """
.filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 18px; }
.chip { font: 600 13px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; padding: 8px 12px; border-radius: 99px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); cursor: pointer; }
.chip { --c: #1d1d1f; display: inline-flex; align-items: center; gap: 6px; }
.chip:not([data-filter="all"])::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: var(--c); }
.chip span { font-weight: 500; color: var(--muted); }
.chip:hover { border-color: var(--c); }
.chip.on { background: var(--c); border-color: var(--c); color: #fff; }
.chip.on::before { background: #fff; }
.chip.on span { color: rgba(255,255,255,.85); }
.export-kind { --c: #6b6b76; display: inline-block; align-self: flex-start; margin: 0 0 6px; padding: 3px 9px; border-radius: 99px; font-size: 11.5px; font-weight: 600; letter-spacing: .01em; color: var(--c); background: color-mix(in srgb, var(--c) 12%, white); }
.export-item[hidden] { display: none; }
"""
    filter_js = """<script>
(function () {
  var chips = [].slice.call(document.querySelectorAll('.chip'));
  var items = [].slice.call(document.querySelectorAll('.export-item'));
  function pick(slug) {
    if (!chips.some(function (c) { return c.dataset.filter === slug; })) slug = 'all';
    chips.forEach(function (c) { var on = c.dataset.filter === slug; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
    items.forEach(function (li) { li.hidden = slug !== 'all' && li.dataset.cat !== slug; });
    document.querySelector('.export-list').classList.toggle('filtered', slug !== 'all');
  }
  chips.forEach(function (c) {
    c.addEventListener('click', function () {
      var slug = c.dataset.filter;
      history.replaceState(null, '', slug === 'all' ? location.pathname : '#' + slug);
      pick(slug);
    });
  });
  window.addEventListener('hashchange', function () { pick(location.hash.slice(1) || 'all'); });
  pick(location.hash.slice(1) || 'all');
  // A card with a build replay plays it while pointed at.
  [].slice.call(document.querySelectorAll('.export-thumb[data-replay]')).forEach(function (t) {
    var img = t.querySelector('img'), still = img.getAttribute('src'), a = t.closest('a');
    a.addEventListener('mouseenter', function () { img.src = t.dataset.replay; });
    a.addEventListener('mouseleave', function () { img.src = still; });
  });
})();
</script>"""

    index_meta = build_social_meta(
        "Made with CadYam",
        "Jewellery, airships, gardens, garments, furniture and data stories designed in CadYam. Every one opens in your browser: turn it, take it apart, walk through it.",
        f"{SITE_BASE_URL}/",
        f"{SITE_BASE_URL}/{first_social_thumb}",
        first_social_mime,
        first_dims[0],
        first_dims[1],
    )

    index_content = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="CadYam">
<title>Made with CadYam</title>
{index_meta}
<style>
:root {{
  --ink: #1d1d1f;
  --muted: #6b6b76;
  --line: #e4e4ea;
  --line-strong: #cfcfd8;
  --accent: #1473e6;
  --accent-soft: #e8f1fc;
  --pick: #e8892b;
  --page: #f4f4f7;
  --panel: #fff;
  --canvas: #eaf0f6;
}}
* {{ box-sizing: border-box; }}
html, body {{ margin: 0; min-height: 100%; }}
body {{
  font: 14px/1.45 "Source Sans 3", "Source Sans Pro", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: var(--ink);
  background: var(--page);
  display: flex;
  flex-direction: column;
}}
header {{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 24px;
  background: var(--panel);
  border-bottom: 1px solid var(--line);
}}
.brand h1 {{
  font-size: 17px;
  font-weight: 600;
  margin: 0;
}}
.brand .byline {{
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--muted);
}}
.brand .byline a {{
  color: var(--accent);
  font-weight: 600;
  text-decoration: underline;
}}
main {{
  width: 100%;
  max-width: 1320px;
  margin: 0 auto;
  padding: 32px 24px 64px;
  flex: 1;
}}
.section-header {{
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 14px;
}}
.section-header h2 {{
  font-size: 13px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
  margin: 0;
}}
.export-list {{
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  grid-auto-flow: dense;
}}
.export-item {{
  display: flex;
  min-width: 0;
}}
/* Featured pieces show twice the size, alternating sides down the page. */
@media (min-width: 981px) {{
  .export-list:not(.filtered) .export-item.featured {{ grid-row: span 2; }}
  .export-list:not(.filtered) .export-item.featured.left {{ grid-column: 1 / span 2; }}
  .export-list:not(.filtered) .export-item.featured.right {{ grid-column: 2 / span 2; }}
  .export-list:not(.filtered) .export-item.featured .export-thumb {{ aspect-ratio: auto; flex: 1; min-height: 0; }}
  /* Framed, so a big picture sits on the card instead of running edge to edge. */
  .export-list:not(.filtered) .export-item.featured .export-thumb {{ padding: 22px; background: #fff; display: flex; align-items: center; justify-content: center; }}
  /* The whole picture, centred in the frame: a slide or a tall clock isn't cropped. */
  .export-list:not(.filtered) .export-item.featured .export-thumb img {{ width: auto; height: auto; max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 14px; box-shadow: 0 0 0 1px var(--line); }}
  .export-list:not(.filtered) .export-item.featured .export-title {{ font-size: 19px; }}
  .export-list:not(.filtered) .export-item.featured .export-body {{ flex: 0 0 auto; }}
}}
.export-thumb {{ position: relative; }}
.replay-badge {{
  position: absolute; left: 10px; bottom: 10px; padding: 5px 9px; border-radius: 99px;
  background: rgba(20,20,24,.72); color: #fff; font-size: 12px; font-weight: 600;
  opacity: 0; transition: opacity .15s ease;
}}
.export-item a:hover .replay-badge, .export-item a:focus-visible .replay-badge {{ opacity: 1; }}
.hero {{
  display: block;
  padding: 56px 24px 40px;
  background: radial-gradient(1200px 400px at 50% -10%, #e8f1fc 0%, #fff 60%);
}}
.hero-inner {{ max-width: 1320px; margin: 0 auto; }}
.eyebrow {{ margin: 0 0 10px; font-size: 12.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); }}
.hero h1 {{ margin: 0; font-size: clamp(32px, 5vw, 54px); line-height: 1.05; letter-spacing: -0.02em; font-weight: 700; }}
.lede {{ max-width: 720px; margin: 14px 0 0; font-size: clamp(15px, 1.6vw, 18px); line-height: 1.5; color: #3a3a44; }}
.cta {{ display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 22px 0 0; color: var(--muted); font-size: 13px; }}
.cta .button {{ display: inline-block; padding: 11px 18px; border-radius: 10px; background: var(--ink); color: #fff; font-weight: 600; font-size: 14.5px; text-decoration: none; }}
.cta .button:hover {{ background: var(--accent); }}
.cta .maps-link {{ margin-left: 6px; font-weight: 600; font-size: 14.5px; color: var(--accent); text-decoration: none; }}
.cta .maps-link:hover {{ text-decoration: underline; }}
.export-item a {{
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  color: var(--ink);
  text-decoration: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;
}}
.export-item a:hover,
.export-item a:focus-visible {{
  border-color: var(--accent);
  box-shadow: 0 8px 24px rgba(20, 115, 230, 0.12);
  transform: translateY(-1px);
  outline: none;
}}
.export-thumb {{
  width: 100%;
  aspect-ratio: 16 / 9;
  background: var(--canvas);
  border-bottom: 1px solid var(--line);
  overflow: hidden;
}}
.export-thumb img {{
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}}
.export-body {{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  flex: 1;
}}
.export-info {{
  min-width: 0;
}}
.export-title {{
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
  margin: 0 0 4px;
  color: var(--ink);
}}
.export-meta {{
  margin: 0;
  font-size: 12.5px;
  color: var(--muted);
}}
.export-action {{
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 6px 10px;
  border-radius: 6px;
  white-space: nowrap;
  flex-shrink: 0;
}}
.export-item a:hover .export-action {{
  background: var(--accent);
  color: #fff;
}}
@media (max-width: 980px) {{
  .export-list {{
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }}
}}
@media (max-width: 640px) {{
  header {{
    padding: 12px 16px;
  }}
  main {{
    padding: 20px 16px 48px;
  }}
  .export-list {{
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }}
  .export-body {{
    padding: 12px 14px;
    gap: 10px;
  }}
  .export-title {{
    font-size: 14.5px;
  }}
  .export-meta {{
    font-size: 12px;
  }}
  .export-action {{
    padding: 5px 9px;
    font-size: 12px;
  }}
}}
{filter_css}
</style>
</head>
<body>
<header class="hero">
  <div class="hero-inner">
    <p class="eyebrow">CadYam gallery</p>
    <h1>Made with CadYam</h1>
    <p class="lede">Here are a variety of examples of what can be easily built, explored, iterated on, and shared with CadYam either by yourself or through a collaboration with an AI agent.</p>
    <p class="cta"><a class="button" href="https://codeyam.com/apps/cadyam">Learn more about CadYam: Download free</a><span>macOS, Windows and Linux</span><a class="maps-link" href="cool-maps.html">Cool Maps &rarr;</a></p>
  </div>
</header>
<main>
{chips_html}
  <ul class="export-list">
{chr(10).join(items_html)}
  </ul>
</main>
{filter_js}
</body>
</html>
"""
    (ROOT / "index.html").write_text(index_content, encoding="utf-8")
    build_cool_maps(index_content, cards)


def build_cool_maps(index_content: str, cards: dict):
    """cool-maps.html: the gallery's look, with only the maps, in COOL_MAPS order."""
    picked = [cards[n] for n in COOL_MAPS if n in cards]
    first = next((n for n in COOL_MAPS if n in cards), None)
    page = index_content
    hero = re.search(r'<header class="hero">.*?</header>', page, re.S)
    page = page[:hero.start()] + """<header class="hero">
  <div class="hero-inner">
    <p class="eyebrow"><a href="./" style="color:inherit;text-decoration:none">&larr; CadYam gallery</a></p>
    <h1>Cool Maps</h1>
    <p class="lede">Real places and real public data, made into maps you can fly round, walk through and share. Each one is built in CadYam from a dataset, event list or map anyone can download.</p>
    <p class="cta"><a class="button" href="https://codeyam.com/apps/cadyam">Make your own with CadYam: Download free</a><span>macOS, Windows and Linux</span></p>
  </div>
</header>""" + page[hero.end():]
    # The index's category chips become Global / Local here: each card's
    # data-cat is set to its map's scope, which the same filter script reads.
    names = [n for n in COOL_MAPS if n in cards]
    scoped = [re.sub(r'data-cat="[^"]*"', 'data-cat="' + COOL_SCOPE.get(n, "global") + '"', cards[n], count=1) for n in names]
    counts = {k: sum(1 for n in names if COOL_SCOPE.get(n, "global") == k) for k, _, _ in COOL_SCOPES}
    chips = ('  <nav class="filters" aria-label="Filter maps">\n'
             f'    <button class="chip on" data-filter="all" aria-pressed="true">All <span>{len(names)}</span></button>\n'
             + "".join(f'    <button class="chip" data-filter="{k}" style="--c:{c}" aria-pressed="false">{label} <span>{counts[k]}</span></button>\n'
                       for k, label, c in COOL_SCOPES if counts[k])
             + "  </nav>\n")
    page = re.sub(r'  <nav class="filters".*?</nav>\n', lambda m: chips, page, flags=re.S)
    page = re.sub(r'(<ul class="export-list">\n).*?(\n  </ul>)', lambda m: m.group(1) + "\n".join(scoped) + m.group(2), page, flags=re.S)
    title = "Cool Maps · Made with CadYam"
    desc = "Real places and real public data, made into maps you can fly round, walk through and share."
    # The card's title and kind on the index (extract_metadata reads both).
    byline = f"Collection · {len(picked)} maps of real places and real data"
    page = page.replace("<title>Made with CadYam</title>", '<title>Cool Maps</title>\n<meta name="cadyam:byline" content="' + byline + '">')
    page = re.sub(r'((?:property|name)="(?:og|twitter):title" content=")[^"]*', lambda m: m.group(1) + title, page)
    page = re.sub(r'((?:property|name)="(?:og:|twitter:)?description" content=")[^"]*', lambda m: m.group(1) + desc, page)
    page = re.sub(r'(property="og:url" content=")[^"]*', lambda m: m.group(1) + SITE_BASE_URL + "/cool-maps.html", page)
    if first:
        thumb = ROOT / "thumbnails" / (Path(first).stem + ".jpg")
        if thumb.exists():
            img = f"{SITE_BASE_URL}/thumbnails/{thumb.name}?v={short_file_hash(thumb)}"
            page = re.sub(r'((?:property|name)="(?:og:image|twitter:image)" content=")[^"]*', lambda m: m.group(1) + img, page)
    (ROOT / "cool-maps.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    build_index()
