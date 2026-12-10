---
public: false
---

# 0041: The workspace counts what the page sends, from Resource Timing and the service worker

- **Status:** Accepted
- **Date:** 2026-12-10
- **PR:** #201's PR

## Context

The privacy claim ("your files stay on this device") is easy to say and hard to see. #201 asks the workspace to show it while people work: what the page has sent since the first file came in, kept honest while counting continues, so it has to split your files (none), the anonymous counts (peepless and Vercel Web Analytics) and Collated's own program files. It must never show 0 when something unknown was sent, and it must read nothing of the files.

No single browser API sees every request. In Chromium (checked with a test page):

- A PerformanceObserver on `resource` entries sees the page's fetches, its beacons and the scripts of the workers it starts, but not what a dedicated worker fetches inside itself, such as tesseract's language data.
- The service worker's `fetch` event sees all of those, the workers' own requests and beacons included, but only for pages and workers it controls. A page isn't controlled when there's no service worker (dev, some private modes) or before one has installed.

Measuring bodies (bytes out) would mean reading requests, which we don't want to do.

## Decision

`src/lib/sentLog.ts` listens to both sources from the time the app loads, and counts from the first file added or the first restored page. The service worker posts each request's address and method (`SENT_MESSAGE`, `sentReport` in sw/routes.ts) to the page that made it, or, for a worker's request, to every Collated window. Each request is classed by address and method alone. Requests to `/_mb/events` (exactly) or under `/_vercel/insights/` are counts. Same-origin GETs are Collated's own files. Anything else, another origin or any other method, is unknown. Resource Timing gives no method, so a beacon is taken as a POST and a page-side `fetch` or XHR as unknown (Collated makes none from the page itself); other entries (scripts, workers, fonts) are reads. The service worker keeps itself awake (`waitUntil`) until a report is posted, and never reports to a tab other than the one that asked, except for a worker's request. Each class shows the larger of the two sources' tallies, so a request both saw counts once. "Your files: 0 bytes" is shown only while nothing is unknown. Otherwise the badge and report give the number of unknown requests and where they went (origin and path, no query).

The report is a dialog (`SentDialog`), opened from **What this page has sent** in the More menu at every width and from a badge that replaces the privacy note in the workspace header at `xl`.

## Consequences

- The tallies are a lower bound when the two sources each see requests the other doesn't (max, not union). A Collated tab can also count a worker request from another Collated tab. Neither can turn an unknown request into 0 bytes: any unknown request either source sees shows.
- Start over resets the tallies, so the report is about the document on screen.
- When no service worker controls the page, the report says that what its workers fetch can't be seen.
- A service worker report is timed when it arrives, so one for a request made just before the first file can be counted.
- Collated's own files include ones answered from the offline cache, and the copy says they may come from this device.
- "0 bytes" rests on a same-origin GET carrying nothing of yours. That's true of this code, and the CSP (`connect-src 'self'`) keeps other origins out. A future feature that uploads, or that GETs with data in the address, must change `classify` in the same PR.
- verify step 63 checks the report after an export on a 1280px screen and a 390px phone, and that an unknown POST turns the badge to "1 unknown request".
- Revisit if browsers expose workers' resource entries to the page, which would make the service worker's reports unnecessary.
