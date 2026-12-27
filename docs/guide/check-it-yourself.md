---
public: true
order: 10
---

# Check it yourself

Collated says your files never leave your device. You don't have to take our word for it: here are three ways to check, each in about a minute, with nothing to install.

## Watch what the page sends

Collated keeps its own tally as you work: choose **What this page has sent** in the **More** menu (on a wide screen, the **Your files sent** badge at the top right). It counts the requests the page makes from the moment you add your first page, in three kinds: your files (0 bytes), anonymous counts, and Collated's own files as it loads them. If it ever sees a request it doesn't recognise, it says so and names where it went instead of showing 0 bytes. It reads only each request's address, never what's in it.

That tally is Collated's own word, though. Your browser's developer tools list every request a page makes, independently of it.

1. On a computer, open [Collated](/) in Chrome, Edge or Firefox and press **F12** (on a Mac, **Option-Command-I**). In Safari, first turn on **Show features for web developers** in **Settings › Advanced**, then press **Option-Command-I**.
2. Choose the **Network** tab, and tick **Preserve log** (in Firefox, **Persist Logs** in its settings menu).
3. Add a few files, arrange them and choose **Export**.

Every request in the list goes to collatedpdf.com itself. None of them carries your files: you'll see the page's own code and fonts, the code that reads PDFs, HEIC photos or TIFF scans when you first add one, and a few tiny requests to `/_mb/events` and `/_vercel/insights/`. Those are the counts described in [what we count, and why](../privacy.md#what-we-count-and-why). Choose one to see what it sends: `/_mb/events` sends the kind of page, the site you came from and whether it's a new visit, or the name of something done, such as `exported` (and `human` once you tap or scroll); `/_vercel/insights/` sends the page's address and the site you came from. None of them holds anything from your files.

## Read the page's security policy

The site tells your browser what the page may connect to, in a header called `Content-Security-Policy`. Your browser enforces it, so the page can't connect to any other site, even by mistake.

1. In the **Network** tab, reload the page and choose the first request (collatedpdf.com).
2. Under **Response Headers**, find `content-security-policy`.

The parts that matter:

- `connect-src 'self'`: the page may only fetch from collatedpdf.com, never another site.
- `form-action 'none'`: it may not submit a form anywhere.
- `script-src 'self' 'wasm-unsafe-eval'`: it runs only its own code, never a script from another site. `'wasm-unsafe-eval'` lets it run its own WebAssembly code, such as the HEIC photo decoder.
- `frame-ancestors 'none'`: no other site can put Collated inside its own page.

Both counters are at collatedpdf.com's own address (the host answers `/_vercel/insights/` itself and passes `/_mb/events` on to the counter on mattblack.space), so the policy needs no exception for them.

## Turn off the internet

Collated keeps working with no connection once it has loaded, because the work happens on your device.

1. Open Collated, and wait a few seconds for it to finish loading.
2. Turn on airplane mode, or turn off Wi-Fi and unplug any cable.
3. Reload the page. Add files, arrange them and export.

It all still works. HEIC photos, TIFF scans, text recognition and Auto-rotate work offline too once you've used them online once, because their files are kept on your device the first time.

## Read the code

Collated is open source, so anyone can read exactly what it does with your files. These are the places to start:

- [src/core/pdf.ts](https://github.com/mtblck/collated/blob/main/src/core/pdf.ts) builds the PDF, in a worker on your device.
- [src/export/exportPdf.ts](https://github.com/mtblck/collated/blob/main/src/export/exportPdf.ts) hands your pages to that worker and gives you the file.
- [src/lib/track.ts](https://github.com/mtblck/collated/blob/main/src/lib/track.ts) counts what is done in Collated, and [public/analytics.js](https://github.com/mtblck/collated/blob/main/public/analytics.js) loads Vercel's page-view script; nothing else counts anything.
- [vercel.json](https://github.com/mtblck/collated/blob/main/vercel.json) sets the security policy above.

Every change to Collated runs an automated browser test that fails if any page or worker makes a request to another site.

If something you see doesn't match this page, please [open an issue](https://github.com/mtblck/collated/issues).
