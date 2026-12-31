#!/usr/bin/env python3
"""Offline OpenSSL CMS / SQLite restore rehearsal. No network or live D1."""
import hashlib
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile


def openssl(*args, ok=True):
    result = subprocess.run(["openssl", *map(str, args)], capture_output=True,
                            check=False, timeout=90)
    if (result.returncode == 0) != ok:
        raise RuntimeError("Unexpected OpenSSL exit status: " +
                           result.stderr.decode(errors="replace"))
    return result


def snapshot(db):
    return (
        db.execute("SELECT * FROM synthetic_participants ORDER BY id").fetchall(),
        db.execute("SELECT * FROM synthetic_events ORDER BY id").fetchall(),
        db.execute("SELECT * FROM synthetic_results ORDER BY event_id, participant_id").fetchall(),
    )


def main():
    if not shutil.which("openssl"):
        raise SystemExit("Install OpenSSL from a trusted distribution before running.")
    os.umask(0o077)
    checks = []

    def check(condition, title):
        if not condition:
            raise AssertionError(title)
        checks.append(title)
        print("PASS:", title)

    with tempfile.TemporaryDirectory(prefix="maslul-offline-drill-") as td:
        root = Path(td)
        sender, recipient, wrong = (root / n for n in ("sender", "recipient", "wrong"))
        for directory in (sender, recipient, wrong):
            directory.mkdir(mode=0o700)
        for directory in (recipient, wrong):
            # Ephemeral test keys ONLY. No production key or data is accessed.
            openssl("req", "-x509", "-newkey", "rsa:3072", "-nodes",
                    "-keyout", directory / "key.pem", "-out", directory / "cert.pem",
                    "-subj", "/CN=Synthetic Offline Drill", "-days", "1")
        cert = sender / "cert.pem"
        shutil.copyfile(recipient / "cert.pem", cert)
        check(sorted(p.name for p in sender.iterdir()) == ["cert.pem"],
              "Only public recipient certificate copied to sender folder")
        sql = sender / "synthetic.sql"
        with sqlite3.connect(root / "fixture.db") as db:
            db.executescript("""
            PRAGMA foreign_keys=ON;
            CREATE TABLE synthetic_participants(id INTEGER PRIMARY KEY, alias TEXT NOT NULL);
            CREATE TABLE synthetic_events(id INTEGER PRIMARY KEY, title TEXT NOT NULL);
            CREATE TABLE synthetic_results(event_id INTEGER REFERENCES synthetic_events(id),
                participant_id INTEGER REFERENCES synthetic_participants(id), score INTEGER NOT NULL,
                PRIMARY KEY(event_id, participant_id));
            INSERT INTO synthetic_participants VALUES(1,'DEMO-001'),(2,'DEMO-002');
            INSERT INTO synthetic_events VALUES(1,'DEMO-EVENT');
            INSERT INTO synthetic_results VALUES(1,1,85),(1,2,91);
            """)
            expected = snapshot(db)
            sql.write_text("\n".join(db.iterdump()) + "\n", encoding="utf-8")
        digest = hashlib.sha256(sql.read_bytes()).digest()
        encrypted = root / "synthetic.sql.cms"
        openssl("cms", "-encrypt", "-binary", "-aes-256-gcm", "-in", sql,
                "-outform", "DER", "-out", encrypted, cert)
        meta = openssl("cms", "-cmsout", "-print", "-inform", "DER", "-in", encrypted).stdout
        check(b"authEnvelopedData" in meta and b"aes-256-gcm" in meta,
              "CMS authenticated encryption uses AES-256-GCM")
        sql.unlink()
        (root / "fixture.db").unlink()

        def decrypt(source, dest, keydir, ok=True):
            openssl("cms", "-decrypt", "-binary", "-inform", "DER", "-in", source,
                    "-recip", keydir / "cert.pem", "-inkey", keydir / "key.pem",
                    "-out", dest, ok=ok)

        restored = recipient / "restored.sql"
        decrypt(encrypted, restored, recipient)
        check(hashlib.sha256(restored.read_bytes()).digest() == digest,
              "Decrypted SQL exactly matches original SHA-256")
        with sqlite3.connect(root / "restored.db") as db:
            db.executescript(restored.read_text(encoding="utf-8"))
            check(snapshot(db) == expected, "All synthetic rows restored")
            check(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)],
                  "SQLite integrity check")
            check(db.execute("PRAGMA foreign_key_check").fetchall() == [],
                  "SQLite foreign key check")
        decrypt(encrypted, wrong / "wrong.sql", wrong, ok=False)
        check(True, "Wrong private key rejected")
        tampered = root / "tampered.cms"
        data = bytearray(encrypted.read_bytes())
        # Alter the authentication tag near the end of the DER CMS envelope.
        data[-8] ^= 1
        tampered.write_bytes(data)
        decrypt(tampered, recipient / "tampered.sql", recipient, ok=False)
        check(True, "Tampered envelope rejected (never import failed output)")
        truncated = root / "truncated.cms"
        truncated.write_bytes(encrypted.read_bytes()[:-24])
        decrypt(truncated, recipient / "truncated.sql", recipient, ok=False)
        check(True, "Truncated envelope rejected (never import failed output)")
    print(f"{len(checks)}/{len(checks)} checks passed; synthetic offline rehearsal only.")


if __name__ == "__main__":
    main()
