#!/usr/bin/env python3
"""Local-only synthetic backup envelope utility. No D1/network access."""
import argparse
import hashlib
import hmac
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile


def openssl(*args, capture=False):
    return subprocess.run(["openssl", *map(str, args)], check=True,
                          stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                          timeout=300).stdout


def regular_file(name):
    p = Path(name)
    if p.is_symlink() or not p.is_file() or p.stat().st_size == 0:
        raise ValueError("Input must be a nonempty regular file, not a symlink.")
    return p.resolve()


def verify_recipient(cert, expected):
    expected = expected.replace(":", "").lower()
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise ValueError("Expected certificate SHA-256 fingerprint must be 64 hex digits.")
    der = openssl("x509", "-in", cert, "-outform", "DER", capture=True)
    actual = hashlib.sha256(der).hexdigest()
    if not hmac.compare_digest(actual, expected):
        raise ValueError("Recipient certificate fingerprint mismatch; refusing operation.")


def verify_envelope(source):
    # This bounded, synthetic-only utility never releases non-authenticated CMS.
    if source.stat().st_size > 16 * 1024 * 1024:
        raise ValueError("Envelope exceeds the 16 MiB synthetic rehearsal limit.")
    meta = openssl("cms", "-cmsout", "-print", "-inform", "DER", "-in", source,
                   capture=True).decode("ascii", errors="replace")
    if not (re.search(r"^\s*contentType:.*authEnvelopedData", meta, re.M)
            and re.search(r"^\s*algorithm: aes-256-gcm\b", meta, re.M)
            and re.search(r"^\s*algorithm: rsaesOaep\b", meta, re.M)):
        raise ValueError("Expected authenticated AES-256-GCM/RSA-OAEP CMS envelope.")


def atomic_output(destination, action):
    # POSIX-only: stage privately and never publish an incomplete or failed result.
    if os.name != "posix":
        raise ValueError("This utility requires POSIX private-file permissions.")
    target = Path(destination)
    parent = target.parent.resolve(strict=True)
    if not parent.is_dir() or stat.S_IMODE(parent.stat().st_mode) & 0o077:
        raise ValueError("Output directory must be private (chmod 700), then retry.")
    target = parent / target.name
    if target.exists() or target.is_symlink():
        raise FileExistsError("Output already exists; refusing overwrite.")
    fd, name = tempfile.mkstemp(prefix=".maslul-sealed-", dir=parent)
    os.close(fd)
    tmp = Path(name)
    try:
        action(tmp)
        if tmp.stat().st_size == 0:
            raise ValueError("Empty result; refusing publication.")
        with tmp.open("rb") as f:
            os.fsync(f.fileno())
        os.chmod(tmp, 0o600)
        # Atomic, same-filesystem, no overwrite; link fails if target now exists.
        os.link(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["seal", "open"])
    parser.add_argument("--synthetic-only", action="store_true", required=True,
                        help="Attest that the input is fictional TEST material only.")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--recipient-cert", required=True)
    parser.add_argument("--recipient-fingerprint", required=True)
    parser.add_argument("--private-key", help="Only for open; encrypted PEM prompts locally.")
    args = parser.parse_args()
    os.umask(0o077)
    try:
        if not shutil.which("openssl"):
            raise ValueError("Trusted OpenSSL executable not installed.")
        source = regular_file(args.input)
        cert = regular_file(args.recipient_cert)
        verify_recipient(cert, args.recipient_fingerprint)
        if args.mode == "seal":
            if source.stat().st_size > 15 * 1024 * 1024:
                raise ValueError("Input exceeds the 15 MiB synthetic rehearsal limit.")
            if args.private_key:
                raise ValueError("Sealing must not receive a private key.")
            openssl("x509", "-in", cert, "-checkend", "0", "-noout")
            atomic_output(args.output, lambda tmp: openssl(
                "cms", "-encrypt", "-binary", "-aes-256-gcm", "-in", source,
                "-outform", "DER", "-out", tmp, "-recip", cert,
                "-keyopt", "rsa_padding_mode:oaep", "-keyopt", "rsa_oaep_md:sha256"))
        else:
            verify_envelope(source)
            if not args.private_key:
                raise ValueError("Opening requires the separately held recipient private key.")
            key = regular_file(args.private_key)
            if stat.S_IMODE(key.stat().st_mode) & 0o077:
                raise ValueError("Private key file must not be accessible to group/others.")
            atomic_output(args.output, lambda tmp: openssl(
                "cms", "-decrypt", "-binary", "-inform", "DER", "-in", source,
                "-recip", cert, "-inkey", key, "-out", tmp))
        print("SUCCESS: output written to private directory; synthetic-only local operation.")
    except (OSError, ValueError, subprocess.CalledProcessError,
            subprocess.TimeoutExpired) as exc:
        print(f"FAILED: {type(exc).__name__}: {exc}")
        raise SystemExit(1)


if __name__ == "__main__":
    main()
