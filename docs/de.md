# Kwikset

Steuern Sie Ihre Kwikset-Smart-Locks (Halo, Aura und andere WLAN-Modelle) aus Gladys: verriegeln, entriegeln, Riegelzustand und Akkustand.

Die Integration nutzt die **Kwikset-Cloud**, wie die Kwikset-App und die Home-Assistant-Integration: Kwikset-Schlösser haben keine lokale API. Eine Internetverbindung ist erforderlich; der Kwikset-Dienst ist in den USA und in Kanada verfügbar.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Kwikset** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

1. Öffnen Sie den Tab **Konfiguration** der Integration.
2. Geben Sie **E-Mail** und **Passwort** Ihres Kwikset-Kontos (das der Kwikset-App) ein und **speichern** Sie.
3. Klicken Sie auf **Anmelden**. Kwikset sendet einen **Bestätigungscode** per SMS (oder per E-Mail, wenn Ihre Telefonnummer nicht bestätigt ist).
4. Geben Sie den Code unter **Code bestätigen** ein. Der Status wechselt zu „verbunden“.
5. Öffnen Sie den Tab **Erkennung** und fügen Sie Ihre Schlösser hinzu.

Die Sitzung bleibt erhalten: Nach einem Neustart von Gladys ist kein neuer Code nötig. Beendet Kwikset die Sitzung (Passwort geändert, Konto abgemeldet), zeigt der Status es an: Klicken Sie erneut auf **Anmelden**.

Optionale Einstellungen:

- **Aktualisierungsintervall**: wie oft jedes Schloss aus der Cloud gelesen wird (60 bis 900 Sekunden, Standard 60).
- **Schwelle für niedrigen Akkustand**: Wert, unter dem der Auslöser „Akku schwach“ ausgelöst wird (Standard 20 %).

## Verwendung

Jedes Schloss wird ein Gladys-Gerät mit zwei Funktionen:

- **Schloss**: verriegelt / entriegelt, steuerbar über das Dashboard, die App und Szenen (Aktion „Gerät steuern“);
- **Akku**: Ladestand in Prozent.

Nach einem Befehl zeigt Gladys den neuen Zustand sofort an; die nächsten Abfragen bestätigen ihn, sobald sich der Riegel bewegt hat. Ein blockiertes Schloss behält seinen letzten bekannten Zustand und löst den unten beschriebenen Auslöser aus.

## Szenen und Dashboards

**Szenen-Auslöser**

- **Schloss außerhalb von Gladys betätigt**: Ein Schloss wurde per Tastatur, Schlüssel, Kwikset-App oder Auto-Lock verriegelt, entriegelt oder blockiert. Filter: Schloss, neuer Zustand. Variablen: `state` (`locked`, `unlocked`, `jammed`) und `device_name`. Von Gladys gesendete Befehle lösen ihn nicht aus, eine Szene kann also keine Schleife bilden.
- **Akku schwach**: Der Akku eines Schlosses ist unter die Schwelle gefallen. Filter: Schloss. Variablen: `battery` und `device_name`.
- **Kwikset-Sitzung abgelaufen**: Kwikset hat die Sitzung abgelehnt, die Schlösser werden nicht mehr aktualisiert. Variable: `email`. Praktisch für eine Benachrichtigung.

**Szenen-Aktionen**

- **Alle Kwikset-Schlösser verriegeln**: verriegelt jedes noch nicht verriegelte Schloss. Ausgaben: `locked_count`, `failed_count`, `all_locked`.
- **Kwikset-Schlösser aktualisieren**: liest jedes Schloss sofort. Ausgaben: `all_locked`, `unlocked_count`, `jammed_count`, `lowest_battery` (-1, wenn unbekannt). Beispiel: abends aktualisieren und eine Benachrichtigung senden, wenn `all_locked` falsch ist.

**Dashboard-Widget**

- **Kwikset-Schlösser**: Anzahl verriegelter Schlösser, niedrigster Akkustand, eine Zeile pro Schloss (Zustand und Akku, farbig) und die Schaltflächen **Alle verriegeln** (mit Bestätigung) und **Aktualisieren**.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-kwikset/issues).
