"""Rebuild the three viewer-ready PDB files from the bundled RCSB snapshots."""
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SPECS = {
    "1M17": ("A", "5b020cd186307d657de80611793554b074f6936a3443d33f81d9b1a58004962e"),
    "1EMA": ("A", "f1b9fdc2b871cc41f21f645a21b4948ce12d79b29197256330b108c9b503b088"),
    "1BRS": ("AD", "0076aae54252706a8c8c02f7b1e71ce2394b0e928b413590b4ac12aade9e8f6c"),
}
CHAIN_COLUMNS = {
    "HELIX": (19, 31), "SHEET": (21, 32), "LINK": (21, 51),
    "MODRES": (16,), "TER": (21,),
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def prepare(entry, chains, expected_hash):
    source = (ROOT / "raw" / f"{entry}.pdb").read_bytes()
    if digest(source) != expected_hash:
        raise ValueError(f"{entry}: raw file differs from the verified RCSB snapshot")
    lines = source.decode("ascii").splitlines()
    header = next(line for line in lines if line.startswith("HEADER"))
    resolution = re.search(r"^REMARK   2 RESOLUTION\.\s+([\d.]+) ANGSTROMS\.", source.decode("ascii"), re.M)
    if header[62:66] != entry or not resolution:
        raise ValueError(f"{entry}: missing or inconsistent crystallographic metadata")
    method = next(line[10:].strip() for line in lines if line.startswith("EXPDTA"))
    organisms = [line.split("ORGANISM_SCIENTIFIC:", 1)[1].strip().rstrip(";").capitalize()
                 for line in lines if line.startswith("SOURCE") and "ORGANISM_SCIENTIFIC:" in line]
    kept = {}
    counts = Counter()
    chain_counts = Counter()
    raw_chains = set()
    for line in lines:
        if not line.startswith(("ATOM  ", "HETATM")):
            continue
        chain = line[21]
        raw_chains.add(chain)
        counts["input"] += 1
        if chain not in chains:
            counts["other_chain"] += 1
        elif line[17:20] == "HOH":
            counts["water_in_selected_chains"] += 1
        elif line[16] == "B":
            # All alternatives in the pinned inputs are equal-occupancy A/B pairs.
            counts["alternate_B"] += 1
        else:
            serial = int(line[6:11])
            kept[serial] = line[:16] + " " + line[17:]
            chain_counts[chain] += 1

    output = []
    for line in lines:
        kind = line[:6].strip()
        if kind in ("ATOM", "HETATM"):
            serial = int(line[6:11])
            if serial in kept:
                output.append(kept[serial])
        elif kind in CHAIN_COLUMNS:
            if all(line[i] in chains for i in CHAIN_COLUMNS[kind]):
                output.append(line)
        elif kind == "CONECT":
            ids = [int(field) for i in range(6, len(line), 5)
                   if (field := line[i:i + 5].strip())]
            neighbors = [n for n in ids[1:] if n in kept]
            if ids[0] in kept and neighbors:
                output.append("CONECT" + "".join(f"{n:5}" for n in [ids[0], *neighbors]))
        elif kind in ("HEADER", "TITLE"):
            output.append(line)
    data = ("\n".join(output + ["END", ""])).encode("ascii")
    (ROOT / "structures" / f"{entry}.pdb").write_bytes(data)
    return {
        "source_url": f"https://files.rcsb.org/download/{entry}.pdb",
        "experiment": {"method": method, "resolution_angstrom": float(resolution.group(1)),
                       "organisms": list(dict.fromkeys(organisms))},
        "raw_sha256": expected_hash, "prepared_sha256": digest(data),
        "raw_chains": sorted(raw_chains), "atoms_by_prepared_chain": dict(chain_counts),
        "raw_coordinate_records": counts["input"], "removed_other_chain": counts["other_chain"],
        "removed_selected_chain_water": counts["water_in_selected_chains"],
        "removed_duplicate_conformer": counts["alternate_B"], "retained_atoms": len(kept),
    }


if __name__ == "__main__":
    (ROOT / "structures").mkdir(exist_ok=True)
    report = {entry: prepare(entry, *spec) for entry, spec in SPECS.items()}
    (ROOT / "manifest.json").write_bytes((json.dumps(report, indent=2) + "\n").encode())
    for entry, row in report.items():
        print(entry, row["raw_coordinate_records"], "->", row["retained_atoms"],
              row["atoms_by_prepared_chain"])
