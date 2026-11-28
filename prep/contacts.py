"""Build contact lists from the prepared structures using exact PDB precision."""
from dataclasses import asdict, dataclass
from decimal import Decimal
from hashlib import sha256
import json
from math import sqrt
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CUTOFF_SQUARED = 5000 ** 2  # PDB coordinates are in thousandths of an angstrom.


@dataclass(frozen=True)
class Residue:
    chain: str
    name: str
    number: int
    insertion: str = ""


@dataclass(frozen=True)
class Atom:
    serial: int
    name: str
    residue: Residue
    x: int
    y: int
    z: int

    def reference(self):
        return {**asdict(self.residue), "atom": self.name, "serial": self.serial}


def read_atoms(data):
    atoms = []
    for line in data.decode("ascii").splitlines():
        if not line.startswith(("ATOM  ", "HETATM")) or line[76:78].strip() in {"H", "D", "T"}:
            continue
        residue = Residue(line[21], line[17:20].strip(), int(line[22:26]), line[26].strip())
        coordinates = [int(Decimal(line[i:i + 8]) * 1000) for i in (30, 38, 46)]
        atoms.append(Atom(int(line[6:11]), line[12:16].strip(), residue, *coordinates))
    return atoms


def closest_by_residue(candidates, targets):
    best = {}
    for a in candidates:
        for b in targets:
            squared = (a.x - b.x)**2 + (a.y - b.y)**2 + (a.z - b.z)**2
            key = (squared, a.serial, b.serial)
            prior = best.get(a.residue)
            if prior is None or key < prior[0]:
                best[a.residue] = (key, a, b)
    return [
        {"residueAtom": a.reference(), "targetAtom": b.reference(),
         "distanceAngstrom": sqrt(key[0]) / 1000, "squaredMilliAngstrom": key[0]}
        for key, a, b in best.values()
    ]


def analyze(entry, expected_hash):
    data = (ROOT / "structures" / f"{entry}.pdb").read_bytes()
    if sha256(data).hexdigest() != expected_hash:
        raise ValueError(f"{entry}: prepared input differs from manifest")
    atoms = read_atoms(data)
    if entry == "1BRS":
        a = [atom for atom in atoms if atom.residue.chain == "A"]
        d = [atom for atom in atoms if atom.residue.chain == "D"]
        rows = closest_by_residue(a, d) + closest_by_residue(d, a)
    else:
        target = {"1M17": Residue("A", "AQ4", 999), "1EMA": Residue("A", "CRO", 66)}[entry]
        rows = closest_by_residue([a for a in atoms if a.residue != target],
                                  [a for a in atoms if a.residue == target])
    contacts = [r for r in rows if r["squaredMilliAngstrom"] <= CUTOFF_SQUARED]
    outside = [r for r in rows if r["squaredMilliAngstrom"] > CUTOFF_SQUARED]
    return {"preparedSha256": expected_hash, "candidateResidues": len(rows), "contacts": contacts,
            "closestExcluded": min(outside, key=lambda r: r["squaredMilliAngstrom"])}


if __name__ == "__main__":
    manifest = json.loads((ROOT / "manifest.json").read_text())
    result = {entry: analyze(entry, manifest[entry]["prepared_sha256"])
              for entry in ("1M17", "1EMA", "1BRS")}
    payload = {"cutoffAngstrom": 5, "inclusive": True, "structures": result}
    (ROOT / "contacts.json").write_bytes((json.dumps(payload, indent=2) + "\n").encode())
    for entry, row in result.items():
        print(entry, len(row["contacts"]), "/", row["candidateResidues"])
