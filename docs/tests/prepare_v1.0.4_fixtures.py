"""Prepare native FIT inputs for the targeted v1.0.4 host replay."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(sys.argv[1]) / "tools"))
from fit_parser import decode, VERSION
assert VERSION == "1.1.0"
fixtures = []
for path in sorted(map(Path, sys.argv[3:])):
    records = decode(path)["records"]
    t0 = records[0]["timestamp"]
    fixtures.append({"name": path.name, "rows": [[r["timestamp"] - t0, r.get("enhanced_altitude_m", r.get("altitude_m")), r.get("heart_rate_bpm")] for r in records]})
Path(sys.argv[2]).write_text(json.dumps(fixtures, allow_nan=False))
