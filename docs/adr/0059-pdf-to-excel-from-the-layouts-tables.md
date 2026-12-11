---
public: false
---

# 0059: PDF to Excel from the layout's tables

- **Status:** Accepted
- **Date:** 2026-12-11
- **PR:** (this PR)

## Context

The second half of #221: a PDF's tables in Excel, where their figures can
be sorted and added up. ADR 0058 already reads each page's words with
pdf.js and finds tables in `core/pdfLayout.ts` for the Word export. People
mostly want this for statements, invoices and reports, where one table
often runs over several pages with its header row repeated.

## Decision

Reuse the Word export's reading and layout, then write the workbook
ourselves (`core/xlsx.ts`, on fflate; no spreadsheet library):

- Each table is a sheet. A table that ends one page and starts the next
  with the same number of columns is one table carried on: its sheet gets
  both, and a header row repeated at the top of the next page is dropped.
  Running headers and page numbers are already left out by the layout.
- Figures are numbers (`cellOf`): thousands commas, a currency sign, a
  minus or accounting brackets, and percentages, with a number format so
  they look as they did. Anything else stays text, including codes with a
  leading zero, more than 15 digits (Excel would round them) and dates
  (their order can't be told from the text alone).
- With no tables at all, one sheet holds every line, split into cells where
  the PDF set it in columns, so the export never comes back empty when
  there are words.
- Pictures are found but not drawn, so text inside a chart isn't read as a
  table.

## Consequences

- No new download and no new dependency; a workbook is a few small XML
  files.
- A table the layout misses (a single column, or one without gaps between
  its columns) comes out as lines; the copy says to check the figures.
- Excel isn't counted: the counter's ten actions are all in use.
