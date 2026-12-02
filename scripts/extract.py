#!/usr/bin/env python3
"""Build data.js from the IRS SOI gross migration files, 2019–2020 through 2023–2024.

    python3 scripts/extract.py [folder with the CSVs]

With no folder it downloads https://www.irs.gov/pub/irs-soi/{1920,2021,2122,2223,2324}inmigall.csv. Keeps every
state and DC, one row per state × AGI class (0 = all) × age of primary filer (0 = all). For each yearly file
(named by its first year) it keeps the first-year size, moves in and moves out, in returns, people and AGI. Counts
are copied unchanged; AGI stays in thousands of dollars, from each file's second-year returns (y2).
"""
import csv
import io
import json
import pathlib
import sys
import urllib.request

FILES = {2019: "1920", 2020: "2021", 2021: "2122", 2022: "2223", 2023: "2324"}
URL = "https://www.irs.gov/pub/irs-soi/{}inmigall.csv"
OUT = pathlib.Path(__file__).resolve().parent.parent / "data.js"
# IRS measure suffix: n1 = returns, n2 = people, y2_agi = AGI on the second-year returns ($ thousands)
MEASURES = [("returns", "n1"), ("people", "n2"), ("agi_k", "y2_agi")]
# base = first-year size: stayed (nonmig) + moved within the state (samest) + moved out (outflow)
FIELDS = [(f"base_{m}", [f"nonmig_{s}", f"samest_{s}", f"outflow_{s}"]) for m, s in MEASURES] \
    + [(f"in_{m}", [f"inflow_{s}"]) for m, s in MEASURES] + [(f"out_{m}", [f"outflow_{s}"]) for m, s in MEASURES]


def read(folder, code):
    if folder:
        return (pathlib.Path(folder) / f"{code}inmigall.csv").read_text(encoding="utf-8-sig")
    req = urllib.request.Request(URL.format(code), headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8-sig")


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else None
    rows, names = {}, {}
    for year, code in FILES.items():
        for r in csv.DictReader(io.StringIO(read(folder, code))):
            names[r["state"]] = r["state_name"]
            for age in range(7):
                key = (r["state"], int(r["agi_stub"]), age)
                rows.setdefault(key, []).extend(sum(int(r[f"{c}_{age}"]) for c in src) for _, src in FIELDS)
    width = len(FIELDS) * len(FILES)
    assert all(len(v) == width for v in rows.values()), "a state, band or age is missing from a file"
    cols = ["state", "state_name", "agi_stub", "age"] + [f"{f}_{y}" for y in FILES for f, _ in FIELDS]
    body = ",\n".join(json.dumps([k[0], names[k[0]], k[1], k[2]] + v, ensure_ascii=False, separators=(",", ":"))
                      for k, v in sorted(rows.items()))
    OUT.write_text(
        "// IRS SOI U.S. Population Migration Data, gross migration files 2019–2020 through 2023–2024 (*inmigall.csv).\n"
        "// Made by scripts/extract.py; don't edit by hand. Columns end in the file's first year. base = first-year size;\n"
        "// AGI (agi_k) is from the second-year returns, in thousands of dollars.\n"
        f"const IRS_YEARS = {json.dumps(list(FILES))};\n"
        f"const IRS_COLUMNS = {json.dumps(cols)};\n"
        f"const IRS_ROWS = [\n{body}\n];\n"
        "if (typeof module !== 'undefined') module.exports = { IRS_YEARS, IRS_COLUMNS, IRS_ROWS };\n"
    )
    print(f"wrote {OUT.name}: {len(rows)} rows, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
