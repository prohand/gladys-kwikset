# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-11

### Added

- First version of the Kwikset integration, created from the Gladys JavaScript template.
- Kwikset cloud sign-in (account e-mail and password, then the verification code sent by SMS or e-mail), with the session kept across restarts.
- One Gladys device per Kwikset lock: lock / unlock and bolt state, battery level, read at a configurable interval (60 to 900 s).
- Scene triggers: lock operated outside Gladys (locked, unlocked, jammed), battery low, Kwikset session expired.
- Scene actions: lock all Kwikset locks, refresh Kwikset locks.
- Dashboard widget "Kwikset locks": state and battery of every lock, "Lock all" and "Refresh" buttons.
- Manifest and documentation in English, French, German and Spanish; cover image drawn for Kwikset.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).
- Manifest: `transports` set to `cloud` only (Kwikset locks have no local API), `countries` limited to the United States and Canada, `gladys_version` raised to `>=5.3.0`.

### Removed

- The example code of the template (demo devices, Open-Meteo weather station) with its manifest entries, tests and documentation.

[Unreleased]: https://github.com/prohand/gladys-kwikset/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-kwikset/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-kwikset/releases/tag/v1.1.0
