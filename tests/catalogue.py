"""Optional: python tests/catalogue.py <path to Untead-v17-EN.pdf> (requires pypdf)."""
import json
import re
import subprocess
import sys
from pathlib import Path

from pypdf import PdfReader

source = Path(sys.argv[1])
page = PdfReader(source).pages[13].extract_text().split("Prices for 1,000 strips")[0]
prices = [[float(a), float(b)] for a, b in re.findall(r"A\$(\d+\.\d+)–(\d+\.\d+)", page)]
headings = [int(n.replace(",", "")) for n in re.findall(r"(\d+,\d+) (?:strips|boxes)", page)]
assert len(prices) == 14 and len(headings) == 9
get_tiers = "import {tiers} from './src/data.js';console.log(JSON.stringify(tiers))"
web = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", get_tiers]))
assert [row[1:] for group in web for row in group] == prices
assert [row[0] for group in web for row in group] == headings[:5] * 2 + headings[5:]
result = dict(source=source.name, page=14, verifiedRows=len(prices),
              columns=["quantity", "lowAUD", "highAUD"],
              flatAndFolded=web[0], standingAndShaped=web[1], gift=web[2])
output = Path('tmp/review/price-check.json')
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(result, indent=2), encoding='utf-8')
print(f"Verified all 14 rates and quantity tiers against page 14 of {source.name}.")
