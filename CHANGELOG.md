# Changelog

All notable changes to this project. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [3.1.0] - 2026-11-29

### Changed

- The single-file userscript was split into `config`, `core`, `export`, `ui` and `utils` modules.
  Behaviour is unchanged, this is a maintainability refactor.

### Added

- esbuild build with `npm run build` and `npm run watch`; the metadata header is generated from
  `src/meta.js`.
- Unit tests with `node:test` and an integration test that runs the built bundle in jsdom.
- ESLint, Prettier and EditorConfig.
- GitHub Actions: CI (lint, format, tests, build, committed bundle check) and a release workflow for
  `v*` tags.
- Dependabot for npm and GitHub Actions.
- `README.md`, `docs/ARCHITECTURE.md`, `SECURITY.md` and `THIRD_PARTY_NOTICES.txt`.
