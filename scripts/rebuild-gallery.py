#!/usr/bin/env python3
"""Rebuild gallery pages from their sources with the current CadYam, review, then publish.

    python3 scripts/rebuild-gallery.py [stem ...] [--cadyam PATH] [--work DIR]
                                       [--include-held] [--publish]

Without stems it rebuilds every page in sources/manifest.json that isn't held
(a held page waits on a CadYam fix; --include-held builds it anyway).

Each page is built headlessly into --work (default /tmp/cadyam-gallery-rebuild):
its saved drawing when CadYam's `render` can open one, else its generator or
command lines. The built page then gets its real title, and the hand-added
extras of the live page (a download link, a painting credit) carried over.

It always writes <work>/review.html: for each page, the live and rebuilt page
side by side at gallery-card size, and four consecutive frames of the rebuilt
page turning, so flicker and regressions show before anything is published.
Look at it, then rerun with --publish (and the stems you accept) to copy the
pages into the repo and run update-exports.py. Pages whose manifest entry says
card: keep keep their current gallery card.
"""
import argparse
import html
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "sources"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DEFAULT_CADYAM = Path.home() / "workspace/codeyam/cadyam/target/release/cadyam"


def run(cmd, cwd=None, timeout=1800):
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)


def render(cadyam, script, out_dir, app=None):
    """Headless render with an HTML export; the page's path, or (None, why)."""
    cmd = [str(cadyam), "render", str(script), "--out", str(out_dir), "--export", "html", "--no-answers"]
    if app:
        cmd += ["--app", app]
    r = run(cmd)
    text = r.stdout + r.stderr
    page = out_dir / f"{Path(script).name.split('.')[0]}.html"
    if r.returncode == 0 and page.exists():
        return page, ""
    m = re.search(r'"message":"([^"]{0,200})', text)
    return None, (m.group(1) if m else text.strip()[-200:])


def build(stem, entry, cadyam, work):
    """Build one page into work/stem; (page path, how, note)."""
    d = work / stem
    if d.exists():
        shutil.rmtree(d)
    d.mkdir(parents=True)
    tried = []
    if "drawing" in entry and entry.get("drape"):
        # A garment to drape: save the drawing as command lines, add the
        # settle, and render that.
        src = d / "drawing.cadyam"
        shutil.copy(SOURCES / entry["drawing"], src)
        r = run([str(cadyam), "render", str(src), "--out", str(d), "--export", "script", "--no-answers"])
        saved = next(iter(sorted(d.glob("drawing*.txt"))), None)
        if saved:
            script = d / "script.txt"
            script.write_text(saved.read_text().rstrip("\n") + "\ndrape quality final\n")
            page, why = render(cadyam, script, d)
            if page:
                return page, "drawing, draped", ""
            tried.append(f"draped: {why}")
        else:
            tried.append(f"saving as a script: {(r.stdout + r.stderr).strip()[-200:]}")
    if "drawing" in entry:
        src = d / "drawing.cadyam"
        shutil.copy(SOURCES / entry["drawing"], src)
        page, why = render(cadyam, src, d)
        if page:
            return page, "drawing", ""
        if "Unknown command" in why:
            why = ("this CadYam can't open a saved drawing headlessly yet (plan: headless render opens "
                   "saved drawings); export it through the window meanwhile")
        tried.append(f"drawing: {why}")
    if "generator" in entry:
        gen, *args = entry["generator"]
        gen_path = SOURCES / gen
        script = d / "script.txt"
        r = run([sys.executable, "-I", str(gen_path), str(script), *args], cwd=gen_path.parent)
        if "output" in entry:
            produced = SOURCES / entry["output"]
            if produced.exists():
                shutil.move(str(produced), script)
        if script.exists():
            page, why = render(cadyam, script, d)
            if page:
                note = "built from its generator (the saved drawing may hold later hand edits)" if tried else ""
                return page, "generator", note
            tried.append(f"generator: {why}")
        else:
            tried.append(f"generator wrote nothing: {(r.stderr or r.stdout)[-200:]}")
    if "commands" in entry:
        script = d / "script.txt"
        lines = (SOURCES / entry["commands"]).read_text()
        if not lines.lstrip().startswith("app ") and entry.get("app"):
            lines = f"app {entry['app']}\n" + lines
        script.write_text(lines)
        page, why = render(cadyam, script, d)
        if page:
            return page, "commands", ""
        tried.append(f"commands: {why}")
    return None, "failed", "; ".join(tried)


