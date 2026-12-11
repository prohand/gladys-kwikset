# Kwikset

Kwikset smart locks: lock, unlock, status and battery

_Serrures connectées Kwikset pour Gladys Assistant : verrouillage, déverrouillage, état et batterie._

The integration signs in to the Kwikset cloud (the locks have no local API), like the Kwikset app and the Home Assistant integration, then publishes one Gladys device per lock (lock/unlock, battery), scene triggers and actions, and a dashboard widget.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: first version. Follow the progress in the [issues](https://github.com/prohand/gladys-kwikset/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Kwikset** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-kwikset · Open in a codespace: https://codespaces.new/prohand/gladys-kwikset

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-kwikset:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
