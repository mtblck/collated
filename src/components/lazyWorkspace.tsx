import { Component, Suspense, use, type ComponentProps, type ReactNode } from 'react'
import { editorFailed } from './editorLoaders'
import type * as Parts from './workspaceParts'
import { loadWorkspace, loadedWorkspace } from './workspaceLoader'

/**
 * The workspace couldn't load (a deploy took its chunk away, or the network
 * dropped): said in a notice (a reload brings it back), with `fallback` in
 * its place.
 */
export class WorkspaceBoundary extends Component<
  {
    children: ReactNode
    fallback?: ReactNode
    /** Says so in a notice; only one boundary does, so it's said once. */
    report?: boolean
  },
  { failed: boolean }
> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: unknown) {
    if (this.props.report) editorFailed(error)
  }
  override render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children
  }
}

/**
 * Where workspace parts go: their own boundary and Suspense. The `main` one
 * (the pages and their tools) says once if the code can't load, and shows
 * `loading` while it comes; the header's and the dock's stay empty.
 */
export const WorkspaceSlot = ({
  main = false,
  loading = null,
  children,
}: {
  main?: boolean
  loading?: ReactNode
  children: ReactNode
}) => (
  <WorkspaceBoundary
    report={main}
    fallback={
      main && (
        <p className="px-4 py-6 text-sm text-ink-muted sm:px-6 lg:px-8">
          The page tools couldn’t load. Reload the page to try again.
        </p>
      )
    }
  >
    <Suspense fallback={main ? <div className="px-4 py-6 sm:px-6 lg:px-8">{loading}</div> : null}>
      {children}
    </Suspense>
  </WorkspaceBoundary>
)

// The workspace's components, drawn once its chunk is in: at once when it's
// here, else waiting on the one promise under App's Suspense (a lazy() each
// would hide the workspace again whenever one appeared for the first time).
export const BlankPagesBar = (props: ComponentProps<typeof Parts.BlankPagesBar>) => {
  const { BlankPagesBar: Loaded } = loadedWorkspace() ?? use(loadWorkspace())
  return <Loaded {...props} />
}
export const DocumentBar = (props: ComponentProps<typeof Parts.DocumentBar>) => {
  const { DocumentBar: Loaded } = loadedWorkspace() ?? use(loadWorkspace())
  return <Loaded {...props} />
}
export const PageTools = (props: ComponentProps<typeof Parts.PageTools>) => {
  const { PageTools: Loaded } = loadedWorkspace() ?? use(loadWorkspace())
  return <Loaded {...props} />
}
export const PageGrid = (props: ComponentProps<typeof Parts.PageGrid>) => {
  const { PageGrid: Loaded } = loadedWorkspace() ?? use(loadWorkspace())
  return <Loaded {...props} />
}
export const SelectionBar = (props: ComponentProps<typeof Parts.SelectionBar>) => {
  const { SelectionBar: Loaded } = loadedWorkspace() ?? use(loadWorkspace())
  return <Loaded {...props} />
}
