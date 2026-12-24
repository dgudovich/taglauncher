# Contributing to TagLauncher

For a bug report, include the macOS and Raycast versions, a minimal example
using fictional tags, and the expected and actual behavior. Redact personal
paths and application lists from diagnostics and screenshots.

## Development workflow

Follow the [setup instructions](README.md#install-from-source).
Use `npm run dev` for interactive work and `npm run check` before submitting
a change. The native tests create disposable application bundles. They never
edit tags on installed apps.

- The Swift reader returns versioned JSON on standard output.
- The TypeScript model validates the catalog and derives categories.
- The Raycast command handles navigation, refresh and launch actions.

Keep the reader read-only. Add a regression test for behavior changes.
For a UI change, check keyboard navigation, search and launch in Raycast.
Use fictional data for examples. Keep generated binaries and build output
out of Git.

Use a short English Conventional Commit subject, such as
`fix: preserve category names with spaces`. Explain the problem, change and
verification. Keep pull requests focused and note any untested platforms.
