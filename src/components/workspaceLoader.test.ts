import { describe, expect, it, vi } from 'vitest'

let fail = true
vi.mock('./workspaceParts', () => {
  if (fail) throw new TypeError('Failed to fetch dynamically imported module')
  return { PageGrid: () => null }
})

describe('loadWorkspace', () => {
  it('stays failed once a load fails, so the page can say so', async () => {
    const { loadWorkspace, loadedWorkspace } = await import('./workspaceLoader')
    const first = loadWorkspace()
    await expect(first).rejects.toThrow()
    // Not fetched again on the next render: the same failure.
    expect(loadWorkspace()).toBe(first)
    expect(loadedWorkspace()).toBeNull()
  })

  it('loads once, and keeps what it got', async () => {
    fail = false
    vi.resetModules()
    const { loadWorkspace, loadedWorkspace } = await import('./workspaceLoader')
    const first = loadWorkspace()
    expect(loadWorkspace()).toBe(first)
    const parts = await first
    expect(parts).toHaveProperty('PageGrid')
    expect(loadedWorkspace()).toBe(parts)
  })
})
