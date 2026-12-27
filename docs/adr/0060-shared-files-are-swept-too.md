---
public: false
---

# 0060: Shared files are swept like task-page drops, and Start over empties the inbox

- **Status:** Accepted
- **Date:** 2026-12-27
- **PR:** <https://github.com/mtblck/collated/pull/260>

## Context

Files shared to Collated from another app wait in the `collated-share-inbox`
cache until the app takes them (ADR 0007). Task-page drops in the same cache
carry when they went in and are swept after ten minutes (ADR 0039), but shared
files carried no time and were never swept. If the tab closed before the app
took them, or reading one failed partway, they stayed on the device for good,
and Start over didn't touch them.

## Decision

The service worker stamps shared files with `X-Collated-At` too, and the app's
`sweepInbox` (lib/incoming.ts) deletes any share or drop older than ten minutes
when it starts; an older shared file with no time is swept at once.
`takeShared` deletes what it took even if reading one fails. Start over deletes
the whole inbox cache.

## Consequences

Nothing shared to Collated outlives ten minutes unless the app is taking it.
A share or drop on its way in another tab at the moment of Start over is lost;
that tab says it found nothing to add.
