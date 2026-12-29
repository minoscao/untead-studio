"""Archive the old v17 PDF tables only. Live SKU rates come exclusively from the admin catalogue."""
import json
import re
import sys
from pathlib import Path

from pypdf import PdfReader

source = Path(sys.argv[1])
page = PdfReader(source).pages[13].extract_text().split("Prices for 1,000 strips")[0]
prices = [[float(a), float(b)] for a, b in re.findall(r"A\$(\d+\.\d+)–(\d+\.\d+)", page)]
headings = [int(n.replace(",", "")) for n in re.findall(r"(\d+,\d+) (?:strips|boxes)", page)]
assert len(prices) == 14 and len(headings) == 9
web = [
    [[quantity, *pair] for quantity, pair in zip(quantities, pairs, strict=True)]
    for quantities, pairs in ((headings[:5], prices[:5]), (headings[:5], prices[5:10]), (headings[5:], prices[10:]))
]
result = dict(source=source.name, page=14, verifiedRows=len(prices),
              columns=["quantity", "lowAUD", "highAUD"],
              flatAndFolded=web[0], standingAndShaped=web[1], gift=web[2])
output = Path('tmp/review/historical-v17-rates.json')
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(result, indent=2), encoding='utf-8')
print(f"Archived historical rates from page 14 of {source.name}.")
