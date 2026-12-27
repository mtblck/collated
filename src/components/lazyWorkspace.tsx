import { Component, use, type ComponentProps, type ReactNode } from 'react'
import { editorFailed } from './editorLoaders'
import type * as Parts from './workspaceParts'
import { loadWorkspace } from './workspaceLoader'

/**
 * The workspace couldn't load (a deploy took its chunk away, or the network
 * dropped): said in a notice (a reload brings it back), with `fallback` in
 * its place.
 */
export class WorkspaceBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: unknown) {
    editorFailed(error)
  }
  override render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children
  }
}

// The workspace's components, drawn once its chunk is in. They all wait on
// the one promise, so the first suspends App's Suspense once and every later
// one draws at once (a lazy() each would hide the workspace again whenever
// one appeared for the first time).
export const BlankInspector = (props: ComponentProps<typeof Parts.BlankInspector>) => {
  const { BlankInspector: Loaded } = use(loadWorkspace())
  return <Loaded {...props} />
}
export const BlankPagesBar = (props: ComponentProps<typeof Parts.BlankPagesBar>) => {
  const { BlankPagesBar: Loaded } = use(loadWorkspace())
  return <Loaded {...props} />
}
export const DocumentBar = (props: ComponentProps<typeof Parts.DocumentBar>) => {
  const { DocumentBar: Loaded } = use(loadWorkspace())
  return <Loaded {...props} />
}
export const GroupInspector = (props: ComponentProps<typeof Parts.GroupInspector>) => {
  const { GroupInspector: Loaded } = use(loadWorkspace())
  return <Loaded {...props} />
}
export const Inspector = (props: ComponentProps<typeof Parts.Inspector>) => {
  const { Inspector: Loaded } = use(loadWorkspace())
  return <Loaded {...props} />
}
export const PageGrid = (props: ComponentProps<typeof Parts.PageGrid>) => {
  const { PageGrid: Loaded } = use(loadWorkspace())
  return <Loaded {...props} />
}
export const SelectionBar = (props: ComponentProps<typeof Parts.SelectionBar>) => {
  const { SelectionBar: Loaded } = use(loadWorkspace())
  return <Loaded {...props} />
}
export const SheetInspector = (props: ComponentProps<typeof Parts.SheetInspector>) => {
  const { SheetInspector: Loaded } = use(loadWorkspace())
  return <Loaded {...props} />
}
