import type { ReactNode } from 'react'
import type { SheetLayout } from '../core/geometry'
import { NOTE_ICON } from '../core/comments'
import { FIELD_GREY, FIELD_STROKE, STAMP_STROKE, type PlacedMark } from '../core/marks'
import type { Quad } from '../core/perspective'
import { NUMBER_GREY, type NumberMark } from '../core/pageNumbers'
import { WATERMARK_FONT, type WatermarkMark } from '../core/watermark'
import { cx } from './cx'

const pct = (part: number, whole: number) => `${(part / whole) * 100}%`

/**
 * A page drawn from the same layout the PDF export uses, so the preview is the
 * output: the image is centred on the printable area, rotated with CSS (both
 * are clockwise in y-down space) and clipped to the margins.
 *
 * The sheet is fitted to its box with container-query units, so it keeps the
 * page's exact aspect whatever padding the box has. A combined page (#76)
 * draws each picture the same way, clipped to its cell.
 */
export const PagePreview = ({
  sheet,
  thumbUrls,
  showMargins = false,
  selected = false,
  margins = [],
  covers = [],
  marks = [],
  watermark = null,
  className,
  children,
}: {
  sheet: SheetLayout
  /** One per picture, in `sheet.pictures` order. */
  thumbUrls: readonly string[]
  /**
   * What's blacked out on each picture (#77), as fractions of what it shows
   * (core/redact.ts `redactionShapes`), in `sheet.pictures` order.
   */
  covers?: readonly (readonly Quad[])[]
  showMargins?: boolean
  /** Rings the sheet itself: the page, not its card, is what's selected. */
  selected?: boolean
  /** Page numbers, header, footer and Bates numbers (#212), placed exactly as the export places them. */
  margins?: readonly NumberMark[]
  /** Signatures (#111), text and stamps (#112), placed exactly as the export places them (core/marks.ts). */
  marks?: readonly PlacedMark[]
  /** The watermark (#78), placed exactly as the export places it. */
  watermark?: WatermarkMark | null
  className?: string
  /** Drawn last, over the page itself (the sign editor's handles), sized to the page. */
  children?: ReactNode
}) => {
  const { page, content } = sheet
  const single = sheet.pictures.length === 1
  const guide = (rect: { x: number }) =>
    showMargins &&
    rect.x > 0 &&
    'outline outline-1 outline-offset-0 outline-[#9a8f84]/40 outline-dashed'
  return (
    <div
      className={cx('flex h-full w-full items-center justify-center', className)}
      style={{ containerType: 'size' }}
    >
      <div
        className={cx(
          'sheet relative transition-[outline-color]',
          selected ? 'outline-2 outline-offset-4 outline-accent' : 'outline-transparent',
        )}
        style={{
          // As wide as the box allows, or as the box's height at the page's aspect.
          width: `min(100cqw, ${String(page.width / page.height)} * 100cqh)`,
          aspectRatio: `${page.width} / ${page.height}`,
          containerType: 'size',
        }}
      >
        {/* On a combined page the margins get their own guide; the cells
            only clip. */}
        {!single && showMargins && (
          <div
            data-margin-guide
            aria-hidden="true"
            className={cx('pointer-events-none absolute', guide(content))}
            style={{
              left: pct(content.x, page.width),
              top: pct(content.y, page.height),
              width: pct(content.width, page.width),
              height: pct(content.height, page.height),
            }}
          />
        )}
        {sheet.pictures.map(({ content: cell, image }, i) => (
          <div
            // A cell is its position on the sheet.
            key={i}
            data-margin-guide={(single && showMargins) || undefined}
            className={cx('absolute overflow-hidden', single && guide(cell))}
            style={{
              left: pct(cell.x, page.width),
              top: pct(cell.y, page.height),
              width: pct(cell.width, page.width),
              height: pct(cell.height, page.height),
            }}
          >
            <img
              src={thumbUrls[i]}
              alt=""
              draggable={false}
              decoding="async"
              className="absolute max-w-none select-none"
              style={{
                left: pct(image.cx - cell.x, cell.width),
                top: pct(image.cy - cell.y, cell.height),
                width: pct(image.width, cell.width),
                height: pct(image.height, cell.height),
                transform: `translate(-50%, -50%) rotate(${image.rotation}deg)`,
              }}
            />
            {!!covers[i]?.length && (
              <svg
                data-redactions
                aria-hidden="true"
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                className="pointer-events-none absolute overflow-visible"
                style={{
                  left: pct(image.cx - cell.x, cell.width),
                  top: pct(image.cy - cell.y, cell.height),
                  width: pct(image.width, cell.width),
                  height: pct(image.height, cell.height),
                  transform: `translate(-50%, -50%) rotate(${image.rotation}deg)`,
                }}
              >
                {covers[i].map((shape, j) => (
                  <polygon
                    key={j}
                    points={shape.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill="#000"
                    // A hairline more, so the image's edge pixels never show round it.
                    stroke="#000"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
            )}
          </div>
        ))}
        {marks.length > 0 && (
          // Clipped to the paper, as the PDF clips them at its edge.
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {marks.map((placed) => {
              const { box } = placed
              const style = {
                left: pct(box.cx, page.width),
                top: pct(box.cy, page.height),
                width: pct(box.width, page.width),
                height: pct(box.height, page.height),
                transform: `translate(-50%, -50%) rotate(${String(box.rotation)}deg)`,
              }
              if (placed.kind === 'image') {
                return (
                  <img
                    key={placed.id}
                    data-mark={placed.id}
                    src={placed.src}
                    alt=""
                    draggable={false}
                    decoding="async"
                    className="absolute max-w-none select-none"
                    style={style}
                  />
                )
              }
              if (placed.kind === 'field') {
                // A form field's empty box (#219), drawn as the PDF's field is.
                const grey = Math.round(FIELD_GREY * 255)
                return (
                  <svg
                    key={placed.id}
                    data-mark={placed.id}
                    data-mark-kind="field"
                    viewBox={`0 0 ${String(box.width)} ${String(box.height)}`}
                    preserveAspectRatio="none"
                    className="absolute overflow-visible select-none"
                    style={style}
                  >
                    <rect
                      x={FIELD_STROKE / 2}
                      y={FIELD_STROKE / 2}
                      width={Math.max(0, box.width - FIELD_STROKE)}
                      height={Math.max(0, box.height - FIELD_STROKE)}
                      fill="none"
                      stroke={`rgb(${String(grey)} ${String(grey)} ${String(grey)})`}
                      strokeWidth={FIELD_STROKE}
                    />
                  </svg>
                )
              }
              if (placed.kind === 'comment') {
                // A comment (#218), as its PDF comment's own look draws it.
                const points = (list: readonly (readonly [number, number])[], side = 1) =>
                  list.map(([u, v]) => `${String(u * side)},${String(v * side)}`).join(' ')
                return (
                  <svg
                    key={placed.id}
                    data-mark={placed.id}
                    data-mark-kind={placed.look}
                    viewBox={`0 0 ${String(box.width)} ${String(box.height)}`}
                    preserveAspectRatio="none"
                    className={cx(
                      'absolute overflow-visible select-none',
                      // Multiplied in, as the PDF's highlight is: the words under it stay dark.
                      placed.look === 'highlight' && 'mix-blend-multiply',
                    )}
                    style={style}
                  >
                    {placed.look === 'highlight' && (
                      <rect width={box.width} height={box.height} fill={placed.colour} />
                    )}
                    {placed.look === 'note' && (
                      <g
                        stroke={NOTE_ICON.ink}
                        strokeWidth={NOTE_ICON.stroke * box.width}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      >
                        <polygon points={points(NOTE_ICON.sheet, box.width)} fill={placed.colour} />
                        <polyline points={points(NOTE_ICON.fold, box.width)} fill="none" />
                        {NOTE_ICON.lines.map((line, i) => (
                          <polyline key={i} points={points(line, box.width)} fill="none" />
                        ))}
                      </g>
                    )}
                    {placed.look === 'ink' && (
                      <g
                        fill="none"
                        stroke={placed.colour}
                        strokeWidth={placed.thickness}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {placed.strokes.map((stroke, i) =>
                          stroke.length === 1 ? (
                            <circle
                              key={i}
                              cx={stroke[0]?.[0]}
                              cy={stroke[0]?.[1]}
                              r={placed.thickness / 2}
                              fill={placed.colour}
                              stroke="none"
                            />
                          ) : (
                            <polyline key={i} points={points(stroke)} />
                          ),
                        )}
                      </g>
                    )}
                  </svg>
                )
              }
              // Text and stamps (#112) in the box's own points, so the font
              // size and baselines are the export's numbers.
              return (
                <svg
                  key={placed.id}
                  data-mark={placed.id}
                  data-mark-kind={placed.kind}
                  viewBox={`0 0 ${String(box.width)} ${String(box.height)}`}
                  preserveAspectRatio="none"
                  className="absolute overflow-visible select-none"
                  style={style}
                >
                  {placed.kind === 'text' ? (
                    <>
                      {placed.frame !== undefined && (
                        <rect
                          x={placed.frame / 2}
                          y={placed.frame / 2}
                          width={Math.max(0, box.width - placed.frame)}
                          height={Math.max(0, box.height - placed.frame)}
                          fill="none"
                          stroke={placed.colour}
                          strokeWidth={placed.frame}
                        />
                      )}
                      <text
                        fill={placed.colour}
                        fontFamily={WATERMARK_FONT}
                        fontSize={placed.size}
                        style={{ fontKerning: 'none', whiteSpace: 'pre' }}
                      >
                        {placed.lines.map((line, i) => (
                          <tspan
                            key={i}
                            x={line.x ?? 0}
                            y={line.baseline}
                            {...(line.size === undefined ? {} : { fontSize: line.size })}
                          >
                            {line.text}
                          </tspan>
                        ))}
                      </text>
                    </>
                  ) : (
                    <g
                      transform={`scale(${String(box.width)} ${String(box.height)})`}
                      fill="none"
                      stroke={placed.colour}
                      strokeWidth={STAMP_STROKE}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {placed.paths.map((path, i) => (
                        <polyline
                          key={i}
                          points={path.map(([u, v]) => `${String(u)},${String(v)}`).join(' ')}
                        />
                      ))}
                    </g>
                  )}
                </svg>
              )
            })}
          </div>
        )}
        {watermark && (
          <span
            aria-hidden="true"
            // Drawn from the attribute (see index.css): the page's card is a
            // button named for the page, and its visible text must be in that
            // name (WCAG 2.5.3); generated content isn't text it holds.
            data-watermark={watermark.text}
            className="pointer-events-none absolute leading-none whitespace-nowrap select-none"
            style={{
              left: pct(watermark.x, page.width),
              top: pct(watermark.baseline, page.height),
              fontSize: `${(watermark.size / page.height) * 100}cqh`,
              fontFamily: WATERMARK_FONT,
              // Unkerned, as the PDF sets it.
              fontKerning: 'none',
              color: `rgb(${[watermark.colour.r, watermark.colour.g, watermark.colour.b].map((c) => Math.round(c * 255)).join(' ')})`,
              opacity: watermark.opacity,
              // The baseline's middle onto the anchor, then turned about it.
              transformOrigin: '0 0',
              transform: `rotate(${String(watermark.angle)}deg) translate(-50%, -0.72em)`,
            }}
          />
        )}
        {margins.map((mark) => (
          <span
            key={`${String(mark.x)}:${String(mark.baseline)}`}
            data-margin={mark.align}
            // Drawn from the attribute, like the watermark (see index.css): a
            // footer's words aren't in the page card's name (WCAG 2.5.3).
            data-margin-text={mark.text}
            aria-hidden="true"
            className="absolute leading-none whitespace-nowrap"
            style={{
              left: pct(mark.x, page.width),
              top: pct(mark.baseline, page.height),
              // Container-query height units: the type scales with the sheet
              // exactly as the PDF's points scale with the page.
              fontSize: `${(mark.size / page.height) * 100}cqh`,
              fontFamily: 'Helvetica, Arial, sans-serif',
              color: `rgb(${Math.round(NUMBER_GREY * 255)} ${Math.round(NUMBER_GREY * 255)} ${Math.round(NUMBER_GREY * 255)})`,
              // Anchor on the baseline: shift up by the ascent (~0.72 em for Helvetica).
              transform: `translate(${mark.align === 'left' ? '0' : mark.align === 'center' ? '-50%' : '-100%'}, -0.72em)`,
            }}
          />
        ))}
        {children}
      </div>
    </div>
  )
}
