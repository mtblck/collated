import { EDITOR_MAX_ZOOM } from '../hooks/useStageZoom'
import { Button, IconButton } from './controls'
import { MinusIcon, PlusIcon } from './Icons'

/**
 * Zoom out, the level, zoom in and Fit, for an editor's image (#121): the
 * buttons do what two fingers or Ctrl+wheel do, for one finger or a mouse.
 */
export const ZoomControls = ({
  scale,
  onStep,
  onFit,
}: {
  scale: number
  onStep: (direction: 1 | -1) => void
  onFit: () => void
}) => (
  <div className="flex items-center gap-1" role="group" aria-label="Zoom">
    <IconButton
      label="Zoom out"
      inactive={scale <= 1}
      onClick={() => {
        onStep(-1)
      }}
    >
      <MinusIcon />
    </IconButton>
    {/* Not a live region: a pinch would read out every frame. */}
    <span className="w-12 text-center text-sm tabular-nums" aria-hidden="true" data-zoom-level>
      {Math.round(scale * 100)}%
    </span>
    <IconButton
      label="Zoom in"
      inactive={scale >= EDITOR_MAX_ZOOM}
      onClick={() => {
        onStep(1)
      }}
    >
      <PlusIcon />
    </IconButton>
    <Button variant="quiet" inactive={scale === 1} onClick={onFit}>
      Fit
    </Button>
  </div>
)
