---
name: Construct-X request policy
description: How to represent the app's project-only date-confirmation policy without extending the official notification format.
---

Die projektinterne Regel für Terminbestätigungen wird als `dcterms:rights`-Metadatum am PlanningContext-Dataset ausgegeben. Die offizielle Construct-X TaskRequest-Notification enthält kein Policy-Feld. Dieser Rechtehinweis beschreibt die angegebene Nutzung, schützt oder erzwingt den Zugriff aber nicht.

**Why:** Ein benutzerdefiniertes Feld im offiziellen Notification-Umschlag wäre nicht schema-konform; der aktuelle Ablauf lädt JSON-Dateien lokal herunter und setzt keine technische Zugriffskontrolle um.

**How to apply:** Das offizielle Notification-Format unverändert lassen. `dcterms:rights` nur als erklärende Metadaten verwenden und bei einer späteren EDC- oder Partnerintegration eine echte Zugriffspolitik separat definieren und durchsetzen.
