# Dein erstes Rezeptbuch

## Starten

### iPhone und iPad

- Die Gestaltung folgt dem Kalorien-Tracker: hellgrauer Hintergrund, weiße Karten und pinke Akzente. Beim Öffnen siehst du sofort deine Rezeptliste. Das runde Plus unten rechts öffnet das Formular; „Schließen“ bewahrt den Entwurf bis zum Neuladen der Seite. Ein neues Rezept beginnt nach Rückfrage mit einem leeren Formular.
- Die Leiste unten wechselt zwischen „Woche“ (Gerichte auswählen), „Einkauf“ (Einkaufsliste) und „Rezepte“. Die App startet in der zuletzt genutzten Ansicht.
- Das Burger-Menü oben links öffnet „Neues Rezept“, „Wochenplan einstellen“, „Synchronisierung & Import“ und „Papierkorb“. Unter „Synchronisierung & Import“ findest du Verbindungsinfos und die vorhandenen Import-/Exportfunktionen.
- Die Label-Filter sind platzsparend aufklappbar. Aktive Filter werden gezählt und lassen sich auch bei zugeklapptem Filterbereich zurücksetzen.
- Öffne ein Rezept und tippe auf „Kochen starten“. Auf dem iPad stehen Zutaten und Zubereitung nebeneinander; auf dem iPhone untereinander. Die Portionsumrechnung funktioniert auch in dieser Ansicht.
- Zutaten lassen sich für die aktuelle Kochrunde abhaken. Die Häkchen werden nicht dauerhaft gespeichert oder auf andere Geräte übertragen; beim Neuladen der Liste können sie zurückgesetzt werden.
- Die Ansicht berücksichtigt Bildschirmränder und verwendet größere Touchflächen sowie mindestens 16 px große Eingabeschrift.

