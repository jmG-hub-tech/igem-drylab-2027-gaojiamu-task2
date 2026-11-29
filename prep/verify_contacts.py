"""Independent cross-check from raw PDB snapshots, with an optional SciPy backend."""
import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def verify(entry, produced, use_scipy=False):
    lines = (ROOT / "raw" / f"{entry}.pdb").read_text("ascii").splitlines()
    groups = defaultdict(list)
    positions = {}
    refs = {}
    for line in lines:
        if line[:6].strip() not in ("ATOM", "HETATM"):
            continue
        chain, residue = line[21], line[17:20].strip()
        if chain not in ("AD" if entry == "1BRS" else "A") or residue == "HOH":
            continue
        if line[16] not in " A" or line[76:78].strip() in ("H", "D", "T"):
            continue
        serial = int(line[6:11])
        rid = (chain, residue, int(line[22:26]), line[26].strip())
        groups[rid].append(serial)
        positions[serial] = tuple(float(line[i:i+8]) for i in (30, 38, 46))
        refs[serial] = dict(zip(("chain", "name", "number", "insertion"), rid))
        refs[serial].update(atom=line[12:16].strip(), serial=serial)

    if entry == "1BRS":
        targets = {chain: [s for rid, ids in groups.items() if rid[0] != chain for s in ids]
                   for chain in ("A", "D")}
    else:
        key = ("A", "CRO", 66, "") if entry == "1EMA" else ("A", "AQ4", 999, "")
        targets = {"A": groups.pop(key)}

    if use_scipy:
        from scipy.spatial import cKDTree
        trees = {chain: cKDTree([positions[s] for s in ids]) for chain, ids in targets.items()}
    accepted, excluded = {}, []
    for rid, ids in groups.items():
        other = targets[rid[0]]
        if use_scipy:
            tree = trees[rid[0]]
            xyz = [positions[s] for s in ids]
            distance = float(min(tree.query(xyz)[0]))
            nearby = tree.query_ball_point(xyz, distance + 1e-10)
            pair = min((s, other[j]) for s, hits in zip(ids, nearby) for j in hits)
        else:
            # PDB coordinates have three decimal places. Resolve equal squared
            # distances by atom serial, independently of the production code.
            squared, a, b = min((round(math.dist(positions[a], positions[b])**2 * 1_000_000), a, b)
                                for a in ids for b in other)
            distance, pair = math.sqrt(squared) / 1000, (a, b)
        if distance <= 5 + 1e-12:
            accepted[rid] = (distance, pair)
        else:
            excluded.append((distance, pair))

    def check_row(row, expected):
        distance, (a, b) = expected
        assert row["residueAtom"] == refs[a] and row["targetAtom"] == refs[b], (entry, a, b)
        assert abs(row["distanceAngstrom"] - distance) < 1e-10
        assert row["squaredMilliAngstrom"] == round(distance**2 * 1_000_000)

    assert produced["candidateResidues"] == len(groups)
    counts = Counter(rid[0] for rid in accepted)
    for row in produced["contacts"]:
        a = row["residueAtom"]
        rid = tuple(a[k] for k in ("chain", "name", "number", "insertion"))
        check_row(row, accepted.pop(rid))
    assert not accepted
    check_row(produced["closestExcluded"], min(excluded))
    print(entry, dict(counts), "all memberships, pairs, distances and first excluded verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scipy", action="store_true", help="Use SciPy's k-d tree")
    args = parser.parse_args()
    data = json.loads((ROOT / "contacts.json").read_text())
    assert data["cutoffAngstrom"] == 5 and data["inclusive"] is True
    for entry in ("1M17", "1EMA", "1BRS"):
        verify(entry, data["structures"][entry], args.scipy)
