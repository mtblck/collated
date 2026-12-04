# Contributing

Thanks for helping. Collated is small on purpose: it does one job in the browser, with no server, no cookies and nothing beyond anonymous daily counts of visits and a few things done in it. Changes that keep it that way are the easiest to accept.

## Before you start

- For anything bigger than a bug fix, open an issue first so we can agree on the approach.
- Files must never leave the device. Features that need a server, a CDN or a third-party script won't be merged. (Vercel's page-view script, served from Collated's own site, and the daily counts it passes to mattblack.space through peepless are the exceptions: see ADRs 0015 and 0036.)

## Working on it

```sh
npm install
npm run dev
```

Before opening a pull request:

```sh
npm run check     # prettier --check, eslint (strict, type-aware), changelog check, tsc, vitest
npm run build
npm run verify    # real browser; see README for setup
```

CI runs all of these, plus the poppler-rendered PDF tests.

## Conventions

- **Logic goes in `src/core`** as pure functions with unit tests. Components stay thin.
- **The preview and the PDF share `layoutPage`.** If you change placement, the raster tests in `src/core/pdf.test.ts` and the preview comparison in `scripts/verify.mjs` should still pass; add a case if you add a mode.
- **Accessibility is a requirement**: every control keyboard-operable and labelled, nothing conveyed by colour alone, AA contrast in both themes. `verify` runs axe.
- **Guard rails over comments**: if a config shape has broken once, add a check that fails the build.
- **Changelog**: if people using Collated will notice the change, add a line under **Unreleased** in `CHANGELOG.md`, under its heading (Added, Fixed, …), with the issue or PR number. If another pull request merged a line there first, rebase and keep both.
- Commit messages: imperative subject line; a body that says why, and how you checked it.

## Releasing

Every merge to `main` is deployed to collatedpdf.com straight away; a release
gives that state a version, a tag and release notes. Matt approves releases;
`.github/workflows/release.yml` makes them (ADR 0031).

1. Run `npm run release -- x.y.z` on a fresh branch from `main`. It moves the
   CHANGELOG's `[Unreleased]` entries under a new `## [x.y.z] - date` heading,
   updates the compare links at the foot, and sets `version` in `package.json`
   and `package-lock.json`. Open that as the release PR.
2. Merge it once Matt says go. On `main`, the workflow sees the version change,
   runs `npm run check` and the build, tags the merge commit `vx.y.z`, and
   makes the GitHub release from that version's CHANGELOG section.

Only a release PR should change `version`: any merge that does releases it.
Pushing a tag by hand still works (`git tag vx.y.z && git push origin vx.y.z`,
or GitHub's New release page): the workflow checks it matches `package.json`.
Versions follow [Semantic Versioning](https://semver.org/): a patch for fixes,
a minor version for new features, a major one for a change that breaks how
people already use Collated (a removed feature, saved work that won't restore).
