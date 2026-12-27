import { sizeModel, type Asset, type Page, type Settings } from '../core/model'
import { BlankInspector, type BlankActions } from './BlankInspector'
import { GroupInspector, type GroupActions } from './GroupInspector'
import { Inspector, type InspectorActions } from './Inspector'
import { SheetInspector, type SheetActions } from './SheetInspector'

/**
 * The tools for what's selected, in the inspector rail (or the sheet below
 * lg): several pages, a blank page, a combined page or one picture's page.
 * Each kind's actions are null when it isn't what's selected.
 */
export const PageTools = ({
  pages,
  assets,
  settings,
  selectedIds,
  selectedIndex,
  groupActions,
  blankActions,
  sheetActions,
  inspectorActions,
  straightening,
  autoCropping,
}: {
  pages: readonly Page[]
  assets: Readonly<Record<string, Asset>>
  settings: Settings
  selectedIds: readonly string[]
  /** The one selected page, or -1. */
  selectedIndex: number
  groupActions: GroupActions | null
  blankActions: BlankActions | null
  sheetActions: SheetActions | null
  inspectorActions: InspectorActions | null
  straightening: boolean
  autoCropping: boolean
}) => {
  const selected = pages[selectedIndex]
  const asset = selected ? assets[selected.assetId] : undefined
  const count = pages.length
  if (groupActions)
    return (
      <GroupInspector
        pages={pages.filter((p) => selectedIds.includes(p.id))}
        assets={assets}
        indices={pages.flatMap((p, i) => (selectedIds.includes(p.id) ? [i] : []))}
        count={count}
        actions={groupActions}
        straightening={straightening}
      />
    )
  if (selected?.blank && blankActions)
    return (
      <BlankInspector
        page={selected}
        like={sizeModel(pages, selectedIndex)}
        assets={assets}
        index={selectedIndex}
        count={count}
        settings={settings}
        actions={blankActions}
      />
    )
  if (selected?.sheet && sheetActions)
    return (
      <SheetInspector
        page={{ ...selected, sheet: selected.sheet }}
        assets={assets}
        index={selectedIndex}
        count={count}
        settings={settings}
        actions={sheetActions}
      />
    )
  if (selected && asset && inspectorActions)
    return (
      <Inspector
        page={selected}
        asset={asset}
        assets={assets}
        index={selectedIndex}
        count={count}
        settings={settings}
        actions={inspectorActions}
        straightening={straightening}
        autoCropping={autoCropping}
      />
    )
  return (
    <p className="text-sm text-ink-muted">
      Select a page to rotate, straighten or scale it. Shift-click or ⌘/Ctrl-click to select
      several.
    </p>
  )
}
