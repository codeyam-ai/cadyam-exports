#!/usr/bin/env python3
"""Re-export gallery pages from their saved sources, with a build replay and a
studio photo, into a staging folder to review before anything is published.

    python3 scripts/render-launch-media.py [--only <stem>,...] [--gen-only]
        [--bin ../cadyam/target/release/cadyam] [--out /path/to/staging]

For each page it:
  1. runs the page's generator (sources/<dir>/gen_*.py) to a command script,
  2. `cadyam render`s it headless with --export html --replay --photo final,
  3. puts the page's published title back (the export titles pages from the
     drawing, which can read like a file name),
  4. writes <out>/<stem>/: the page, its -data.js, the preview png, the
     replay video and card, the studio photo, and render.json (the summary).

Nothing in the gallery is touched; `--publish <stem>` copies a reviewed
staging folder into place (page, assets/, thumbnails/<stem>-replay.gif).
Run update-exports.py afterwards to refresh cards and the index.
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "sources"

# Published page stem -> generator under sources/.
PAGES = {
    "aurora-bridal-set": "aurora/gen_rings3.py",
    "aurora-pendant": "aurora/gen_necklace3.py",
    "brass-zephyr-airship": "brass-zephyr-airship/gen_airship.py",
    "meridian-pocket-watch": "meridian-pocket-watch/gen_watch.py",
    "staunton-chess-set": "staunton-chess-set/gen_chess.py",
    "gull-rock-lighthouse": "gull-rock-lighthouse/gen_lighthouse.py",
    "shorai-an-tea-garden": "shorai-an-tea-garden/gen_tea.py",
    "shaker-rocking-chair": "shaker-rocking-chair/gen_chair.py",
    "walnut-bookcase": "walnut-bookcase/gen_bookcase.py",
    "pecking-bird-automaton": "laser-automaton/gen_auto.py",
    "willow-creek-farm": "willow-creek-farm/gen_farm5.py",
    "architectural-loft-renovation": "grand-courtyard-residence/gen_residence.py",
}

# The app for generators whose script has no `app` line of its own.
APP_OF = {
    "shaker-rocking-chair": "woodworking",
    "walnut-bookcase": "woodworking",
    "pecking-bird-automaton": "cutting",
    "willow-creek-farm": "landscape",
    "architectural-loft-renovation": "interior",
}

# Studio photos are a Forms feature; other apps get the replay only.
PHOTO_APPS = {"forms"}


def generate(stem: str, work: Path) -> Path:
    gen = SOURCES / PAGES[stem]
    script = work / f"{stem}.txt"
    # Generators take the output path as their first argument and may read
    # files beside themselves, so run them from their own folder.
    subprocess.run(
        [sys.executable, str(gen), str(script)],
        cwd=gen.parent, check=True, capture_output=True, text=True,
    )
    text = script.read_text(encoding="utf-8")
    first = text.lstrip().splitlines()[0]
    if not first.startswith("app "):
        if stem not in APP_OF:
            raise SystemExit(f"{stem}: generator output doesn't start with an `app` line: {first!r}")
        script.write_text(f"app {APP_OF[stem]}\n" + text, encoding="utf-8")
    return script


def published_titles(stem: str):
    page = (ROOT / f"{stem}.html").read_text(encoding="utf-8")
    title = re.search(r"<title>(.*?)</title>", page, re.S)
    h1 = re.search(r"<h1>(.*?)</h1>", page, re.S)
    return (title.group(1) if title else None, h1.group(1) if h1 else None)


def retitle(stem: str, dest: Path):
    title, h1 = published_titles(stem)
    page = dest / f"{stem}.html"
    text = page.read_text(encoding="utf-8")
    if title:
        text = re.sub(r"<title>.*?</title>", f"<title>{title}</title>", text, count=1, flags=re.S)
    if h1:
        text = re.sub(r"<h1>.*?</h1>", f"<h1>{h1}</h1>", text, count=1, flags=re.S)
    page.write_text(text, encoding="utf-8")


def render(stem: str, script: Path, dest: Path, binary: Path, length: int):
    app = script.read_text(encoding="utf-8").lstrip().split()[1]
    cmd = [
        str(binary), "render", str(script), "--out", str(dest),
        "--export", "html", "--replay", "--length", str(length),
        "--replay-format", "mp4", "--size", "1280x720", "--no-answers",
    ]
    if app in PHOTO_APPS:
        cmd += ["--photo", "final"]
    started = time.time()
    out = subprocess.run(cmd, capture_output=True, text=True)
    (dest / "render.json").write_text(out.stdout, encoding="utf-8")
    (dest / "render.err").write_text(out.stderr, encoding="utf-8")
    took = time.time() - started
    if out.returncode != 0:
        print(f"  {stem}: render failed (exit {out.returncode}, {took:.0f}s); see {dest/'render.err'}")
        return False
    retitle(stem, dest)
    print(f"  {stem}: done in {took:.0f}s")
    return True


def publish(stem: str, staging: Path):
    src = staging / stem
    page = src / f"{stem}.html"
    if not page.exists():
        raise SystemExit(f"{stem}: nothing staged at {src}")
    shutil.copy2(page, ROOT / f"{stem}.html")
    for f in src.iterdir():
        if f.name.endswith("-data.js") or f.suffix == ".mp4":
            shutil.copy2(f, ROOT / "assets" / f.name)
        elif f.name.endswith("-replay-card.gif"):
            shutil.copy2(f, ROOT / "thumbnails" / f"{stem}-replay.gif")
            shutil.copy2(f, ROOT / "assets" / f.name)
        elif f.name == f"{stem}.png":
            shutil.copy2(f, ROOT / f.name)
    print(f"published {stem}; now run scripts/update-exports.py and check the cards")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="comma-separated page stems")
    ap.add_argument("--gen-only", action="store_true", help="only run the generators")
    ap.add_argument("--bin", default=str(ROOT.parent / "cadyam" / "target" / "release" / "cadyam"))
    ap.add_argument("--out", default=str(ROOT.parent / "cadyam-launch-staging"))
    ap.add_argument("--length", type=int, default=24)
    ap.add_argument("--publish", help="copy these staged stems into the gallery")
    a = ap.parse_args()
    staging = Path(a.out)
    if a.publish:
        for stem in a.publish.split(","):
            publish(stem.strip(), staging)
        return
    stems = a.only.split(",") if a.only else list(PAGES)
    for stem in stems:
        dest = staging / stem
        dest.mkdir(parents=True, exist_ok=True)
        try:
            script = generate(stem, dest)
        except subprocess.CalledProcessError as e:
            print(f"  {stem}: generator failed: {e.stderr.strip()[-300:]}")
            continue
        lines = sum(1 for _ in script.open(encoding="utf-8"))
        if a.gen_only:
            print(f"  {stem}: {lines} lines ({script.read_text(encoding='utf-8').split()[1]})")
            continue
        render(stem, script, dest, Path(a.bin), a.length)


if __name__ == "__main__":
    main()
