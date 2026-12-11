# Docker-Betrieb

Dieses Setup startet die Terminkoordination mit Docker Compose als drei Dienste:

- `web`: Nginx mit den statischen Dateien der React/Vite-App und Reverse Proxy für `/api`.
- `api`: Express-API einschließlich der beim ersten Start benötigten Workspace-Abhängigkeiten.
- `db`: PostgreSQL 17 mit dauerhaftem Docker-Volume `postgres_data`.

## Voraussetzungen

- Docker Engine mit Docker Compose v2.
- Clerk-Schlüssel für die Domain, unter der die App erreichbar sein soll.
- Für externen Zugriff zusätzlich ein HTTPS-Reverse-Proxy oder ein vergleichbarer TLS-Endpunkt vor dem Web-Container.

## Konfiguration und Start

1. Eine lokale Konfigurationsdatei anlegen:

   ```sh
   cp .env.docker.example .env
   ```

2. `.env` bearbeiten:
   - `POSTGRES_PASSWORD` durch ein langes, URL-sicheres Passwort ersetzen. Ein Hex-Wert lässt sich beispielsweise mit `openssl rand -hex 32` erzeugen.
   - Für `VITE_CLERK_PUBLISHABLE_KEY`, `CLERK_PUBLISHABLE_KEY` und `CLERK_SECRET_KEY` gültige Schlüssel der gewünschten Clerk-Instanz eintragen. Die Publishable Keys müssen zur gleichen Clerk-Instanz gehören.
   - Optional `CLERK_BOOTSTRAP_ADMIN_EMAIL` auf die verifizierte E-Mail-Adresse des ersten globalen Administrators setzen.
   - Bei Veröffentlichung über HTTPS sicherstellen, dass der vorgelagerte Proxy `X-Forwarded-Host` und `X-Forwarded-Proto` korrekt weitergibt.

   `.env` enthält Zugangsdaten und ist von Git sowie vom Docker-Build-Kontext ausgeschlossen. Den `VITE_CLERK_PUBLISHABLE_KEY` beim Image-Build als öffentlich eingebetteten Browserwert behandeln; niemals einen Secret Key als Vite-Variable eintragen.

3. Images erstellen:

   ```sh
   docker compose build
   ```

4. Datenbankschema explizit anwenden:

   ```sh
   docker compose --profile tools run --rm migrate
   ```

   Dieser Schritt nutzt Drizzle Kit und muss auch nach relevanten Schemaänderungen ausgeführt werden. Er läuft absichtlich nicht automatisch beim Start der API, damit ein App-Neustart nicht eigenständig Schemaänderungen an der Datenbank vornimmt. Schemaänderungen vor dem Einsatz an produktiven Daten prüfen und die Datenbank sichern.

5. App starten:

   ```sh
   docker compose up -d
   ```

   Die App ist danach standardmäßig unter `http://localhost:8088` erreichbar. Den Host-Port mit `APP_PORT` ändern.

## Betrieb

```sh
docker compose ps
docker compose logs -f web api db
docker compose stop
docker compose up -d
```

Das PostgreSQL-Volume bleibt bei `docker compose down` erhalten. `docker compose down -v` löscht das Volume und damit die gespeicherten Projektdaten unwiderruflich; diesen Befehl nur bewusst nach einer Sicherung verwenden.

Eine einfache SQL-Sicherung lässt sich so erstellen:

```sh
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > constructx-backup.sql
```

## Hinweise zur Anmeldung

Clerk verarbeitet Anmeldung und Sitzung; die Datenbank speichert Projekt- und Unternehmensdaten, nicht Clerk-Passwörter. Die App benötigt daher weiterhin eine erreichbare und passend konfigurierte Clerk-Instanz. Vor dem Einsatz außerhalb von Replit prüfen, dass die verwendeten Schlüssel, erlaubten Domains, E-Mail-Verifizierung und Anmeldeanbieter für die selbst gehostete Domain funktionieren. Replit-gebundene Schlüssel oder Auth-Konfigurationen sind nicht automatisch auf eine externe Docker-Installation übertragbar.

## Aktualisierung

Nach Codeänderungen Images neu bauen und starten:

```sh
docker compose build
docker compose --profile tools run --rm migrate
docker compose up -d
```

Ein Datenbank-Backup vor Schemaänderungen aufbewahren. Den PostgreSQL-Dienst nicht ohne geplanten Backup- und Wiederherstellungsweg aktualisieren.
