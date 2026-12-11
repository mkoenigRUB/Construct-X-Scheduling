# Anmeldung und Projektzugriff

Die Anwendung verwendet Clerk für Registrierung, E-Mail-Bestätigung, Anmeldung,
Abmeldung und Passwortwiederherstellung. Entwicklungs- und Produktionskonten
werden von Clerk getrennt verwaltet.

## Ersten Administrator einrichten

1. Setzen Sie in der jeweiligen Umgebung `CLERK_BOOTSTRAP_ADMIN_EMAIL` auf die
   E-Mail-Adresse des vorgesehenen ersten Administrators.
2. Registrieren Sie in genau dieser Clerk-Umgebung ein Konto mit dieser Adresse
   und bestätigen Sie die E-Mail-Adresse.
3. Melden Sie sich mit dem Konto an. Beim ersten authentifizierten API-Aufruf
   wird die globale Administratorrolle atomar und wiederholbar vergeben.

Es gibt kein Standardpasswort und keine fest codierte Benutzer-ID. Eine
bereits vergebene erste Administratorrolle kann nicht durch Ändern der
Umgebungsvariable auf ein anderes Konto übertragen werden. Weitere globale
Administratoren verwaltet ein bestehender Administrator nicht über die
Projektrollen; sie müssen kontrolliert über die Datenbankverwaltung eingerichtet
werden.

Beim Bootstrap erhält der Administrator die Projektverantwortung für alle
vorhandenen Projekte. Die bisherige Absender-BPN wird in sein persönliches
Profil übernommen. Der alte Datensatz bleibt als Rückfall- und Migrationsquelle
erhalten. Neue Projekte werden in derselben Datenbanktransaktion mit einer
Projektverantwortlichen-Mitgliedschaft angelegt.

## Projektrollen

- **Projektverantwortliche** und **Bearbeitende** dürfen Projektdaten ändern.
- **Lesende** dürfen Projektpläne aufrufen und Importvorschauen erstellen.
- Globale Administratoren dürfen alle Projekte verwalten.

Projektlisten und Dashboardzusammenfassungen werden auf die Mitgliedschaften des
angemeldeten Kontos beschränkt. Projekt- und Änderungsrouten prüfen die
Berechtigung erneut auf dem Server.

## Datenbankschema

Die Schemaänderung ergänzt Benutzer-, persönliches BPN- und
Projektmitgliedschaftstabellen, ohne vorhandene Projekt- oder
Profilzeilen zu löschen. Der Post-Merge-Schritt führt `pnpm --filter db push`
aus. Verwenden Sie die bestehende Datenbank; migrieren oder ersetzen Sie sie
nicht.
