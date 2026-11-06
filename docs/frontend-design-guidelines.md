# Frontend-Designvorgaben: RUB-inspirierte Anwendungen

**Zweck:** Diese Vorgaben beschreiben die Gestaltung der Weboberfläche des
Bauablaufplans und dienen als übertragbare Ausgangsbasis für weitere
Anwendungen. Sie unterscheiden bewusst zwischen Regeln aus dem RUB-Markenportal
und den UI-Entscheidungen dieser Anwendung.

## 1. Quellen und Verbindlichkeit

Die RUB-Markenregeln in diesem Dokument beruhen auf den bereitgestellten
Markenportal-Unterlagen zu Farben, Logo sowie Icons und Illustrationen. Die
verlinkten Markenportal-Seiten sind bei neuen Anwendungen und vor einer
Veröffentlichung auf Aktualität zu prüfen.

- **RUB-Vorgabe:** offizielle Markenfarben, Logo-Schutzraum und Mindestgröße,
  Kontrastregeln sowie die Trennung von Interface-Icons und Illustrationen.
- **Anwendungsentscheidung:** Schriftfamilien, Oberflächenfarben, Abstände,
  Navigation und Komponentenverhalten des Bauablaufplans. Diese Werte sind
  wiederverwendbare Empfehlungen, aber keine offiziellen RUB-Vorgaben.

Es wurde keine separate RUB-Webdesign- oder Typografie-Vorgabe bereitgestellt.
Deshalb werden die im Produkt verwendeten Schriftarten nicht als offizielle
RUB-Schriften bezeichnet.

## 2. Gestaltungsprinzip

- Sachlich, professionell und ruhig gestalten; RUB-Blau bildet den visuellen
  Anker.
- Weißraum und klare Gruppierung bevorzugen. Große graue Flächen vermeiden;
  für die Anwendung werden stattdessen sehr helle, leicht blau getönte Flächen
  und feine Grenzen verwendet.
- Hierarchie vor Dekoration: Seitenüberschrift, Abschnitt, Inhalt und Aktion
  müssen auf den ersten Blick unterscheidbar sein.
- Farbe sparsam einsetzen. Interaktionszustände und Status zusätzlich mit Text,
  Symbol oder Form kenntlich machen, nie nur über Farbe.

## 3. Farbpalette

### 3.1 RUB-Markenfarben

| Rolle | Farbe | Einsatz |
|---|---|---|
| RUB Blau | `#003560` | Primäre Markenfarbe, Überschriften, Links, aktive Navigation und Primäraktionen |
| Weiß | `#FFFFFF` | Logo-Hintergrund, Karten und ruhige Inhaltsflächen |

Die Ergänzungsfarben bestehen aus sechs Familien. Pro gestalteter Seite bzw.
Medium wird höchstens **eine** dieser Familien als gestalterische Farbgruppe
verwendet. Eine Familie ist keiner Fakultät oder Einrichtung exklusiv
zugeordnet.

| Familie | 100 | 50 |
|---|---|---|
| Hellblau | `#66B3FB` | `#DCEBFB` |
| Lila | `#BB97FF` | `#E9DCFB` |
| Rosa | `#F878DC` | `#FBDCF6` |
| Orange | `#FF7C5F` | `#FFDDD6` |
| Gelb | `#FFDF41` | `#FFF3CD` |
| Grün | `#37DE6F` | `#D3F7D4` |

**Text und Kontrast:** Für Text auf Ergänzungsfarben RUB-Blau verwenden; weiße
Schrift ist für RUB-Blau vorgesehen. Auf kräftigen 100-Farben im digitalen
Kontext keine kleine Schrift setzen. Kleine Texte auf den hellen 50-Abstufungen
halten und die Kontrastkombination vor Verwendung prüfen. Maßgeblich sind die
Kontrasttabellen des RUB-Markenportals. Als allgemeine digitale Orientierung
gilt dort: kleine Schrift mit Kontraststufe AAA, große Schrift mindestens AA;
für konkrete Farbflächen gelten die jeweiligen Einträge der Palette.

### 3.2 Diagramme und Datenvisualisierung

Für Diagramme gilt die separate RUB-Kontrastpalette, nicht die
Layout-Ergänzungsfarben:

- Hellblau `#4296E9`
- Rosa `#E560C8`
- Rot-Orange `#E8613D`
- Grau `#899597`
- Grün `#18A748`

Diese Farben sind für die Unterscheidung von Datenreihen auf hellem Hintergrund
vorgesehen. Datenpunkte zusätzlich beschriften oder mit unterschiedlichen
Formen/Mustern unterscheiden, damit Informationen nicht allein von der
Farberkennung abhängen. Die Markenunterlage nennt mindestens 3:1 Kontrast auf
weißem Hintergrund.

### 3.3 UI-Farbrollen dieser Anwendung

