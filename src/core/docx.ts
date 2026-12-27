import { strToU8, zipSync, type Zippable } from 'fflate'
import { ZIP_TIME } from './zipTime'
import type { Block, LayoutDocument, Span } from './pdfLayout'

/**
 * A Word document (.docx, Office Open XML) from a laid-out PDF (#221, ADR
 * 0058): headings, paragraphs with bold and italic, bulleted and numbered
 * lists, tables and pictures, a page break where each PDF page ended, on the
 * first page's paper and margins. Written here, a few kilobytes of XML in a
 * ZIP, rather than with a library. Pure.
 */

export interface DocxPicture {
  bytes: Uint8Array
  type: 'png' | 'jpeg'
}

/** Text that can go in XML: escaped, without characters XML 1.0 can't hold. */
export const xmlText = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex -- removing exactly those characters
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** Points to twentieths of a point (Word's page units). */
const twips = (pt: number) => String(Math.round(pt * 20))
/** Points to English Metric Units (pictures). */
const emu = (pt: number) => String(Math.round(pt * 12700))
/** Font size in half points. */
const halfPoints = (pt: number) => String(Math.max(2, Math.round(pt * 2)))

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

const run = (span: Span, size?: number) => {
  const props = [
    span.bold ? '<w:b/>' : '',
    span.italic ? '<w:i/>' : '',
    size ? `<w:sz w:val="${halfPoints(size)}"/>` : '',
  ].join('')
  // Tabs (between a line's columns) are their own element.
  return span.text
    .split('\t')
    .map(
      (part, i) =>
        `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${i > 0 ? '<w:tab/>' : ''}${
          part ? `<w:t xml:space="preserve">${xmlText(part)}</w:t>` : ''
        }</w:r>`,
    )
    .join('')
}

const paragraph = (props: string, body: string) =>
  `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${body}</w:p>`

const STYLE_IDS = { h1: 'Heading1', h2: 'Heading2', h3: 'Heading3' } as const

/** The XML for one block; `pictures` gives each picture's relationship id. */
const blockXml = (
  block: Block,
  bodySize: number,
  pictureRel: (id: string) => { rel: string; n: number } | undefined,
  textWidth: number,
  textHeight: number,
): string => {
  if (block.kind === 'paragraph') {
    const style = block.style === 'normal' ? '' : `<w:pStyle w:val="${STYLE_IDS[block.style]}"/>`
    // Body text in the document's own size; a paragraph set apart by size keeps it.
    const size =
      block.style === 'normal' && Math.abs(block.size - bodySize) > 1 ? block.size : undefined
    return paragraph(style, block.spans.map((s) => run(s, size)).join(''))
  }
  if (block.kind === 'item') {
    return paragraph(
      `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${String(block.list)}"/></w:numPr>`,
      block.spans.map((s) => run(s)).join(''),
    )
  }
  if (block.kind === 'table') {
    const widths = block.widths.map((w) => Math.round(w * textWidth * 20))
    const grid = widths.map((w) => `<w:gridCol w:w="${String(w)}"/>`).join('')
    const rows = block.rows
      .map(
        (row) =>
          `<w:tr>${row
            .map(
              (cell, k) =>
                `<w:tc><w:tcPr><w:tcW w:w="${String(widths[k] ?? 0)}" w:type="dxa"/></w:tcPr>${paragraph(
                  '',
                  cell ? run({ text: cell, bold: false, italic: false }) : '',
                )}</w:tc>`,
            )
            .join('')}</w:tr>`,
      )
      .join('')
    // An empty paragraph after it, so the next text doesn't touch its border.
    return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl><w:p/>`
  }
  const pic = pictureRel(block.id)
  if (!pic) return ''
  // No wider or taller than the page's text area.
  const scale = Math.min(1, textWidth / block.width, textHeight / block.height)
  const cx = emu(block.width * scale)
  const cy = emu(block.height * scale)
  const n = String(pic.n)
  return paragraph(
    '',
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${pic.rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
  )
}

const styles = (bodySize: number) => {
  const heading = (id: string, name: string, size: number) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${String(Number(id.slice(-1)) - 1)}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${halfPoints(size)}"/></w:rPr></w:style>`
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="${halfPoints(bodySize)}"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading('Heading1', 'heading 1', bodySize * 1.6)}${heading('Heading2', 'heading 2', bodySize * 1.3)}${heading('Heading3', 'heading 3', bodySize * 1.1)}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tblBorders><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`
}

/** One numbering per list, each numbered list starting where the PDF's did. */
const numbering = (lists: ReadonlyMap<number, { ordered: boolean; start: number }>) => {
  const level = ({ ordered, start }: { ordered: boolean; start: number }) =>
    ordered
      ? `<w:lvl w:ilvl="0"><w:start w:val="${String(start)}"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>`
      : '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>'
  const abstract = [...lists]
    .map(
      ([id, list]) =>
        `<w:abstractNum w:abstractNumId="${String(id)}"><w:multiLevelType w:val="singleLevel"/>${level(list)}</w:abstractNum>`,
    )
    .join('')
  const nums = [...lists.keys()]
    .map((id) => `<w:num w:numId="${String(id)}"><w:abstractNumId w:val="${String(id)}"/></w:num>`)
    .join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering ${W}>${abstract}${nums}</w:numbering>`
}

/** The .docx file for `layout`, with `pictures` by their id; `title` goes in its properties. */
export const buildDocx = (
  layout: LayoutDocument,
  pictures: ReadonlyMap<string, DocxPicture>,
  title = '',
): Uint8Array => {
  const { paper, margins, bodySize } = layout
  const textWidth = Math.max(72, paper.width - margins.left - margins.right)
  const textHeight = Math.max(72, paper.height - margins.top - margins.bottom)
  const lists = new Map<number, { ordered: boolean; start: number }>()
  const used = new Map<string, { rel: string; n: number; file: string }>()
  const pictureRel = (id: string) => {
    const found = used.get(id)
    if (found) return found
    const picture = pictures.get(id)
    if (!picture) return undefined
    const n = used.size + 1
    const made = {
      rel: `rIdPic${String(n)}`,
      n,
      file: `image${String(n)}.${picture.type === 'png' ? 'png' : 'jpeg'}`,
    }
    used.set(id, made)
    return made
  }
  const body: string[] = []
  layout.pages.forEach((blocks, p) => {
    if (p > 0) body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
    for (const block of blocks) {
      if (block.kind === 'item' && !lists.has(block.list))
        lists.set(block.list, { ordered: block.ordered, start: block.start })
      body.push(blockXml(block, bodySize, pictureRel, textWidth, textHeight))
    }
  })
  const section = `<w:sectPr><w:pgSz w:w="${twips(paper.width)}" w:h="${twips(paper.height)}"${
    paper.width > paper.height ? ' w:orient="landscape"' : ''
  }/><w:pgMar w:top="${twips(margins.top)}" w:right="${twips(margins.right)}" w:bottom="${twips(margins.bottom)}" w:left="${twips(margins.left)}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W} ${R} xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body.join('')}${section}</w:body></w:document>`
  const relationships = (entries: string) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries}</Relationships>`
  const documentRels = relationships(
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      (lists.size
        ? '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>'
        : '') +
      [...used.values()]
        .map(
          (u) =>
            `<Relationship Id="${u.rel}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${u.file}"/>`,
        )
        .join(''),
  )
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${
    lists.size
      ? '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
      : ''
  }<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(title)}</dc:title><dc:creator>Collated</dc:creator></cp:coreProperties>`
  const files: Zippable = {
    '[Content_Types].xml': strToU8(types),
    '_rels/.rels': strToU8(
      relationships(
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>',
      ),
    ),
    'docProps/core.xml': strToU8(core),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(styles(bodySize)),
    'word/_rels/document.xml.rels': strToU8(documentRels),
  }
  if (lists.size) files['word/numbering.xml'] = strToU8(numbering(lists))
  for (const [id, u] of used) {
    const picture = pictures.get(id)
    // Pictures are compressed already: stored as they are.
    if (picture) files[`word/media/${u.file}`] = [picture.bytes, { level: 0 }]
  }
  return zipSync(files, { mtime: ZIP_TIME })
}
