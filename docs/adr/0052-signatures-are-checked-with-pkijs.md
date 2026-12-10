---
public: false
---

# 0052: Digital signatures are checked on the device with PKI.js and WebCrypto

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** (#220, part 1)

## Context

People want to know who signed a PDF and whether it changed since (#220), and later to sign with their own .p12/.pfx ID. Checking a signature means finding each signature dictionary's `/ByteRange` and `/Contents` in the file, reading the CMS SignedData in `/Contents` and checking it against the bytes the range covers. Nothing may be sent, so there's no trust list, OCSP or CRL lookup.

Options for the CMS and certificate work:

- **PKI.js + asn1js** (PeculiarVentures, BSD-3-Clause): CMS, X.509, PKCS#12 and timestamps, with the maths done by the browser's own WebCrypto. No known advisories (npm audit, Snyk, Dec 2026); maintained (4.0.1, Oct 2026). Dynamic import keeps it out of the main bundle.
- **node-forge**: pure-JS crypto, so its own RSA and ASN.1 code, which had signature-verification bypasses in 2025–26 (CVE-2025-12816, CVE-2026-33894). Dual BSD/GPL licence.
- **pdf.js**: finds signature fields but doesn't verify them.

## Decision

We find signatures by reading the bytes (`core/pdfSignatures.ts`: a `/ByteRange` that starts at byte 0, fits the file and has a hex string in its gap) and check them with PKI.js in `import/pdfSignatures.ts`, loaded only when the check opens. We compare the signed bytes' digest with the signer's `messageDigest` ourselves, so a changed file is told apart from a bad signature, and then let PKI.js check the signature over the signed attributes. A signature whose range stops before the end of the file is "added to", not "changed". A time is "vouched for" only when an RFC 3161 timestamp in the signature checks out; otherwise it is the signer's clock. A self-made ID (issuer = subject) is said to prove only that its holder signed. We never claim an issuer is trusted.

## Consequences

- Works offline and sends nothing, so it can't tell a revoked or untrusted ID from a good one; the dialog says so and points to a full PDF reader.
- Signature dictionaries inside compressed object streams aren't found; writers don't put them there, since the byte range must point into the file.
- Part 2 (signing with a .p12/.pfx) reuses PKI.js for PKCS#12 and CMS, so no second crypto library comes in.
- The exported PDF never carries the original's signatures (the export rebuilds the file); the hidden-data report says so.
