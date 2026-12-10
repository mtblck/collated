---
public: true
order: 15
---

# Is it safe to upload PDFs?

_Checked December 2026._

Most free PDF sites are safe enough for a menu or a flyer. For a passport, a payslip, a contract or a medical letter, it's worth knowing what uploading means, what has gone wrong before, and how to choose a tool.

## What happens when you upload a PDF

When a site converts, merges or compresses your file "online", your browser sends the whole file to that company's servers. The work happens there, and a copy stays on the server for a while so you can download the result. Well-run services delete it on a timer: iLovePDF [keeps files for a maximum of 2 hours](https://www.ilovepdf.com/help/faq), and Smallpdf [deletes them one hour after the conversion](https://smallpdf.com/jpg-to-pdf). While the file is there, it is only as safe as that company's storage, staff and suppliers, and you have to take its word for when it's gone.

## When it has gone wrong

- **Files left open to anyone.** In July 2024, Cybernews researchers found that two related online PDF tools, PDF Pro and Help PDF, had left their cloud storage open, exposing about 89,000 files people had uploaded, including passports, driving licences, certificates and contracts. The researchers said they had no reply from the operator, and the files were still exposed when they published. Sources: [Cybernews](https://cybernews.com/security/online-pdf-maker-leaks-user-documents/), [TechRadar](https://www.techradar.com/pro/security/two-top-pdf-tools-have-been-found-leaking-user-documents-and-data-online).
- **Converters that hand back malware.** In March 2025, the FBI's Denver field office warned that criminals run free online document converters, such as sites that turn a .doc into a PDF or join JPGs into one PDF, to load malware onto people's computers, which can lead to ransomware. The tools can also scrape the files you upload for personal details, bank and cryptocurrency information, email addresses and passwords. Sources: [FBI Denver](https://www.fbi.gov/contact-us/field-offices/denver/news/fbi-denver-warns-of-online-file-converter-scam), [Security Affairs](https://securityaffairs.com/175764/cyber-crime/malicious-free-online-document-converters.html), [Malwarebytes](https://www.malwarebytes.com/blog/news/2025/03/warning-over-free-online-file-converters-that-actually-install-malware).

Neither problem needs a careless user: in the first, people used the site as intended; in the second, the site looked like any other converter.

## How to choose a tool

- **Does the file leave your device?** A tool that works in your browser or as an installed app never needs to send it. If it uploads, assume a copy exists somewhere for a while.
- **Can you check?** Your browser's developer tools show every request a page makes. A tool that says it doesn't upload should hold up when you look. [Check it yourself](check-it-yourself.md) shows how, with Collated as the example.
- **Who runs it?** Look for a name, a country and a way to reach a person. A converter with none, or one you found through an ad, is the kind the FBI warned about.
- **What does it say about deletion?** A clear, specific time ("one hour", "two hours") is better than "promptly" or nothing.
- **Does what you download match what you asked for?** A PDF should download as a `.pdf`. Be wary of any converter that gives you a program, an `.exe`, a ZIP you didn't ask for, or asks you to install an extension.
- **Is the source open?** Open-source code can be read by anyone, so claims about it can be checked.

## How Collated handles your files

Collated does all its work in your browser. Your files are read and written on your device and never uploaded, and its security policy lets the page talk only to its own site. You need no account, and once it's loaded it works offline. **What this page has sent**, in the **More** menu, keeps a running tally of every request the page makes from the moment you add your first page: 0 bytes of your files. The code is [open source](https://github.com/mtblck/collated).

It also helps with what goes inside the file: [blacked-out areas are removed, not covered](privacy-and-security.md#what-goes-into-the-pdf), **Check for hidden text** finds words still hiding under black boxes, and **What's hidden in your files** lists what your files carry besides what shows, such as a photo's location. See [Privacy and security](privacy-and-security.md) for the detail, and [Collated and the upload sites](compare.md) for how it compares.
