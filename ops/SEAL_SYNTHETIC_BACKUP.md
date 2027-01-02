# Local synthetic backup envelope utility

Only for fictional TEST material. Does not connect to Cloudflare, obtain credentials, schedule backups, upload files, or inspect whether an input contains personal data. The required --synthetic-only flag is the operator's explicit attestation, not a classifier.

Requirements: trusted Python 3 and OpenSSL with CMS AES-256-GCM and RSA-OAEP; POSIX permissions; private output directory (mode 0700). The tool refuses existing destinations, wrong pinned recipient fingerprints, publicly accessible output directories, failed decryptions, unsupported/unauthenticated CMS, and inputs over the small rehearsal limits (15 MiB input, 16 MiB envelope). Output is staged privately and only published after successful operation. No production or large-database behavior is asserted.

## Rehearsal only

Run the self-contained test:
```sh
python3 ops/test_seal_synthetic_backup.py
```

Ten command cases passed in the local 2026-12-31 rehearsal, including exact SQL round trip and SQLite read-back, no overwrite, missing attestation, recipient mismatch, wrong key, tamper, truncation, non-authenticated CMS and non-private destination.

For an operator-owned fictional SQL fixture, obtain the intended recipient certificate fingerprint independently (e.g. the holder checks `openssl x509 -in recipient-cert.pem -noout -fingerprint -sha256` through an authorized channel). Use a private directory, never put private keys, plaintext or backups in GitHub or chat.

```sh
mkdir -m 700 private-backups
python3 ops/seal_synthetic_backup.py seal --synthetic-only \
  --input synthetic-fixture.sql --output private-backups/fixture.cms \
  --recipient-cert recipient-cert.pem --recipient-fingerprint "$VERIFIED_FINGERPRINT"
python3 ops/seal_synthetic_backup.py open --synthetic-only \
  --input private-backups/fixture.cms --output private-backups/restored.sql \
  --recipient-cert recipient-cert.pem --recipient-fingerprint "$VERIFIED_FINGERPRINT" \
  --private-key separately-held-key.pem
```

Encrypted private keys prompt locally via OpenSSL. Never pass a passphrase on the command line or in chat. Delete only disposable rehearsal plaintext/keys after the verification. The output is authenticated against corruption/tampering, but recipient-public-key encryption alone does not establish sender identity. An operational procedure needs approved independent key custody, private destination, retention, provenance/integrity records, restore isolation and tested recovery. No live data exported or operational backup configured.
