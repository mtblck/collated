import { describe, expect, it, vi } from 'vitest'

let fail = true
vi.mock('./workspaceParts', () => {
  if (fail) throw new TypeError('Failed to fetch dynamically imported module')
  return { PageGrid: () => null }
})

describe('loadWorkspace', () => {
  it('tries again after a failed load, then keeps the one it got', async () => {
    const { loadWorkspace, loadedWorkspace } = await import('./workspaceLoader')
    await expect(loadWorkspace()).rejects.toThrow()
    expect(loadedWorkspace()).toBeNull()
    fail = false
    vi.resetModules()
    const first = loadWorkspace()
    expect(loadWorkspace()).toBe(first)
    const parts = await first
    expect(parts).toHaveProperty('PageGrid')
    expect(loadedWorkspace()).toBe(parts)
  })
})
