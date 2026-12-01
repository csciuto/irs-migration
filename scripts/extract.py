#!/usr/bin/env python3
"""Build data.js from the IRS SOI gross migration file (2023–2024).

    python3 scripts/extract.py [path/to/2324inmigall.csv]

With no path it downloads https://www.irs.gov/pub/irs-soi/2324inmigall.csv. Keeps every state and DC, one row
per state × AGI class (0 = all; from the 2024 returns) × age of primary filer (0 = all). Counts are copied unchanged; AGI stays in
thousands of dollars, 2024 (y2) values.
"""
import csv
import io
import json
import pathlib
import sys
import urllib.request

URL = "https://www.irs.gov/pub/irs-soi/2324inmigall.csv"
OUT = pathlib.Path(__file__).resolve().parent.parent / "data.js"
# our column: IRS column prefix + measure (n1 = returns, n2 = people, y2_agi = AGI on the 2024 returns (2023 tax year), $ thousands)
COLS = [
    ("in_returns", "inflow_n1"), ("in_people", "inflow_n2"), ("in_agi_k", "inflow_y2_agi"),
    ("out_returns", "outflow_n1"), ("out_people", "outflow_n2"), ("out_agi_k", "outflow_y2_agi"),
    ("stay_returns", "nonmig_n1"), ("stay_agi_k", "nonmig_y2_agi"),
    ("within_state_movers", "samest_n1"),
    ("stay_people", "nonmig_n2"), ("within_state_people", "samest_n2"), ("within_state_agi_k", "samest_y2_agi"),
]


def read(path):
    if path:
        return pathlib.Path(path).read_text(encoding="utf-8-sig")
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8-sig")


def rows(text):
    out = []
    for r in csv.DictReader(io.StringIO(text)):
        for age in range(7):
            out.append([r["state"], r["state_name"], int(r["agi_stub"]), age]
                       + [int(r[f"{src}_{age}"]) for _, src in COLS])
    out.sort(key=lambda x: (x[0], x[2], x[3]))
    return out


def main():
    data = rows(read(sys.argv[1] if len(sys.argv) > 1 else None))
    cols = ["state", "state_name", "agi_stub", "age"] + [c for c, _ in COLS]
    body = ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in data)
    OUT.write_text(
        "// IRS SOI U.S. Population Migration Data, 2023–2024, gross migration file (2324inmigall.csv).\n"
        "// Made by scripts/extract.py; don't edit by hand. AGI columns are from the 2024 returns (2023 tax year), in thousands of dollars.\n"
        f"const IRS_COLUMNS = {json.dumps(cols)};\n"
        f"const IRS_ROWS = [\n{body}\n];\n"
        "if (typeof module !== 'undefined') module.exports = { IRS_COLUMNS, IRS_ROWS };\n"
    )
    print(f"wrote {OUT.name}: {len(data)} rows")


if __name__ == "__main__":
    main()