def title_of(text):
    m = re.search(r"<title>(.*?)</title>", text, re.S)
    return html.unescape(m.group(1).strip()) if m else ""


def stage(stem, entry, page):
    """Rename the built page's files to the stem, set its title, carry extras over."""
    d, base = page.parent, page.stem
    text = page.read_text(encoding="utf-8")
    live_path = ROOT / f"{stem}.html"
    live = live_path.read_text(encoding="utf-8") if live_path.exists() else ""
    real = entry.get("title") or title_of(live) or stem
    was = title_of(text)
    ew, er = html.escape(was, quote=True), html.escape(real, quote=True)
    if base != stem:
        text = re.sub(rf'(["/]){re.escape(base)}(-data\.js|\.png)', rf"\g<1>{stem}\2", text)
    text = text.replace(f"<title>{ew}</title>", f"<title>{er}</title>", 1)
    text = text.replace(f"<h1>{ew}</h1>", f"<h1>{er}</h1>", 1)
    for pat in (f'content="{ew}"', f"plan of {ew},", f'3D view of {ew}"'):
        text = text.replace(pat, pat.replace(ew, er))
    m = re.search(r"<a data-print-download .*?</a>", live, re.S)
    if m and "data-print-download" not in text:
        text = text.replace('<p class="byline">', m.group(0) + '<p class="byline">', 1)
    m = re.search(r'<p style="position:fixed;[^"]*">Paintings:.*?</p>', live, re.S)
    if m and "Paintings:" not in text:
        text = text.replace("</body>", m.group(0) + "</body>", 1)
    data = (d / f"{base}-data.js").read_text(encoding="utf-8")
    data = data.replace(f'"title":{json.dumps(was)}', f'"title":{json.dumps(real)}', 1)
    out = d / "staged"
    out.mkdir(exist_ok=True)
    (out / f"{stem}.html").write_text(text, encoding="utf-8")
    (out / f"{stem}-data.js").write_text(data, encoding="utf-8")
    if (d / f"{base}.png").exists():
        shutil.copy(d / f"{base}.png", out / f"{stem}.png")
    # The page looks for its data under assets/ once published; mirror that
    # here so the staged page opens for review.
    (out / "assets").mkdir(exist_ok=True)
    shutil.copy(out / f"{stem}-data.js", out / "assets" / f"{stem}-data.js")
    for extra in re.findall(r'href="(assets/[^"?]+)"', text):
        if (ROOT / extra).exists():
            (out / extra).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / extra, out / extra)
    return out / f"{stem}.html"


def shot(url, path, wait=9000):
    run([CHROME, "--headless=new", "--use-angle=metal", "--hide-scrollbars", "--window-size=1600,900",
         f"--virtual-time-budget={wait}", f"--screenshot={path}", url], timeout=300)