Die folgenden neutralen Töne sind eine **produktspezifische Umsetzung**, keine
zusätzlichen RUB-Markenfarben:

| UI-Rolle | Wert | Verwendung |
|---|---|---|
| Seitenhintergrund | `#F8FAFC` | Sehr heller, kühl getönter Anwendungshintergrund |
| Kartenfläche | `#FFFFFF` | Primäre Inhaltsbereiche |
| Gedämpfte Fläche | `#F2F5F8` | Zurückhaltende Gruppierung |
| Primärer Text | `#162636` | Fließtext und Tabelleninhalt |
| Sekundärer Text | `#506071` | Erläuterungen und Metadaten |
| Dezente Grenze | `#DAE0E7` | Karten-, Tabellen- und Trennlinien |
| Aktive Fläche | `#E9F4FB` | Aktiver Navigationspunkt und Auswahlzustände |

## 4. Typografie

Die aktuelle Anwendung verwendet:

- **DM Sans** für Fließtext und UI-Beschriftungen
- **Manrope** für Überschriften und hervorgehobene Kennzahlen
- **IBM Plex Mono** für Ordnungszahlen, IDs, kompakte Datums- und Zahlendaten

Diese Zuordnung ist eine Produktentscheidung, keine aus den vorliegenden
RUB-Unterlagen abgeleitete Schriftvorgabe. Neue Systeme sollen die
Schriftfamilien an einer zentralen Stelle konfigurieren, nur tatsächlich
verwendete Schriften laden und ausreichende Fallback-Schriften angeben. Im
aktuellen `index.html` wird zusätzlich Inter geladen, obwohl die aktiven
Theme-Tokens die drei oben genannten Familien verwenden. Bei einer Übernahme
die Font-Imports vereinheitlichen; Inter ist keine zusätzliche Vorgabe.

**Typografische Hierarchie der Anwendung:**

- Eine klare, kräftige H1; Abschnittstitel sichtbar darunter staffeln.
- Kleine, großgeschriebene Eyebrow-Labels nur als ergänzende Orientierung
  einsetzen, nicht als Ersatz für aussagekräftige Überschriften.
- Fließtext und Formulare gut lesbar halten; Kleinstschrift auf dichten
  Diagramm- oder Metadatenbereichen beschränken.
- Zahlen und Ordnungsnummern tabellarisch ausrichten, wenn sie verglichen
  werden.

## 5. Logo und Markenkennzeichnung

- Originaldatei und freigegebene Logo-Variante verwenden; nicht nachzeichnen,
  verzerren, drehen, beschneiden oder in eine andere Farbe umfärben.
- Das Standardlogo mit Würfel und Schriftzug verwenden. Für Anwendungen mit
  zusätzlichem Einrichtungs- oder Projektnamen die passende Absender-Variante
  mit der RUB-Hochschulkommunikation abstimmen.
- Digital mindestens **36 px Würfelhöhe** einhalten. Der Schutzraum entspricht
  bei RUB als Absender **1/5 der Würfelhöhe**; bei Projekten mit
  RUB-Kennzeichnung **1/3 der Schriftzughöhe**.
- Wenn nur der Schriftzug eingesetzt wird, dessen digitale Mindesthöhe von
  **7 px** beachten.
- Auf blauem Hintergrund die freigegebene Negativvariante verwenden.
- Logo und weitere Absenderlogos in ihrer optischen Größe ausbalancieren.
- In gestalteten Medien das Logo in einer der vier Ecken platzieren. Für
  Projekt- oder Einrichtungsvarianten die Ausführung mit der
  Hochschulkommunikation abstimmen (`cd@rub.de`).

In der aktuellen Anwendung liegt das gelieferte „Computing in Engineering“-
und RUB-Logo unter `artifacts/bauablaufplan/public/rub-logo.png`. Bei einer
Übernahme die Mindestgröße anhand der Würfelhöhe der verwendeten Datei prüfen,
nicht anhand der gesamten Bildhöhe.

## 6. Icons und Illustrationen

- Für Interface-Aktionen und Navigation die **Lucide-Icons** nutzen. Laut
  bereitgestellter RUB-Unterlage sind sie auf Benutzeroberflächen beschränkt;
  nicht für Illustrationen, Infografiken oder Print einsetzen.
- Icons konsistent in Größe und Strichstärke halten. Icon-only-Aktionen
  benötigen eine zugängliche Beschriftung.
- Illustrationen können unterschiedliche Stile haben; sie sollen den Inhalt
  erklären und die RUB-Farben, besonders RUB-Blau, aufnehmen.
- Die Regel „eine Ergänzungsfarbfamilie pro Medium“ gilt für das Layout.
  Illustrationen dürfen laut Markenportal mehrere Farbgruppen kombinieren.
- Sticker mit weißer Kontur und einem 5-px-Schattenversatz nach links sind eine
  optionale Markenvariante, nicht der Standard für dichte Arbeitsoberflächen.

