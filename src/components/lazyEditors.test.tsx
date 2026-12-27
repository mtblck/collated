import { render, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { STALE_BUILD_MESSAGE } from '../lib/staleBuild'
import { editorLoaders, reportEditorFailuresTo } from './editorLoaders'
import { CropEditor } from './lazyEditors'

describe('an editor whose code fails to load', () => {
  it('closes, and says to reload after a deploy, without taking the page down', async () => {
    vi.spyOn(editorLoaders, 'crop').mockRejectedValue(
      new TypeError('Failed to fetch dynamically imported module: /assets/CropEditor-old.js'),
    )
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const said = vi.fn()
    reportEditorFailuresTo(said)
    const onClose = vi.fn()
    const { container } = render(
      <main>
        <p>Pages</p>
        <CropEditor {...({ onClose } as unknown as ComponentProps<typeof CropEditor>)} />
      </main>,
    )
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    expect(said).toHaveBeenCalledWith(STALE_BUILD_MESSAGE)
    expect(container.textContent).toBe('Pages')
  })
})