def review(rows, work):
    """Side-by-side cards and a turning strip per page, in work/review.html."""
    from PIL import Image  # only the review needs Pillow

    shots = work / "review"
    shots.mkdir(exist_ok=True)
    cells = []
    for stem, staged, how, note in rows:
        old_png, new_png = shots / f"{stem}-live.png", shots / f"{stem}-new.png"
        if (ROOT / f"{stem}.html").exists():
            shot((ROOT / f"{stem}.html").as_uri(), old_png)
        frames = []
        if staged:
            shot(staged.as_uri(), new_png)
            prefix = shots / f"{stem}-turn"
            run(["node", str(ROOT / "scripts/frames.mjs"), staged.as_uri(), str(prefix), "4", "150", "9000"], timeout=300)
            frames = sorted(shots.glob(f"{stem}-turn-*.png"))
            if frames:
                # The middle of the view, enlarged: flicker is a few pixels wide.
                def middle(f):
                    im = Image.open(f).convert("RGB")
                    w, h = im.size
                    return im.crop((w // 4, h // 4, w * 3 // 4, h * 3 // 4)).resize((350, 212))
                ims = [middle(f) for f in frames]
                strip = Image.new("RGB", (350 * len(ims) + 6 * (len(ims) - 1), 212), "white")
                for i, im in enumerate(ims):
                    strip.paste(im, (i * 356, 0))
                strip.save(shots / f"{stem}-strip.png")
        img = lambda p: f'<img src="review/{p.name}">' if p.exists() else "<div class=none>—</div>"
        strip = shots / f"{stem}-strip.png"
        cells.append(
            f"<section><h2>{html.escape(stem)} <small>{html.escape(how)}</small></h2>"
            + (f"<p class=note>{html.escape(note)}</p>" if note else "")
            + f"<div class=pair><figure>{img(old_png)}<figcaption>Live</figcaption></figure>"
            f"<figure>{img(new_png)}<figcaption>Rebuilt</figcaption></figure></div>"
            + (f"<figure class=strip>{img(strip)}<figcaption>Rebuilt, four frames 150 ms apart as it turns: look for patches that come and go</figcaption></figure>" if strip.exists() else "")
            + "</section>"
        )
    (work / "review.html").write_text(
        "<!doctype html><meta charset=utf-8><title>Gallery rebuild review</title><style>"
        "body{font:14px system-ui;margin:24px;background:#f6f6f4}section{background:#fff;padding:16px;margin:0 0 18px;border-radius:10px}"
        "h2{margin:0 0 8px;font-size:16px}small{color:#777;font-weight:400}.note{color:#a35a00}"
        ".pair{display:flex;gap:12px}.pair figure{margin:0;width:480px}.pair img{width:480px}"
        ".strip img{width:100%;max-width:1420px}figcaption{color:#666;font-size:12px}</style>"
        "<h1>Gallery rebuild review</h1>" + "".join(cells),
        encoding="utf-8",
    )
    return work / "review.html"


def publish(rows, manifest):
    for stem, staged, _how, _note in rows:
        if not staged:
            continue
        d = staged.parent
        keep = manifest[stem].get("card") == "keep"
        shutil.copy(d / f"{stem}.html", ROOT / f"{stem}.html")
        shutil.copy(d / f"{stem}-data.js", ROOT / f"{stem}-data.js")
        if not keep and (d / f"{stem}.png").exists():
            shutil.copy(d / f"{stem}.png", ROOT / f"{stem}.png")
    r = run([sys.executable, str(ROOT / "scripts/update-exports.py")], cwd=ROOT)
    if r.returncode:
        sys.exit(r.stderr[-800:])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("stems", nargs="*")
    ap.add_argument("--cadyam", default=str(DEFAULT_CADYAM))
    ap.add_argument("--work", default="/tmp/cadyam-gallery-rebuild")
    ap.add_argument("--include-held", action="store_true")
    ap.add_argument("--publish", action="store_true")
    ap.add_argument("--no-review", action="store_true")
    a = ap.parse_args()
    manifest = json.loads((SOURCES / "manifest.json").read_text())["pages"]
    stems = a.stems or [s for s, e in manifest.items() if a.include_held or "hold" not in e]
    unknown = [s for s in stems if s not in manifest]
    if unknown:
        sys.exit(f"not in sources/manifest.json: {', '.join(unknown)}")
    work = Path(a.work)
    work.mkdir(parents=True, exist_ok=True)
    rows = []
    for stem in stems:
        entry = manifest[stem]
        if "hold" in entry and not (a.include_held or a.stems):
            continue
        page, how, note = build(stem, entry, Path(a.cadyam), work)
        staged = stage(stem, entry, page) if page else None
        if "hold" in entry:
            note = (note + "; " if note else "") + "held: " + entry["hold"]
        print(f"{stem}: {how}" + (f" — {note}" if note else ""), flush=True)
        rows.append((stem, staged, how, note))
    if not a.no_review:
        print(f"review: {review(rows, work)}")
    if a.publish:
        publish(rows, manifest)
        print("published: commit and push the repo after a last look at index.html")


if __name__ == "__main__":
    main()
