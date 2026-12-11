# Kwikset

Control your Kwikset smart locks (Halo, Aura and other Wi-Fi models) from Gladys: lock, unlock, bolt state and battery level.

The integration talks to the **Kwikset cloud**, like the Kwikset app and the Home Assistant integration: Kwikset locks have no local API. An Internet connection is required, and the Kwikset service is available in the United States and Canada.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Kwikset** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

1. Open the **Configuration** tab of the integration.
2. Type the **e-mail** and **password** of your Kwikset account (the one of the Kwikset app), then **save**.
3. Click **Sign in**. Kwikset sends a **verification code** by SMS (or by e-mail when your phone number is not verified).
4. Type the code in **Verify the code** and confirm. The status turns to "connected".
5. Open the **Discovery** tab and add your locks.

The session is kept: you do not need a new code when Gladys restarts. If Kwikset ends the session (password changed, account signed out), the status says so: click **Sign in** again.

Optional settings:

- **Refresh interval**: how often each lock is read from the cloud (60 to 900 seconds, 60 by default).
- **Low battery threshold**: level under which the "Battery low" trigger fires (20 % by default).

## Usage

Each lock becomes a Gladys device with two features:

- **Lock**: locked / unlocked, controllable from the dashboard, the app and the scenes ("Control a device" action);
- **Battery**: level in percent.

After a command, Gladys shows the new state straight away; the next reads confirm it once the bolt moved. A jammed lock keeps its last known state and fires the trigger below.

## Scenes and dashboards

**Scene triggers**

- **Lock operated outside Gladys**: a lock was locked, unlocked or jammed by the keypad, a key, the Kwikset app or auto-lock. Filters: lock, new state. Variables: `state` (`locked`, `unlocked`, `jammed`) and `device_name`. Commands sent by Gladys do not fire it, so a scene can never loop on it.
- **Battery low**: the battery of a lock went below the threshold. Filter: lock. Variables: `battery` and `device_name`.
- **Kwikset session expired**: Kwikset refused the session, the locks are no longer updated. Variable: `email`. Handy to get a notification.

**Scene actions**

- **Lock all Kwikset locks**: locks every lock that is not locked yet. Outputs: `locked_count`, `failed_count`, `all_locked`.
- **Refresh Kwikset locks**: reads every lock now. Outputs: `all_locked`, `unlocked_count`, `jammed_count`, `lowest_battery` (-1 when unknown). Example: at night, refresh, then send a notification if `all_locked` is false.

**Dashboard widget**

- **Kwikset locks**: number of locked locks, lowest battery, one row per lock (state and battery, colored) and the **Lock all** (with confirmation) and **Refresh** buttons.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-kwikset/issues).
