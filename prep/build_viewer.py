"""Build standalone index.html using the npm 3dmol@2.5.5 package directory."""
import argparse
from html import escape
import hashlib
import json
import base64
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("library", type=Path, help="Path to installed 3dmol@2.5.5")
parser.add_argument("--cdn-output", type=Path, help="Also emit a connected preview that loads 3Dmol.js from jsDelivr")
args = parser.parse_args()
lib = args.library
if json.loads((lib / "package.json").read_text())["version"] != "2.5.5":
    raise ValueError("Expected 3dmol@2.5.5")
dataset = json.loads((ROOT / "prep/contacts.json").read_text())
manifest = json.loads((ROOT / "prep/manifest.json").read_text())
src = ROOT / "src"
structures = json.loads((src / "structures.json").read_text("utf-8"))
for code, config in structures.items():
    entry = dataset["structures"][code]
    pdb = (ROOT / f"prep/structures/{code}.pdb").read_bytes()
    if hashlib.sha256(pdb).hexdigest() != entry["preparedSha256"]:
        raise ValueError(f"{code}: coordinates do not match contacts")
    config["experiment"] = manifest[code]["experiment"]
    config.update(pdb=pdb.decode("ascii"), contacts=entry["contacts"], closestExcluded=entry["closestExcluded"])
    image = src / "previews" / f"{code}.webp"
    if image.exists():
        config["preview"] = "data:image/webp;base64," + base64.b64encode(image.read_bytes()).decode()

def atom_label(atom):
    return escape(f"{atom['chain']} {atom['name']} {atom['number']}{atom['insertion']} {atom['atom']}")


# Keep a readable offline view even when JavaScript or WebGL cannot start.
preview_cards = []
for code, config in structures.items():
    rows = []
    for contact in config["contacts"]:
        a, b = (contact[key] for key in ("residueAtom", "targetAtom"))
        rows.append(f"<li>{atom_label(a)} → {atom_label(b)} · {contact['distanceAngstrom']:.3f} Å</li>")
    preview = f'<img src="{config["preview"]}" alt="{code}">' if "preview" in config else ""
    preview_cards.append(f"<details><summary>{code} · {escape(config['name'])} ({len(rows)})</summary>"
                         f"{preview}<ol>{''.join(rows)}</ol></details>")
payload = {"structures":structures,"cutoff":dataset["cutoffAngstrom"]}
html = (src / "viewer.html").read_text("utf-8")
story_points = json.loads((src / "previews/1EMA-points.json").read_text("utf-8"))
assert len(story_points) >= 3 and len(story_points) % 2 == 1, "Expected an odd number of story frames"
story_sheet_count = (len(story_points) + 8) // 9
for key, value in {
    "__ENGLISH__": (src / "en.json").read_text("utf-8"),
    "__LOCALE__": (src / "locale.js").read_text("utf-8"),
    "__MIT_LICENSE__": (ROOT / "LICENSE").read_text("utf-8"),
    "__STATIC_PREVIEWS__": "\n".join(preview_cards),
    "__CSS__": (src / "viewer.css").read_text("utf-8"),
    "__DATA__": json.dumps(payload,separators=(",",":")),
    "__LICENSE__": (lib / "LICENSE").read_text("utf-8"),
    "__GALLERY__": (src / "gallery.js").read_text("utf-8"),
    "__MOTION__": (src / "motion.js").read_text("utf-8"),
    "__STORY__": (src / "story.js").read_text("utf-8"),
    "__GFP_COVER__": "data:image/webp;base64," + base64.b64encode((src / "previews/1EMA-cover.webp").read_bytes()).decode(),
    "__STORY_MEDIA__": json.dumps({
        "sheets": ["data:image/webp;base64," + base64.b64encode(
            (src / f"previews/1EMA-sequence-{part}.webp").read_bytes()).decode() for part in range(story_sheet_count)],
        "points": story_points,
    }, separators=(",", ":")),
    "__APP__": (src / "viewer.js").read_text("utf-8"),
    "__INTERACTIONS__": (src / "interactions.js").read_text("utf-8"),
    "__STAGE_TOOLS__": (src / "stage-tools.js").read_text("utf-8"),
    "__INSTRUMENTS__": (src / "instruments.js").read_text("utf-8"),
}.items():
    html = html.replace(key, value)
library = (lib / "build/3Dmol-min.js").read_bytes()
offline = html.replace("__SCRIPT_ORIGIN__", "").replace("__LIBRARY_TAG__", "<script>" + library.decode("utf-8") + "</script>")
(ROOT / "index.html").write_bytes(offline.encode("utf-8"))
if args.cdn_output:
    integrity = base64.b64encode(hashlib.sha384(library).digest()).decode("ascii")
    cdn = "https://cdn.jsdelivr.net"
    tag = (f'<script src="{cdn}/npm/3dmol@2.5.5/build/3Dmol-min.js" '
           f'integrity="sha384-{integrity}" crossorigin="anonymous"></script>')
    connected = html.replace("__SCRIPT_ORIGIN__", " " + cdn).replace("__LIBRARY_TAG__", tag)
    args.cdn_output.write_bytes(connected.encode("utf-8"))
