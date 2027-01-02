#!/usr/bin/env python3
"""Run a limited, disposable data-only recovery rehearsal. No live inputs.

This is NOT a general database exporter, anonymizer, or an app-ready backup.
It creates its own fake records and keys, uses the current D1 migration,
and accepts no user-provided file, database, connection, or destination.
"""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "cloudflare/free-shared-test/migrations/0001_init.sql"
SEAL = ROOT / "ops/seal_synthetic_backup.py"
CANARY = "FICTIONAL_EXCLUDED_7f02"
# Only these fields are allowed in this narrow rehearsal. No arbitrary JSON.
FIELDS = {
    "Courses": ("id",),
    "Soldiers": ("id", "course_id"),
    "FitnessTests": ("id", "course_id", "soldier_id", "test_date", "weighted_score"),
    "MaslulFitnessTests": ("id", "course_id", "soldier_id", "test_date", "duration", "score"),
}
RECORDS = [
    ("Courses", {"id": "fake-course"}),
    ("Soldiers", {"id": "fake-soldier", "course_id": "fake-course"}),
    ("FitnessTests", {"id": "fake-regular", "course_id": "fake-course",
                      "soldier_id": "fake-soldier", "test_date": "2026-01-01",
                      "weighted_score": 82}),
    ("MaslulFitnessTests", {"id": "fake-route", "course_id": "fake-course",
                            "soldier_id": "fake-soldier", "test_date": "2026-01-02",
                            "duration": "12:34", "score": 90}),
]


def main():
    if len(sys.argv) != 1:
        raise SystemExit("This isolated fixture accepts no arguments.")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="maslul-data-only-") as tmp:
        root = Path(tmp)
        src = sqlite3.connect(":memory:")
        src.executescript(MIGRATION.read_text())
        # Deliberately place fake exclusion markers inside both ordinary JSON
        # and dedicated auth/intake stores.
        for tbl, obj in RECORDS:
            raw = dict(obj, full_name=CANARY, personal_number=CANARY,
                       notes=CANARY, created_by=CANARY, extra={"token": CANARY})
            src.execute("INSERT INTO rows(tbl,id,json) VALUES(?,?,?)",
                        (tbl, obj["id"], json.dumps(raw)))
        src.execute("INSERT INTO rows(tbl,id,json) VALUES(?,?,?)",
                    ("UnknownFutureTable", "fake-excluded", json.dumps({"id": CANARY})))
        src.execute("INSERT INTO users(id,email_h,email,name,status,access_h,totp_box,created_at) VALUES(?,?,?,?,?,?,?,?)",
                    ("fake-user", CANARY, CANARY, CANARY, "active", CANARY, CANARY, 1))
        src.execute("INSERT INTO sessions(h,user_id,csrf,created,last) VALUES(?,?,?,?,?)",
                    (CANARY, "fake-user", CANARY, 1, 1))
        src.execute("INSERT INTO intake(id,token_hash,course_id,department_id,team_id,state,expires_at,created_at,created_by,payload_box) VALUES(?,?,?,?,?,?,?,?,?,?)",
                    ("fake-intake", CANARY, "fake-course", "fake-dept", "fake-team", "pending", 2, 1, "fake-user", CANARY))
        src.commit()
        before = list(src.iterdump())
        assert CANARY in "\n".join(before)
        # Only generated fixtures are projected, with no untrusted input.
        projected = []
        for tbl, raw in src.execute("SELECT tbl,json FROM rows ORDER BY ord"):
            if tbl not in FIELDS:
                continue
            row = json.loads(raw)
            selected = {key: row[key] for key in FIELDS[tbl]}
            assert all(type(value) in (str, int) for value in selected.values())
            projected.append((tbl, selected))
        assert projected == RECORDS
        package = root / "projected.json"
        package.write_text(json.dumps(projected, ensure_ascii=False))
        assert CANARY not in package.read_text()

        cert, key = root / "cert.pem", root / "key.pem"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:3072", "-nodes",
                        "-keyout", str(key), "-out", str(cert), "-subj", "/CN=Disposable fixture",
                        "-days", "1"], check=True, capture_output=True)
        fp = hashlib.sha256(subprocess.check_output(
            ["openssl", "x509", "-in", str(cert), "-outform", "DER"])).hexdigest()
        sealed, opened = root / "projected.cms", root / "opened.json"
        for mode, input_path, output_path in (("seal", package, sealed), ("open", sealed, opened)):
            cmd = [sys.executable, str(SEAL), mode, "--synthetic-only", "--input", str(input_path),
                   "--output", str(output_path), "--recipient-cert", str(cert),
                   "--recipient-fingerprint", fp]
            if mode == "open":
                cmd += ["--private-key", str(key)]
            subprocess.run(cmd, check=True, capture_output=True)
        assert sealed.stat().st_mode & 0o077 == 0
        assert sealed.read_bytes() != package.read_bytes()
        assert opened.read_bytes() == package.read_bytes()

        # Partial data-only recovery. Auth and other service tables are absent,
        # not recreated from the source. This is deliberately NOT the app schema.
        dst = sqlite3.connect(":memory:")
        dst.execute("CREATE TABLE recovered(tbl TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY(tbl,id))")
        for tbl, obj in json.loads(opened.read_text()):
            dst.execute("INSERT INTO recovered VALUES(?,?,?)", (tbl, obj["id"], json.dumps(obj)))
        restored = [(tbl, json.loads(raw)) for tbl, raw in
                    dst.execute("SELECT tbl,json FROM recovered ORDER BY rowid")]
        assert restored == RECORDS
        assert dst.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall() == [("recovered",)]
        assert CANARY not in "\n".join(dst.iterdump())
        assert list(src.iterdump()) == before
        assert dst.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        src.close()
        dst.close()
        print("PASS: 4 synthetic projected rows exactly restored, excluded markers absent, source unchanged.")
        print("LIMIT: partial data-only fixture; not live export or app-ready recovery.")


if __name__ == "__main__":
    main()
