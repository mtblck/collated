import { isCommentMark } from '../core/comments'
import { MARK_ANGLE_LIMIT, hasColour } from '../core/marks'
import type { Mark } from '../core/model'
import { Button, IconButton } from './controls'
import { MinusIcon, PlusIcon, RotateLeftIcon, RotateRightIcon, TrashIcon } from './Icons'
import { cx } from './cx'
import { coloursFor, turnable } from './markRules'

interface MarkActionsProps {
  /** The selected mark, if any. */
  mark: Mark | undefined
  /** What the selected mark is called ("Signature 1"), for the group's name. */
  name: string
  atMin: boolean
  atMax: boolean
  onResize: (larger: boolean) => void
  /** -1 to turn left a step, 1 to turn right. */
  onTurn: (by: -1 | 1) => void
  onRemove: () => void
  onColour: (colour: { hex: string; name: string }) => void
  /** The id of the text problem that stops Apply, if there is one. */
  problem: string | undefined
  onCancel: () => void
  onApply: () => void
}

/** Fill and sign's last row: what to do with the selected mark, its colour, Cancel and Apply. */
export const MarkActions = ({
  mark,
  name,
  atMin,
  atMax,
  onResize,
  onTurn,
  onRemove,
  onColour,
  problem,
  onCancel,
  onApply,
}: MarkActionsProps) => (
  <div className="flex flex-wrap items-center gap-2">
    <div className="flex flex-wrap gap-1" role="group" aria-label={name}>
      <IconButton
        label="Smaller"
        disabled={!mark || atMin}
        onClick={() => {
          onResize(false)
        }}
      >
        <MinusIcon width={16} height={16} />
      </IconButton>
      <IconButton
        label="Larger"
        disabled={!mark || atMax}
        onClick={() => {
          onResize(true)
        }}
      >
        <PlusIcon width={16} height={16} />
      </IconButton>
      <IconButton
        label="Turn left"
        disabled={!mark || !turnable(mark) || mark.angle <= -MARK_ANGLE_LIMIT}
        onClick={() => {
          onTurn(-1)
        }}
      >
        <RotateLeftIcon width={16} height={16} />
      </IconButton>
      <IconButton
        label="Turn right"
        disabled={!mark || !turnable(mark) || mark.angle >= MARK_ANGLE_LIMIT}
        onClick={() => {
          onTurn(1)
        }}
      >
        <RotateRightIcon width={16} height={16} />
      </IconButton>
      <IconButton
        label={mark ? `Remove ${name.toLowerCase()}` : 'Remove'}
        disabled={!mark}
        onClick={onRemove}
      >
        <TrashIcon width={16} height={16} />
      </IconButton>
    </div>
    {mark && (hasColour(mark) || isCommentMark(mark)) && (
      <div className="flex gap-1" role="radiogroup" aria-label="Colour">
        {coloursFor(mark).map((colour) => (
          <button
            key={colour.hex}
            type="button"
            role="radio"
            aria-checked={mark.colour === colour.hex}
            aria-label={colour.name}
            title={colour.name}
            className={cx(
              // 44px by touch (ADR 0034). The chosen one keeps an outline in forced colours,
              // where the ring (a shadow) isn't drawn.
              'flex size-9 items-center justify-center rounded-full pointer-coarse:size-11',
              mark.colour === colour.hex &&
                'ring-2 ring-accent forced-colors:outline-2 forced-colors:outline-[Highlight]',
            )}
            onClick={() => {
              onColour(colour)
            }}
          >
            <span
              className="block size-5 rounded-full border border-paper"
              style={{ background: colour.hex }}
            />
          </button>
        ))}
      </div>
    )}
    <div className="ml-auto flex gap-2">
      <Button onClick={onCancel}>Cancel</Button>
      <Button
        variant="primary"
        inactive={problem !== undefined}
        {...(problem ? { 'aria-describedby': problem } : {})}
        onClick={onApply}
      >
        Apply
      </Button>
    </div>
  </div>
)