## 7. Layout und Komponenten

Die folgenden Punkte beschreiben das bestehende Produktmuster und können als
Ausgangspunkt dienen:

- **Navigation:** feste Seitenleiste auf großen Ansichten; aktueller Bereich
  mit RUB-Blau, heller blau getönter Fläche und zusätzlicher linker Markierung.
  Auf kleinen Ansichten wechselt sie in ein aufklappbares Menü.
- **Kopfbereich:** zurückhaltende Leiste mit Breadcrumbs, Status und
  Benutzerzugriff.
- **Inhaltsflächen:** weiße Karten, feine blau-graue Grenzen, kompakte Ecken
  (meist 3–5 px) und sparsame Schatten. Der generische Radius-Token liegt bei
  8 px; Komponenten dürfen für kompakte Tabellen und Karten kleiner sein.
- **Aktionen:** Primäraktion in RUB-Blau mit weißer Schrift; sekundäre Aktionen
  zurückhaltend mit Rahmen oder als Textlink. Hover-, Fokus-, Lade- und
  deaktivierte Zustände müssen erkennbar bleiben.
- **Datenansichten:** Tabellen, hierarchische Bäume und Zeitpläne erhalten
  klare Spalten-/Ebenenstruktur, dezente Trennlinien und eine sichtbare
  Ein-/Ausklappfunktion, sofern Inhalte hierarchisch sind.
- **Abstände:** 4-px-Grundraster; gebräuchliche Stufen 4, 8, 12, 16, 24 und
  32 px. Zwischen Hauptbereichen mehr Abstand als innerhalb von Tabellenzeilen
  oder Formgruppen.

Aktuelle responsive Referenzwerte: Seitenleiste 250 px auf großen Ansichten,
220 px im mittleren Bereich; unter 768 px mobile Menüführung und einspaltige
Strukturkarten. Diese Breakpoints sind App-Entscheidungen und sollen in neuen
Systemen anhand ihres Inhalts getestet werden.

## 8. Barrierefreiheit und Zustände

- Kontrast für Text, Bedienelemente und Fokuszustände prüfen; die RUB-
  Farbtabellen nicht durch beliebige Kombinationen ersetzen.
- Tastaturbedienung und sichtbare Fokusmarkierung für Links, Schaltflächen,
  Menüs und Baumelemente sicherstellen.
- Auswahl, Fehler, Erfolg und Fortschritt mit Beschriftung oder Symbol
  ergänzen; Farbe allein reicht nicht.
- Vergrößerung und schmale Ansichten ohne horizontales Überlaufen unterstützen.
- Bewegungen bei `prefers-reduced-motion` reduzieren.
- Für Diagramme zusätzlich die RUB-Kontrastpalette und unterscheidbare
  Markierungsformen verwenden.
- Die bereitgestellten Markenunterlagen beschreiben vor allem
  helle Hintergründe. Ein Dark Mode braucht eigene geprüfte Kontrastpaare und
  darf nicht durch bloßes Umkehren der Farben entstehen.

## 9. Kopierbarer Startpunkt

Dieser Ausschnitt trennt die verbindliche RUB-Markenfarbe von neutralen
Anwendungsfarben. Die Ergänzungsfamilie ist pro neuem Medium bewusst
auszuwählen und nicht vollständig in jedes System zu kopieren.

```css
:root {
  /* RUB-Markenfarbe */
  --rub-blue: #003560;
  --rub-white: #ffffff;

  /* Anwendungsfarben aus dem Bauablaufplan – keine RUB-Markenfarben */
  --ui-background: #f8fafc;
  --ui-surface: #ffffff;
  --ui-muted: #f2f5f8;
  --ui-text: #162636;
  --ui-text-secondary: #506071;
  --ui-border: #dae0e7;
  --ui-selection: #e9f4fb;

  /* Typografie der aktuellen Anwendung – nicht als RUB-Schriftvorgabe */
  --font-body: "DM Sans", sans-serif;
  --font-display: "Manrope", sans-serif;
  --font-data: "IBM Plex Mono", monospace;

  --ui-spacing-unit: 4px;
  --ui-radius: 5px;
}
```

## 10. Quellen

- RUB-Markenportal, **Farben**:
  <https://markenportal.ruhr-uni-bochum.de/corporate-design/farben/>
- RUB-Markenportal, **Logo**:
  <https://markenportal.ruhr-uni-bochum.de/corporate-design/logo/>
- RUB-Markenportal, **Illustrationen und Icons**:
  <https://markenportal.ruhr-uni-bochum.de/corporate-design/illustrationen-und-icons/>
- Implementierungsreferenz der Anwendung:
  `artifacts/bauablaufplan/src/index.css`,
  `artifacts/bauablaufplan/index.html` und
  `artifacts/bauablaufplan/public/rub-logo.png`.
