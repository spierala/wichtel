# Projekt-Spezifikation: Werbefreie Wichtel-Web-App (1-Link-Modell)

## 1. Produktprinzipien & Scope
- Modernes, werbefreies, ruhiges Online-Wichtel-Tool (Mobile-First, zentriertes Karten-Layout `max-w-lg`, warmes Editorial-Design).
- **Nur klassisches Wichteln** (kein Schrottwichteln).
- **Zero-Account, Zero-Cookie & Zero-E-Mail:** Keine Registrierung, keine Cookies, kein `localStorage`, keine E-Mail-Abfrage.
- **Messenger-neutrales Teilen:** Nutzt `navigator.share` mit Zwischenablage-Fallback (keine hart verdrahteten WhatsApp-Buttons).
- **Datenschutz:** Automatische Löschung abgeschlossener Runden 14 Tage nach dem Event-Datum.
- **Visuelle Referenz:** Warme Papier-Optik (`#FAF7F2` Hintergrund, `#FFFFFF` Karten, `#14453D` Tannengrün, `#C85A32` Terrakotta, Serif-Überschriften `Fraunces` + UI-Sans `Plus Jakarta Sans`).

## 2. Kern-Flows & Sicherheitsmodell
1. **Runde erstellen (Organisator):**
   - Eingabe: Rundentitel, Budget, Event-Datum.
   - Ergebnis: Genau **ein öffentlicher Runden-Link** (`/r/:slug`) für alle Teilnehmenden + **ein geheimer Admin-Link** (`/r/:slug/admin/:adminToken`) nur für den Organisator (mit Button zum Sichern/Kopieren).
2. **Selbst-Beitritt über den Runden-Link (`/r/:slug`):**
   - Teilnehmende tragen ihren Namen, optional Wunschzettel / No-Gos sowie **optional eine 4-stellige PIN** ein (*„Leer lassen = ohne PIN direkt öffnen“*).
   - PINs werden im Backend ausschließlich gesalzen und gehasht gespeichert (`crypto.scryptSync`).
   - Sobald ausgelost wurde, schaltet `/r/:slug` automatisch vom Beitrittsformular auf die Los-Auswahl um.
3. **Admin-Lobby (`/r/:slug/admin/:adminToken` – strikt ohne Spoiler):**
   - Übersicht aller Teilnehmenden mit Status (`PIN aktiv` vs. `Ohne PIN`) und Button **`PIN entfernen`** (setzt `pin_hash = NULL`, falls jemand seine PIN vergessen hat – ohne dass der Admin jemals `drawn_participant_id` sieht).
   - Paarausschlüsse (`A darf nicht B ziehen`) inklusive Live-Prüfung per Backtracking, ob eine gültige Auslosung noch möglich ist.
   - Start der Auslosung (zufälliges Backtracking-Derangement).
4. **Los aufdecken & anonymer Rückkanal (`/r/:slug` nach Auslosung):**
   - Teilnehmende tippen auf ihren Namen in der Liste:
     - **Mit PIN:** PIN-Abfrage vor dem Aufdecken.
     - **Ohne PIN:** Kurze Identitäts-Bestätigung (*„Bist du sicher, dass du [Name] bist?“*) gegen versehentliches Antippen.
   - Nach dem Öffnen erscheint der gezogene Name samt Wunschzettel/No-Gos sowie ein **anonymer 2-Wege-Chat** (Wichtel fragt Wichtelkind + Wichtelkind kann anonym antworten).

## 3. Tech-Stack & Deployment-Architektur
- **Ziel-Server (Host Europe Ubuntu / Plesk):** **Node.js 18** + **Express v4** + **SQLite** (`better-sqlite3`, WAL-Modus, Foreign Keys aktiv).
- **Frontend:** **Angular** (Standalone Components, Signals, Tailwind CSS, `target: ES2022`). Das Frontend wird lokal gebaut (`ng build`) und als statisches Bundle über Express (mit SPA-Fallback auf `../index.html`) ausgeliefert, sodass auf dem Server kein modernes Node für den Build nötig ist.
- **Lokale Entwicklung:** Angular Dev-Server mit `proxy.conf.json` (`/api` → `http://127.0.0.1:3010`).