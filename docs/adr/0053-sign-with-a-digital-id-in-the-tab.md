---
public: false
---

# 0053: A digital ID signs in the tab, its key never extractable

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** (#220, part 2)

## Context

People want to sign the PDF they export with their own digital ID (#220), usually a .p12/.pfx file with a password. The ID is the most sensitive thing Collated would ever hold: whoever has the key can sign as that person. Nothing may be sent, and nothing about it may outlive the tab.

## Decision

`core/digitalId.ts` opens the .p12/.pfx on the main thread with PKI.js (ADR 0052; WebCrypto does the PBES2 decryption) and imports the private key into WebCrypto as **non-extractable, sign-only**. The file's bytes and the password are dropped once it opens; App keeps only the CryptoKey, the certificate chain and the names to show, in React state. It is never put in Settings, the history or IndexedDB. Start over, Remove ID and closing the tab forget it. At export, the CryptoKey is structured-cloned to the export worker, where `core/pdfSign.ts` signs each built PDF last: an incremental update (pdf-lib's `forIncrementalUpdate` + `commit`) adds an invisible signature field with a placeholder, then a CMS SignedData (adbe.pkcs7.detached, SHA-256, signed attributes contentType, signingTime and messageDigest, the file's certificates) fills it. Nothing before the update changes. A size limit counts the signature. Signing and a password don't combine (the update would have to be encrypted too); with an ID in use, the password isn't used.

## Consequences

- No one, Collated's own code included, can read the key back out; a bug or a bad dependency could still sign while the tab is open, but can't take the key away.
- PKCS#12 files encrypted with Triple DES or RC2 (older Windows and macOS exports) can't be opened, as WebCrypto has neither; the error says how to export again with AES. Adding them would mean our own cipher code.
- Signatures are invisible and carry the signer's clock, not a timestamp (that would mean sending a hash to a timestamp service; a later choice).
- The checker (ADR 0052) reads Collated's own signatures, and tests check them with poppler's pdfsig too.
