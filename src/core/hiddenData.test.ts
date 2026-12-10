import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  GIVEN,
  REMOVED,
  earlierVersions,
  hasJavaScriptAction,
  extraItems,
  infoItems,
  pdfDate,
  photoItems,
  readPhotoDetails,
} from './hiddenData'

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, '../../tests/fixtures', name)))

describe('readPhotoDetails', () => {
  it('reads the camera, when and where a photo was taken, and its comment', () => {
    const details = readPhotoDetails(fixture('photo-gps.jpg'))
    expect(details?.camera).toBe('Pixel 9 Pro')
    expect(details?.taken).toBe('2026:05:01 14:03:22')
    expect(details?.location?.lat).toBeCloseTo(51.50128, 5)
    expect(details?.location?.lon).toBeCloseTo(-0.14189, 5)
    expect(details?.other).toEqual(['A comment'])
    expect(photoItems(details)).toEqual([
      { label: 'Camera', value: 'Pixel 9 Pro', after: REMOVED },
      { label: 'Taken', value: '2026-05-01 14:03:22', after: REMOVED },
      { label: 'Location', value: '51.50128, -0.14189', after: REMOVED },
      { label: 'A comment', value: '', after: REMOVED },
    ])
  })
  it('finds nothing in a photo without any, and reads only JPEGs', () => {
    expect(photoItems(readPhotoDetails(fixture('quad-landscape.jpg')))).toEqual([])
    expect(readPhotoDetails(fixture('quad-landscape.png'))).toBeNull()
  })
})

describe('earlierVersions', () => {
  const enc = (s: string) => new TextEncoder().encode(s)
  it('counts saved edits, not a linearized file’s own second end', () => {
    expect(earlierVersions(enc('%PDF-1.7\n...%%EOF\n'))).toBe(0)
    expect(earlierVersions(enc('%PDF-1.7\n...%%EOF\n...%%EOF\n...%%EOF'))).toBe(2)
    expect(earlierVersions(enc('%PDF-1.7\n<</Linearized 1>>...%%EOF\n...%%EOF\n'))).toBe(0)
    expect(earlierVersions(fixture('hidden.pdf'))).toBe(1)
    expect(earlierVersions(fixture('quad-3pages.pdf'))).toBe(0)
  })
})

describe('infoItems', () => {
  it('lists the fields people know, with what the export writes instead', () => {
    const items = infoItems({
      Title: 'Q3',
      Author: 'Jordan',
      Creator: 'Word',
      Producer: '  ',
      ModDate: "D:20260503101500+02'00'",
      IsLinearized: false,
      Custom: { Department: 'Finance', Client: 'Acme' },
    })
    expect(items).toEqual([
      { label: 'Title', value: 'Q3', after: GIVEN },
      { label: 'Author', value: 'Jordan', after: GIVEN },
      { label: 'Made with', value: 'Word', after: 'Collated' },
      {
        label: 'Last changed',
        value: '2026-05-03 10:15',
        after: 'The day you export, without the time',
      },
      { label: '2 more fields', value: 'Department, Client', after: REMOVED },
    ])
  })
  it('shows a date it can’t read as it is', () => {
    expect(pdfDate('yesterday')).toBe('yesterday')
    expect(pdfDate('D:2026')).toBe('2026-01-01')
  })
})

describe('extraItems', () => {
  it('lists only what was found', () => {
    expect(
      extraItems({
        xmp: false,
        comments: 0,
        formFields: 0,
        attachments: [],
        scripts: false,
        earlierVersions: 0,
      }),
    ).toEqual([])
    const items = extraItems({
      xmp: true,
      comments: 1,
      formFields: 2,
      attachments: ['figures.csv'],
      scripts: true,
      earlierVersions: 1,
    })
    expect(items.map((i) => [i.label, i.value])).toEqual([
      ['XMP metadata', ''],
      ['Comments and markups', '1 comment'],
      ['Form fields', '2 fields'],
      ['Attached files', 'figures.csv'],
      ['Scripts', 'JavaScript that runs in some viewers'],
      ['Earlier versions', '1 saved edit, keeping what it replaced'],
    ])
  })
})

describe('hasJavaScriptAction', () => {
  const bytes = (text: string) => new TextEncoder().encode(text)
  it('finds a script action, spaced or not', () => {
    expect(hasJavaScriptAction(bytes('<< /S /JavaScript /JS (app.alert(1)) >>'))).toBe(true)
    expect(hasJavaScriptAction(bytes('<</S/JavaScript/JS(x)>>'))).toBe(true)
    expect(hasJavaScriptAction(bytes('<< /S\n  /JavaScript >>'))).toBe(true)
    expect(hasJavaScriptAction(bytes('<< /S /J#61vaScript >>'))).toBe(true)
    expect(hasJavaScriptAction(bytes('<< /#53 /JavaScript >>'))).toBe(true)
  })
  it('ignores the word anywhere else', () => {
    expect(hasJavaScriptAction(bytes('<< /Names << /JavaScript 4 0 R >> >>'))).toBe(false)
    expect(hasJavaScriptAction(bytes('(about /JavaScript) Tj'))).toBe(false)
    expect(hasJavaScriptAction(bytes('<< /JS /JavaScript >>'))).toBe(false)
    expect(hasJavaScriptAction(bytes('<< /S /JavaScripts >>'))).toBe(false)
    expect(hasJavaScriptAction(bytes('<< /S /URI /URI (/JavaScript) >>'))).toBe(false)
  })
  it('finds the script in the fixture', () => {
    expect(hasJavaScriptAction(fixture('hidden.pdf'))).toBe(true)
  })
})
