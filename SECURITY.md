# Security policy

## Reporting a vulnerability

Please don't report security problems in public issues or pull requests.

Report them privately through [GitHub's vulnerability reporting](https://github.com/mtblck/collated/security/advisories/new). Include what you found, how to reproduce it, and what an attacker could do with it. Collated has one maintainer, who will reply as soon as they can, keep you updated, and credit you in the advisory unless you'd rather not be.

Collated runs entirely in the browser, so the things that matter most are anything that could send a file or its contents off the device, get around the Content Security Policy in `vercel.json`, or leave something behind that black-outs, Start over or Discard should have removed.

## Supported versions

Only the site as it is now, [collatedpdf.com](https://collatedpdf.com/), which is deployed from `main`. Fixes land there and in the next release.
