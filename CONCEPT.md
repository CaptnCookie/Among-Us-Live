# 🚀 Among Us Live — Spielkonzept

Ein reales Unter-uns-Partyspiel: Alle Spieler sind physisch im selben Raum (Wohnung, Jugendraum, Büro), jedes Gerät ist ein „Raumschiff-Bildschirm". Die App verwaltet Rollen, Aufgaben, Sabotagen, Meetings und Sieger automatisch — **kein Spielleiter nötig**.

## 🖥️ Der Host-Laptop (Game Master)

Der Laptop ist **kein Spieler**, sondern Server + Leitstand:

- Eröffnet über `/host` eine Lobby mit 4-stelligem Raumcode
- Zeigt den Join-QR-Code zum Scannen und eine **druckbare QR-Stationstafel** (Stationen A–H). Unter jedem Stations-QR steht die Liste der Aufgaben, die an dieser Station erledigt werden – jede Aufgabe hat eine feste Station, das Blatt passt also dauerhaft zum Spiel. Team-Aufgaben sind mit 👥 markiert; eigene Aufgaben werden zufällig verteilt.
- Live-Dashboard: Aufgabenfortschritt (Balken + x/y), Session-Timer, lebende Spieler & Geister, Alarm-Warnung, Hack-Fenster-Hinweis
- Startet das Spiel, stellt Regeln ein (Impostor-Anzahl, Aufgaben pro Crew, Session-Dauer, Diskussions-/Wahlzeit, Sonderrollen, eigene Aufgaben), ruft „Zurück zur Lobby" auf
- Wird vom Impostor gehackt → dort wird das Verteidigungsspiel gespielt (siehe unten)
- Nach Fenster schließen wieder automatisch mit dem Raum verbunden (Host-Token)

## 👥 Rollen

| Rolle | Ziel |
|---|---|
| **Crewmate** | Alle Aufgaben erledigen oder alle Impostor rausschmeißen |
| **Impostor** (1+, einstellbar) | Crew durch Antippen eliminieren (mit Kill-Abklingzeit, Standard 30 s), bis Parität herrscht — oder die Zeit ablaufen lassen |
| **Jester** *(optional)* | Eigenes Team: gewinnt, wenn er **rausgewählt** wird — täuscht mit Fake-Aufgaben verdächtiges Verhalten vor |
| **Doctor** *(optional)* | Darf **einmal** pro Spiel einen Spieler schützen (Antippversuch wird blockiert) |
| **Sheriff** *(optional)* | Darf **einmal** schießen — trifft er einen Unschuldigen, fliegt er selbst raus und die Crew verliert |
| **Scientist** *(optional)* | Darf **3× pro Runde** den Vitals-Scanner benutzen: zeigt ihm, wer noch lebt und wer Geist ist |
| **Geist** | Getaffte Spieler bleiben im Spiel: erledigen weiter Aufgaben, dürfen aber nicht wählen |

## 🗺️ Ablauf

1. **Lobby** — Laptop erstellt Raum, alle joinen per Name + Code oder QR-Scan (Raumcode wird beim QR-Scan vorausgefüllt). Einstellungen am Laptop.
2. **Start** — Rollen und Aufgaben werden automatisch verteilt (Reveal-Animation mit Sound).
3. **Spielphase** — Crewmate geht physisch zu seiner Station, **scannt den QR-Code** (oder tippt den Code manuell ein). Der Impostor tut so, als hätte er Aufgaben, und nutzt seine Werkzeuge.
   - **Beobachtungs-Aufgaben** — zählen, lesen, Uhrzeit ablesen: nutzen echte Orte im Raum
   - **Team-Aufgaben** — einige Aufgaben (einstellbar, Standard 1) gehören **zwei Crewmitgliedern zusammen**: Beide müssen an derselben Station scannen, erst dann zählt die Aufgabe. Der Partner bekommt eine Meldung, sobald der andere gescannt hat.
   - **Gemeinsame Aufgaben** — 1–2 Aufgaben (einstellbar, Standard 1), die **alle Crewmitglieder** haben (mit 🌍 markiert). Der Impostor kennt sie nicht — wer im Meeting nicht mitreden kann, fliegt auf. Seine Fake-Aufgaben enthalten sie nie.
