#!/usr/bin/env python3
"""Append or update one solar bill in bills.json.

The dashboard calls this through shell_command with a base64-encoded JSON payload:
  shell_command:
    zee_save_bill: "python3 /config/www/zee-energy-card/tools/save_bill.py '{{ payload }}'"
"""
import base64
import json
import os
import re
import sys
import tempfile
from datetime import date
from pathlib import Path

DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME = re.compile(r"^\d{2}:\d{2}$")
NUMERIC = ("units", "amount", "paid", "generation", "consumption",
           "selfConsumption", "export", "import", "previousReading", "presentReading")

def number(value):
    if value is None or value == "":
        return None
    n = float(value)
    if n < 0:
        raise ValueError("negative value")
    return round(n, 3)

def clean(entry):
    month = str(entry.get("month", "")).strip()[:24]
    if not month:
        raise ValueError("month is required")
    out = {"month": month}
    for key in ("start", "end"):
        value = str(entry.get(key, "")).strip()
        if not DATE.match(value):
            raise ValueError(f"{key} must be YYYY-MM-DD")
        date.fromisoformat(value)
        out[key] = value
    end_time = str(entry.get("endTime", "")).strip()
    if end_time:
        if not TIME.match(end_time):
            raise ValueError("endTime must be HH:MM")
        hours, minutes = (int(part) for part in end_time.split(":"))
        if hours > 23 or minutes > 59:
            raise ValueError("endTime must be a valid time")
    out["endTime"] = end_time or None
    for key in NUMERIC:
        out[key] = number(entry.get(key))
    out["paidDate"] = str(entry.get("paidDate", "")).strip()[:10] or None
    tariff = str(entry.get("tariff", "Unprotected")).strip()
    out["tariff"] = tariff if tariff in ("Unprotected", "Protected", "Lifeline") else "Unprotected"
    out["note"] = str(entry.get("note", "")).strip()[:200]
    return out

def main():
    if len(sys.argv) < 2:
        raise SystemExit("missing payload")
    payload = json.loads(base64.b64decode(sys.argv[1]).decode("utf-8"))
    entry = clean(payload)
    path = Path(os.environ.get("ZEE_BILLS_PATH", Path(__file__).resolve().parents[1] / "data" / "bills.json"))
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
    else:
        data = {
            "version": 1,
            "system": {
                "inverter": "GoodWe ES Uniq 8 kW Hybrid",
                "battery": "GoodWe Lynx A G3, 5.12 kWh",
                "pvKwp": 4.68,
                "cost": 1100000,
                "tariff": "HAZECO A-1 Residential",
                "taxUplift": 0.22,
                "currency": "PKR",
                "solarStart": "",
            },
            "bills": [],
            "preSolar": [],
        }
    bills = [b for b in data.get("bills", []) if b.get("month") != entry["month"]]
    bills.append(entry)
    bills.sort(key=lambda b: (b.get("end") or "", b.get("month") or ""))
    data["bills"] = bills
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".bills-", suffix=".json", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

if __name__ == "__main__":
    main()
