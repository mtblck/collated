import { Component, Suspense, lazy, type ComponentType, type ReactNode } from 'react'
import { editorFailed, editorLoaders } from './editorLoaders'

/** An editor whose code didn't load: said in a notice, and the editor closes. */
class EditorBoundary extends Component<
  { onClose: () => void; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: unknown) {
    editorFailed(error)
    this.props.onClose()
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

const editor = <P extends { onClose: () => void }>(load: () => Promise<ComponentType<P>>) => {
  const Lazy = lazy(async () => ({ default: await load() }))
  const Editor = (props: P) => (
    <EditorBoundary onClose={props.onClose}>
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    </EditorBoundary>
  )
  return Editor
}

export const CropEditor = editor(() => editorLoaders.crop().then((m) => m.CropEditor))
export const RedactEditor = editor(() => editorLoaders.redact().then((m) => m.RedactEditor))
export const PageViewer = editor(() => editorLoaders.viewer().then((m) => m.PageViewer))
export const MarkEditor = editor(() => editorLoaders.marks().then((m) => m.MarkEditor))
export const ScanCamera = editor(() => editorLoaders.camera().then((m) => m.ScanCamera))
