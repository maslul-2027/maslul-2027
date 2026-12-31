#!/usr/bin/env python3
"""Disposable test for seal_synthetic_backup.py; fixture data only."""
from pathlib import Path
import hashlib
import os
import sqlite3
import subprocess
import sys
import tempfile

TOOL = Path(__file__).with_name("seal_synthetic_backup.py")

def main():
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="maslul-seal-test-") as d:
        root = Path(d)
        cert = root / "cert.pem"
        key = root / "key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:3072","-nodes",
                        "-keyout",str(key),"-out",str(cert),"-subj","/CN=Synthetic fixture",
                        "-days","1"], check=True, capture_output=True)
        der = subprocess.check_output(["openssl","x509","-in",str(cert),"-outform","DER"])
        fingerprint = hashlib.sha256(der).hexdigest()
        a = root / "fixture.sql"
        a.write_text("CREATE TABLE qa(id INTEGER PRIMARY KEY, value TEXT); INSERT INTO qa VALUES(1,'FAKE');\n")
        b = root / "fixture.cms"
        c = root / "restored.sql"
        count = 0
        def call(mode, source, output, fp=fingerprint, ok=True, attested=True, key_path=key):
            nonlocal count
            cmd = [sys.executable,str(TOOL),mode,"--input",str(source),"--output",str(output),
                   "--recipient-cert",str(cert),"--recipient-fingerprint",fp]
            if attested: cmd.append("--synthetic-only")
            if mode == "open": cmd += ["--private-key",str(key_path)]
            r = subprocess.run(cmd,capture_output=True)
            assert (r.returncode == 0) == ok, r.stdout.decode() + r.stderr.decode()
            count += 1
        call("seal", a, b)
        assert b.is_file() and b.stat().st_mode & 0o077 == 0
        call("open", b, c)
        assert a.read_bytes() == c.read_bytes()
        with sqlite3.connect(":memory:") as db:
            db.executescript(c.read_text())
            assert db.execute("SELECT * FROM qa").fetchall() == [(1,"FAKE")]
        call("seal", a, b, ok=False)
        bad = root / "bad.cms"
        call("seal", a, bad, fp="0"*64, ok=False)
        assert not bad.exists()
        call("seal", a, bad, attested=False, ok=False)
        assert not bad.exists()
        tampered = root / "tampered.cms"
        data = bytearray(b.read_bytes()); data[-8] ^= 1; tampered.write_bytes(data)
        call("open", tampered, root/"tampered.sql", ok=False)
        assert not (root/"tampered.sql").exists()
        truncated = root / "truncated.cms"; truncated.write_bytes(b.read_bytes()[:-24])
        call("open", truncated, root/"truncated.sql", ok=False)
        assert not (root/"truncated.sql").exists()
        wrong_key = root / "wrongkey.pem"; wrong_cert = root / "wrongcert.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:3072","-nodes",
                        "-keyout",str(wrong_key),"-out",str(wrong_cert),"-subj","/CN=Wrong fixture",
                        "-days","1"],check=True,capture_output=True)
        call("open", b, root/"wrong.sql", ok=False, key_path=wrong_key)
        assert not (root/"wrong.sql").exists()
        unauth = root/"unauth.cms"
        subprocess.run(["openssl","cms","-encrypt","-binary","-aes-256-cbc","-in",str(a),
                        "-outform","DER","-out",str(unauth),str(cert)],check=True,capture_output=True)
        call("open", unauth, root/"unauth.sql", ok=False)
        assert not (root/"unauth.sql").exists()
        public_dir = root / "public"; public_dir.mkdir(); public_dir.chmod(0o755)
        call("seal", a, public_dir/"result.cms", ok=False)
        assert not (public_dir/"result.cms").exists()
        print(f"{count}/{count} command cases passed, including exact restored SQL and SQLite readback.")

if __name__=="__main__":
    main()
