"""Build standalone index.html using the npm 3dmol@2.5.5 package directory."""
import argparse
import hashlib
import json
import base64
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("library", type=Path, help="Path to installed 3dmol@2.5.5")
lib = parser.parse_args().library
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
payload = {"structures":structures,"cutoff":dataset["cutoffAngstrom"]}
html = (src / "viewer.html").read_text("utf-8")
for key, value in {
    "__ENGLISH__": (src / "en.json").read_text("utf-8"),
    "__LOCALE__": (src / "locale.js").read_text("utf-8"),
    "__MIT_LICENSE__": (ROOT / "LICENSE").read_text("utf-8"),
    "__CSS__": (src / "viewer.css").read_text("utf-8"),
    "__DATA__": json.dumps(payload,separators=(",",":")),
    "__LICENSE__": (lib / "LICENSE").read_text("utf-8"),
    "__LIBRARY__": (lib / "build/3Dmol-min.js").read_text("utf-8"),
    "__APP__": (src / "viewer.js").read_text("utf-8"),
    "__INTERACTIONS__": (src / "interactions.js").read_text("utf-8"),
    "__INSTRUMENTS__": (src / "instruments.js").read_text("utf-8"),
}.items():
    html = html.replace(key, value)
(ROOT / "index.html").write_bytes(html.encode("utf-8"))
