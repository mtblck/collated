import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import jsxA11y from 'eslint-plugin-jsx-a11y'

export default tseslint.config(
  // .github/scripts is copied as-is from repo-setup (mtblck/claude-marketplace).
  { ignores: ['dist', 'coverage', 'shots', '.github/scripts'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
      jsxA11y.flatConfigs.strict,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      // Option labels wrap a radio plus a title and hint in nested spans.
      'jsx-a11y/label-has-associated-control': ['error', { depth: 3 }],
    },
  },
  {
    // pdf-lib is ~240 KB gzipped and only needed to export: keep it in the
    // worker. Importing it (or core/pdf, or splitBuild and its fflate) from UI
    // code puts it in the main bundle. Likewise the task pages' copy (#292).
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/core/pdf.ts',
      'src/core/build/*.ts',
      'src/core/pdfSanitize.ts',
      'src/core/pdfImages.ts',
      'src/core/pdfUnlock.ts',
      'src/core/glyphless.ts',
      'src/core/imposePdf.ts',
      'src/core/pdfa.ts',
      'src/core/formKeep.ts',
      'src/core/pdfSign.ts',
      'src/core/markupPdf.ts',
      'src/core/commentPdf.ts',
      'src/core/commentKeep.ts',
      'src/core/splitBuild.ts',
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
      'src/export/pdf.worker.ts',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [{ name: '@cantoo/pdf-lib', message: 'pdf-lib loads only in the export worker.' }],
          patterns: [
            {
              regex:
                '/core/build/|^\\./build/|/core/(pdf(Sanitize|Unlock|Images|a)?|splitBuild|glyphless|imposePdf|formKeep|pdfSign|markupPdf|commentPdf|commentKeep)$|^\\./(pdf(Sanitize|Unlock|Images|a)?|splitBuild|glyphless|imposePdf|formKeep|pdfSign|markupPdf|commentPdf|commentKeep)$',
              allowTypeImports: true,
              message: 'core/pdf pulls pdf-lib into the main bundle; use it from the worker.',
            },
            {
              // The task pages' copy is for the build (docs-site.ts) only.
              regex: '/components/tasks$|^\\./tasks$',
              allowTypeImports: true,
              message:
                'The app reads core/taskCatalog; components/tasks is the pages’ copy, for the build.',
            },
          ],
        },
      ],
    },
  },
  {
    // A file past 600 lines of code is doing too much: split it rather than
    // raise this. The few already past it may not grow (audit 2026-12),
    // and come down as they're split; tests and the task pages' copy are exempt.
    files: ['src/**/*.{ts,tsx}', 'docs-site.ts'],
    ignores: ['src/**/*.test.{ts,tsx}', 'src/components/tasks.ts'],
    rules: { 'max-lines': ['error', { max: 600, skipBlankLines: true, skipComments: true }] },
  },
  ...Object.entries({
    'src/App.tsx': 1680,
    'src/components/MarkEditor.tsx': 920,
    'src/components/Chrome.tsx': 740,
    'docs-site.ts': 655,
    'src/components/PdfCompare.tsx': 645,
  }).map(([file, max]) => ({
    files: [file],
    rules: { 'max-lines': ['error', { max, skipBlankLines: true, skipComments: true }] },
  })),
  {
    files: ['**/*.{js,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
)