Öffne das [Rezeptbuch auf GitHub Pages](https://niclasgr256.github.io/RezepteApp/). Für die lokale Nutzung kannst du weiterhin `index.html` im Projektordner öffnen.

1. Gib einen Rezeptnamen, die Zutaten und die Zubereitung ein.
2. Klicke auf „Rezept speichern“.
3. Klicke in der Liste auf den Rezeptnamen, um die Details aufzuklappen.
4. Nutze das Suchfeld, um nach Namen zu suchen.
5. Lade die Seite neu: Dein Rezept sollte weiterhin da sein.

## Bearbeiten, Löschen und Fotos

- Klappe ein Rezept auf und klicke auf „Bearbeiten“. Das Formular enthält dann deine bisherigen Angaben. Mit „Änderungen speichern“ aktualisierst du das Rezept; „Bearbeiten abbrechen“ lässt das gespeicherte Rezept unverändert.
- Mit „Löschen“ legst du ein Rezept nach einer Sicherheitsabfrage in den Papierkorb. Im Menü unter „Papierkorb“ holst du es mit „Wiederherstellen“ zurück. In der lokal geöffneten Datei wird weiterhin endgültig gelöscht.
- Wähle im Formular unter „Rezeptfoto“ ein JPG-, PNG- oder WebP-Bild (maximal 15 MB). Auf unterstützten Handys bietet die Dateiauswahl auch die Kamera an. Eine Vorschau erscheint vor dem Speichern.
- Fotos werden automatisch auf höchstens 1000 Pixel pro Seite verkleinert. In der veröffentlichten App liegen sie im Supabase-Fotospeicher, das Rezept merkt sich nur den Link. Ältere Fotos, die noch im Rezept selbst stecken, zieht die App beim Öffnen automatisch in den Fotospeicher um. Du kannst sie beim Bearbeiten ersetzen oder entfernen. Bereits vorhandene Rezepte ohne Foto funktionieren weiterhin.
- Der Browser bietet nur begrenzten Speicherplatz. Wenn er voll ist, zeigt die App eine Fehlermeldung und behält deine Eingaben. Entferne dann gegebenenfalls das ausgewählte Foto und speichere erneut.

## Labels und Filter

Im Rezeptformular kannst du mehrere Labels ankreuzen:

- Mahlzeit: Frühstück, Mittagessen, Abendessen, Snack.
- Gericht: Suppe, Salat, Hauptgericht, Dessert, Backen.
- Aufwand: Schnell (bis 30 Min.), Einfach.
- Ernährung: Vegetarisch, Vegan.

Du vergibst die Labels selbst. Sie werden nicht automatisch aus den Zutaten erkannt. Für ein veganes Rezept kannst du zusätzlich „Vegetarisch“ auswählen, damit es unter beiden Filtern erscheint.

Über der Rezeptliste findest du dieselben Labels als Filter. Alle ausgewählten Labels müssen passen: „Mittagessen“ und „Schnell (bis 30 Min.)“ zeigen zum Beispiel nur schnelle Mittagessen. Die Namenssuche lässt sich damit kombinieren. „Suche und Filter zurücksetzen“ zeigt wieder alle Rezepte.

Deine bisherigen Rezepte bleiben erhalten und haben zunächst keine Labels. Über „Bearbeiten“ kannst du sie nachträglich zuordnen. Nach dem Speichern werden Suche und Filter zurückgesetzt, damit das gespeicherte Rezept sichtbar ist.

## Wochenplan und Einkaufsliste

- Unter „Woche“ („Hamster hat Hunger“) zeigt die App eure Rezepte als Kartenstapel. Wisch nach rechts für „Gefällt mir“, nach links für „Gefällt mir nicht“. Die runden Knöpfe ♥ und ✕ und die Pfeiltasten machen dasselbe. ↶ holt die letzte Karte zurück. Antippen der Karte zeigt die Zutaten.
- Mit den Label-Chips über der Karte wischst du nur durch Rezepte mit einem bestimmten Label, zum Beispiel „Vegetarisch“.
- Ist die Woche voll, erscheint „Woche komplett!“ mit einem Knopf zur Einkaufsliste. Das Wochenlimit stellst du über das Zahnrad ein.
- In der Wochenliste stellst du mit − und + ein, für wie viele Portionen ihr ein Gericht kocht. Die Einkaufsliste rechnet die Mengen danach um.
- „Neue Woche starten“ (Zahnrad) leert Wochenliste, abgehakte Zutaten und erledigte eigene Artikel.
- Die Einkaufsliste fasst gleiche Zutaten zusammen, zum Beispiel 200 g und 500 g Mehl zu 700 g. Stückzahlen werden aufgerundet. Abgehaktes rutscht nach unten. Oben zeigt ein Balken, wie viel schon im Wagen ist.
- Mit „Immer da“ merkst du dir Vorräte wie Salz oder Öl. Sie stehen dann eingeklappt unter „Hast du meistens da“. Salz, Pfeffer und Wasser sind von Anfang an dort.
- Wo der Browser es kann (Safari ab iOS 16.4), hält „Bildschirm beim Einkaufen anlassen“ das Display an, solange die Einkaufsliste offen ist.

## Portionen umrechnen

Gib im Formular unter „Ursprüngliche Portionen“ an, für wie viele Portionen deine Zutaten gelten. Beim aufgeklappten Rezept kannst du unter „Kochen für … Portionen“ eine andere Zahl eingeben. Die Zutaten passen sich sofort an: 200 g für 2 Portionen werden für 3 Portionen zu 300 g; 200 g für 4 Portionen werden zu 150 g.

Schreibe die Menge an den Anfang jeder Zutatenzeile, zum Beispiel `200 g Mehl`, `1,5 EL Öl`, `1/2 TL Salz`, `½ TL Salz` oder `1 1/2 Liter Wasser`. Dezimalzahlen mit Punkt funktionieren ebenfalls. Die Anzeige wird bei Bedarf gerundet. Ganze Portionen von 1 bis 1000 sind möglich.

Text ohne eindeutige Anfangsmenge und Mengenbereiche wie `2–3 Eier` bleiben unverändert. Zahlen innerhalb einer Zeile, etwa die Grammzahl einer Packung, und Zahlen in der Zubereitung werden nicht umgerechnet. Die App weist darauf hin. Bruchteile von Eiern oder Packungen musst du praktisch anpassen.

Die Umrechnung verändert nur die Anzeige, nicht das gespeicherte Original. Bei alten Rezepten wird keine Portionszahl geraten: Öffne „Bearbeiten“, trage die ursprüngliche Portionszahl ein und speichere.

## Dateien im Überblick

- `index.html`: der Inhalt und die Struktur – Überschriften, Formular und Rezeptliste.
- `style.css`: das Aussehen – Farben, Abstände und die Ansicht auf dem Handy.
- `app.js`: das Verhalten – Speichern, Anzeigen und Suchen.
- `portions.js`: das Erkennen und Umrechnen von Zutatenmengen.
- `cloud.js`: Supabase-Verbindung und Datenbankzugriffe.
- `shopping.js`: Einkaufsliste mit Zusammenfassen, Vorrat und Abhaken.
- `supabase-schema.sql`: Tabelle und Zugriffsregeln für Rezepte.
- `supabase-weekly-plan.sql`, `supabase-weekly-limit.sql`, `supabase-shopping-items.sql`: Wochenplan und Einkaufsliste.
- `supabase-optimierungen.sql`: Papierkorb, Portionen im Wochenplan, Vorrat und Fotospeicher.

Zum Lernen kannst du `index.html` im Editor öffnen und „Mein Rezeptbuch“ durch einen eigenen Namen ersetzen. Speichere die Datei und lade die Seite im Browser neu.

## Wo liegen meine Rezepte?

Öffne auf jedem Gerät dieselbe GitHub-Pages-Adresse. Rezepte und Fotos werden in einem gemeinsamen Supabase-Rezeptbuch gespeichert. Die geöffnete App lädt Änderungen auf anderen Geräten ungefähr alle 15 Sekunden nach.

Das veröffentlichte Rezeptbuch ist öffentlich. Jeder Besucher kann Rezepte lesen, hinzufügen, bearbeiten und in den Papierkorb legen.

### Sicherung

Eine GitHub Action (`.github/workflows/supabase-backup.yml`) lädt jede Nacht alle Rezepte als `rezepte.json` herunter und bewahrt die Datei 90 Tage auf. Du findest sie auf GitHub unter „Actions“, „Rezepte sichern“, im jeweiligen Lauf unter „Artifacts“. Zum Zurückspielen entpackst du die Datei und wählst sie unter „Synchronisierung & Import“ bei „Rezepte aus einer Exportdatei übernehmen“ aus. Beim direkten Öffnen der lokalen HTML-Datei speichert die App im aktuellen Browser.

## Lokale Rezepte übernehmen

- Wenn du deine Rezepte bereits auf der GitHub-Pages-Adresse gespeichert hast, öffne sie im gleichen Browser und wähle „Rezepte aus diesem Browser übernehmen“.
- Wenn du die App bisher als lokale `index.html` geöffnet hast, öffne die aktualisierte Datei am bisherigen Speicherort im gleichen Browser und wähle „Lokale Rezepte als Datei exportieren“. Wähle die Datei auf GitHub Pages bei „Rezepte aus einer Exportdatei übernehmen“ aus.
- Der Import kopiert die Rezepte einschließlich Fotos. Bei einer Wiederholung werden bereits kopierte Rezepte anhand des ursprünglichen Inhalts erkannt.

## Änderungen veröffentlichen

`index.html` bindet `style.css` und alle eigenen Skripte mit derselben Versionsnummer ein, zum Beispiel `app.js?v=20261129-3`. Erhöhe diese Nummer bei jeder Änderung an CSS oder JavaScript überall gleichzeitig, damit iPhone und iPad nicht weiter eine alte Datei aus dem Cache verwenden.
