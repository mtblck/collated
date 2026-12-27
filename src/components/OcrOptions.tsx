import {
  OCR_LANGUAGES,
  isOcrLanguage,
  ocrLanguageInfo,
  type OcrLanguage,
} from '../core/ocrLanguages'
import { checkBox, checkRow } from './controls'

/** The OCR language for a text, Word or Excel export (Export options). */
export const TextLanguage = ({
  id,
  ocrLanguage,
  onLanguage,
}: {
  id: string
  ocrLanguage: OcrLanguage
  onLanguage: (ocrLanguage: OcrLanguage) => void
}) => (
  <div className="mt-5 border-t border-rule pt-4">
    <label htmlFor={`${id}-ocrlang`} className="label mb-2 block text-ink-faint">
      Language of the text
    </label>
    <select
      id={`${id}-ocrlang`}
      className="field w-full"
      value={ocrLanguage}
      aria-describedby={`${id}-ocr-hint`}
      onChange={(event) => {
        const { value } = event.target
        if (isOcrLanguage(value)) onLanguage(value)
      }}
    >
      {OCR_LANGUAGES.map((l) => (
        <option key={l.code} value={l.code}>
          {l.label}
        </option>
      ))}
    </select>
    <p id={`${id}-ocr-hint`} className="mt-1.5 text-xs text-ink-muted">
      For pages that are pictures, read on this device. PDF pages with text keep their own. The
      first time, it downloads about {Math.round(1 + ocrLanguageInfo(ocrLanguage).mb)} MB; then a
      few seconds per page.
    </p>
  </div>
)

/** Make text searchable (OCR) in a PDF export, and its language. */
export const OcrOption = ({
  id,
  ocr,
  ocrLanguage,
  onOcr,
  onLanguage,
}: {
  id: string
  ocr: boolean
  ocrLanguage: OcrLanguage
  onOcr: (ocr: boolean) => void
  onLanguage: (ocrLanguage: OcrLanguage) => void
}) => (
  <div className="mt-5 border-t border-rule pt-4">
    <label className={checkRow}>
      <input
        type="checkbox"
        className={checkBox}
        checked={ocr}
        aria-describedby={`${id}-ocr-hint`}
        onChange={(event) => {
          onOcr(event.target.checked)
        }}
      />
      Make text searchable (OCR)
    </label>
    <p id={`${id}-ocr-hint`} className="mt-1 ml-6 text-xs text-ink-muted pointer-coarse:ml-7">
      Recognised on this device — nothing is uploaded. The text is added to the PDF invisibly, so
      anyone with the file can search and copy it. The first time, it downloads about{' '}
      {Math.round(1 + ocrLanguageInfo(ocrLanguage).mb)} MB; then a few seconds per page.
    </p>
    {ocr && (
      <div className="mt-3 ml-6 pointer-coarse:ml-7">
        <label htmlFor={`${id}-ocrlang`} className="label mb-2 block text-ink-faint">
          Language of the text
        </label>
        <select
          id={`${id}-ocrlang`}
          className="field w-full"
          value={ocrLanguage}
          onChange={(event) => {
            const { value } = event.target
            if (isOcrLanguage(value)) onLanguage(value)
          }}
        >
          {OCR_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
    )}
  </div>
)