4. **Meetings** — **Leichen**: Getaffte hinterlassen an ihrer letzten Aufgaben-Station eine Leiche. „Report" erfordert, dass man zur Leiche geht und **deren Stations-QR scannt** (Leichen ohne bekannte Station können von jeder Station aus gemeldet werden). Pro Spieler gibt es **1 Notfall-Meeting** (von überall), und nach jedem Meeting gilt eine kurze Abklingzeit. Persönliche Diskussion (Standard 2 Min), dann Abstimmung auf den Handys (Standard 45 s). Mehrheit fliegt raus, bei Gleichstand/Stimmen-Freiheit geht es weiter. Getaffte bestätigen auf dem Handy und werden Geister – oder lehnen mit „Nicht getaggt!“ ab; dann wird der Kill annulliert, der Kill-Cooldown des Impostors bleibt aber verbraucht.
5. **Spielende** — Sieger-Bildschirm mit Begründung, dann zurück zur Lobby für die nächste Runde (gleiche Spieler, neue Rollen).

## 🔧 Impostor-Werkzeuge

- **Kill-Abklingzeit** — nach jedem Antippversuch (und bei Spielstart) 30 s Sperre (einstellbar)
- **Sabotage-Abklingzeit** — 20 s zwischen zwei Sabotagen
- **Falscher Alarm** — blockiert alle Aufgaben, bis ein Crewmitglied am richtigen Ort (Station wird angezeigt) den QR-Code scannt
- **Aufgaben sperren** — einzelne Aufgaben für 60 s sperren
- **Fake-Aufgaben** — der Impostor (und der Jester) bekommt eine Schein-Aufgabenliste und tut normal
- **Laptop-Hack** 🖥️ — regelmäßig öffnet sich ein **Hack-Fenster (12 s)**: Der Impostor sieht auf seinem Handy einen 4-stelligen Code und kann den Laptop **aus der Ferne hacken**. Gelingt es, sind **alle Aufgaben 30 s blockiert**. Rettung: Am Host-Laptop wird das **Space-Shooter-Minigame** gespielt (8 Asteroiden abschießen, 3 Leben, Maus oder Pfeiltasten) — Sieg = Hack abgewehrt.

## 🏆 Gewinnbedingungen

- **Crew gewinnt:** alle Aufgaben erledigt · alle Impostor rausgewählt/erschossen. Der Sheriff kann einmal schießen: trifft er den letzten Impostor, gewinnt die Crew sofort; trifft er einen von mehreren, startet ein Meeting („Der Sheriff hat geschossen!“); trifft er einen Unschuldigen, wird der Sheriff selbst Geist.
- **Geheimhaltung:** Der Impostor sieht nur andere Impostor – die Identität von Jester, Doctor und Sheriff bleibt vor ihm verborgen.
- **Geister** (Crew UND Impostor) dürfen nicht mehr töten/wählen; Crew-Geister erledigen weiter echte Aufgaben
- **Impostor gewinnt:** gleich viele lebende Impostor wie Crew · Session-Timer (Standard 12 Min) läuft ab
- **Jester gewinnt allein:** er wird rausgewählt

## ⚙️ Standard-Einstellungen

1 Impostor · 4 Aufgaben pro Crew · 1 Team-Aufgabe · 1 gemeinsame Aufgabe · 12 Min Session · 2 Min Diskussion · 45 s Wahl · Sonderrollen aus · eigene Aufgaben (bis 20) optional mischbar

## 🛠️ Technik

- Monorepo: `shared` (Typen, Stationen, Aufgaben-Paket EN/DE), `server` (Express + Socket.IO, komplette Spiellogik), `client` (React/Vite, Kamera-QR-Scanner, Canvas-Minigame, Animationen)
- Handy und Laptop verbinden sich über das lokale Netzwerk oder Internet; automatischer Rejoin per Session-Token
- Hintergrundmusik läuft nur auf dem Host-Laptop (Leitstand), die Handys spielen nur Soundeffekte
- Englisch + Deutsch umschaltbar, Soundeffekte + Hintergrundmusik (Meeting, Alarm, Tag, Aufgabe, Reveal)
- 33 Unit-Tests + Smoke-Test mit 36 Checks simulieren komplette Spiele
