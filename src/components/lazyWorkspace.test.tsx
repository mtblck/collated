import { act, render, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { STALE_BUILD_MESSAGE } from '../lib/staleBuild'

vi.mock('./workspaceLoader', () => {
  // One promise, as the real loader keeps.
  const failed = Promise.reject(new TypeError('Failed to fetch dynamically imported module'))
  failed.catch(() => undefined)
  return { loadWorkspace: () => failed, loadedWorkspace: () => null }
})

const { SelectionBar, WorkspaceBoundary } = await import('./lazyWorkspace')
const { reportEditorFailuresTo } = await import('./editorLoaders')

describe('WorkspaceBoundary', () => {
  it('says so when the workspace’s code can’t load, and shows its fallback', async () => {
    const said: string[] = []
    const undo = reportEditorFailuresTo((text) => said.push(text))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await act(async () => {
      render(
        <WorkspaceBoundary report fallback={<p>Reload the page.</p>}>
          <Suspense fallback={null}>
            <SelectionBar
              count={2}
              selected={0}
              selecting={false}
              onSelecting={() => undefined}
              onSelectAll={() => undefined}
              onClear={() => undefined}
            />
          </Suspense>
        </WorkspaceBoundary>,
      )
      await Promise.resolve()
    })
    expect(await screen.findByText('Reload the page.')).toBeInTheDocument()
    expect(said).toEqual([STALE_BUILD_MESSAGE])
    undo()
  })
})
