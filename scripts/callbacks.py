"""Rebuild the synthetic callback log using the pinned contest shipment IDs."""
import csv
import hashlib
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

source = Path(sys.argv[1])
assert hashlib.sha256(source.read_bytes()).hexdigest() == "e36b47be75ba9384c4f289753d9b31daa949ffcf823e5a4809be90283b7cdf88"
# Minutes to answer by supplier. None means no answer during a two-hour watch.
# These are scenarios, not observations about the real world.
patterns = {
    "SUP-0002": [15, 30, 57, 14, 27, None, 11, 20, 13, 33, 14, 18, 12, 8, 25, 24],
    "SUP-0003": [48, 17, None, 21, 40, 52, 61, None, 37, 30, None, 19, 36, 42, 8, 67],
    "SUP-0004": [7, 19, 51, 43, 27, None, 30, 28, 22, 50, 31, 12, 22, 43, 11, 8],
    "SUP-0005": [10, 37, None, 28, 45, 70, None, 12, 26, 13, 31, 47, 8, 20, 33, 11],
}
with source.open(newline="") as handle:
    history = sorted((r for r in csv.DictReader(handle)
                      if r["DeliveryDate"] and r["DeliveryDate"] < "2026-12-11"
                      and r["ShipDate"][:10] >= "2026-11-20"),
                     key=lambda r: (r["ShipDate"], r["ID"]))
with source.with_name("suppliers.csv").open(newline="") as handle:
    names = {r["ID"]: r["Name"] for r in csv.DictReader(handle)}
events = []
for supplier, times in patterns.items():
    # Spread the follow-ups over the shipping days rather than one batch.
    days = {row["ShipDate"][:10]: row for row in history if row["SupplierId"] == supplier}
    selected = list(days.values())[-len(times):]
    assert len(selected) == len(times)
    for row, delay in zip(selected, times):
        start = datetime.fromisoformat(row["ShipDate"]) + timedelta(minutes=15)
        events.append(dict(supplier=supplier, name=names[supplier], shipment=row["ID"], requested=start.isoformat(),
                           replied=None if delay is None else (start+timedelta(minutes=delay)).isoformat()))
Path("data/callbacks.json").write_text(json.dumps(events, indent=2)+"\n")
print("Generated", len(events), "synthetic callbacks")
