import type { HelpMessages } from '../i18n-help.ts';
const de: HelpMessages = {
  title: 'Hilfe',
  breadcrumbs: 'Aktuelle Position',
  topicsLabel: 'Hilfsthemen',
  link: 'Hilfe',
  openFull: 'In der Hilfe öffnen',
  onThisPage: 'Auf dieser Seite',
  topics: {
    start: {
      title: 'Erste Schritte',
      lead: 'Starte Tokenbook im Projektordner und wähle die Quelle deiner Tokens.',
      blocks: [
        {
          id: 'run',
          title: 'Erster Start',
          steps: [
            'Mit `npm install --prefix .tokenbook tokenbook` bleiben die Abhängigkeiten deiner App unverändert. Ersetze in den folgenden Befehlen `npx tokenbook` durch `npx --prefix .tokenbook tokenbook`.',
            'Fehlt `tokenbook.config.json`, führe `npx --prefix .tokenbook tokenbook init` aus. Öffne die URL aus dem Terminal und wähle Sprache und Token-Quelle. Mit `--terminal` beantwortest du die Fragen im Terminal.',
            'Ist das Projekt bereits konfiguriert, starte `npx --prefix .tokenbook tokenbook dev`. Öffne die URL aus dem Terminal. Die Standardadresse ist `http://localhost:3000`.',
          ],
        },
        {
          id: 'sources',
          title: 'Token-Quelle wählen',
          list: [
            'Gib unter „Startpaket“ einen Hex-Farbwert ein und entscheide, ob du ein dunkles Theme brauchst. Klicke auf „Startpaket erstellen“, falls die Schaltfläche erscheint.',
            'Wähle unter „Projektdateien“ die gefundenen Dateien oder gib einen Pfad wie `design/*.json` ein. Wähle die gewünschten Themes aus `design/themes/`. Klicke auf „Verbinden“. Tokenbook entfernt unveränderte Dateien des Startpakets.',
            'Prüfe unter „Figma oder Tokens Studio“ die Liste und klicke auf „Dateien schreiben“. Separat gespeicherte Dateien kannst du unter „Projektdateien“ verbinden.',
            'Gib unter „Stile im Code“ die Ordner an und klicke auf „Werte suchen“. Prüfe die Liste. „Tokens erstellen“ schreibt die Werte nach `tokens/extracted.json`.',
          ],
          related: {
            topic: 'tokens',
            block: 'import',
            label: 'Import prüfen und Dateien schreiben',
          },
        },
        {
          id: 'folders',
          title: 'Projektdateien',
          list: [
            '`tokenbook.config.json` enthält Einstellungen und Dateipfade. Gib Pfade relativ zum Ordner dieser Datei an.',
            'In `tokens/` liegen die Quelldateien der Tokens. Das Startpaket legt die Theme-Dateien in `tokens/themes/` ab.',
            'Verwende `rules/` für Richtlinien, `pages/` für Markdown-Seiten und `tokenbook-changes/` für das Änderungsprotokoll.',
          ],
        },
        {
          id: 'result',
          title: 'Token finden',
          text: [
            'Drücke `/`, Strg+K oder ⌘K. Gib einen Namen, eine CSS-Variable oder einen Wert ein. Prüfe bei Farben und Größen auch ähnliche Werte.',
            'Wähle mit den Pfeiltasten einen Treffer und drücke die Eingabetaste. Im Katalog öffnet ein Klick auf eine Kachel die Token-Karte.',
            'Vergleiche die Werte der Themes und kopiere den Code aus der Karte. Mit ← und → wechselst du zur benachbarten Karte. Esc schließt sie.',
          ],
        },
        {
          id: 'edit',
          title: 'Änderungen veröffentlichen',
          text: [
            'Im Modus `dev` speichert der Editor Änderungen in den Projektdateien. Prüfe sie in Git.',
            'Führe `npx tokenbook build` aus und lade den Inhalt von `tokenbook-static/` auf deinen Webserver hoch. Die veröffentlichte Website ist schreibgeschützt.',
          ],
        },
      ],
    },
    tokens: {
      title: 'Tokens',
      lead: 'Erstelle Tokens im Editor, verbinde JSON-Dateien oder importiere Tokens aus anderen Formaten.',
      blocks: [
        {
          id: 'manage',
          title: 'Token erstellen, bearbeiten oder löschen',
          text: [
            'Klicke unter „Tokens“ auf „Token erstellen“. Gib einen Pfad wie `space.card.gap` an und lege Typ, Datei und Wert fest.',
            'Öffne die Karte und klicke auf „Bearbeiten“. Der Basiswert gilt für alle Themes ohne eigenen Wert.',
            'Beim Umbenennen aktualisiert Tokenbook die Verweise in Tokens und Richtlinien. Suche im Projektcode nach dem alten Namen.',
            'Prüfe vor dem Löschen die Verweise auf das Token. Verweist `legacyFill` auf `fill`, ändere zuerst den Verweis in `legacyFill`. Aktualisiere Richtlinien und Seiten. „Token löschen“ entfernt das Token aus der Basis und allen Themes.',
          ],
        },
        {
          id: 'format',
          title: 'Token-Format',
          text: [
            'Verwende JSON nach DTCG 2025.10. Trage den Wert in `$value` ein. Lege `$type` pro Token oder einmal für die ganze Gruppe fest.',
          ],
          code: '{\n  "color": {\n    "$type": "color",\n    "blue": {\n      "600": {\n        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }\n      }\n    }\n  }\n}',
        },
        {
          id: 'where',
          title: 'JSON-Dateien verbinden',
          text: [
            'Ergänze den Dateipfad unter `source` in `tokenbook.config.json`. Das Muster `tokens/*.json` erfasst nur JSON-Dateien direkt in `tokens/`, keine Unterordner.',
            'Lege abweichende Werte separat unter `themes` fest. Prüfe das Ergebnis mit `npx tokenbook check`.',
          ],
        },
        {
          id: 'refs',
          title: 'Auf ein anderes Token verweisen',
          text: [
            'Setze `$value` auf einen Pfad in geschweiften Klammern wie `{color.blue.600}`. Ändert sich die Farbe im dunklen Theme, ändert sich auch der Wert des verweisenden Tokens.',
            'Mit `$ref` und einem JSON Pointer liest du ein Feld innerhalb eines Werts aus. Mit `$extends` erbst du eine Gruppe. Bearbeite geerbte Werte in der Ursprungsgruppe.',
          ],
        },
        {
          id: 'themes',
          title: 'Theme hinzufügen',
          text: [
            'Verwende dieselben Pfade wie in der Basis. Gib nur die Werte an, die in diesem Theme abweichen.',
            'Öffne „Einstellungen → Aussehen → Themes“. Klicke auf „Theme hinzufügen“, gib Namen und Dateipfad ein und speichere. Vergleiche die Werte in der Token-Karte.',
          ],
        },
        {
          id: 'foreign',
          title: 'Formatkompatibilität',
          text: [
            'Tokenbook liest Style-Dictionary-Dateien mit `value` und `type` sowie Werte wie `#2563eb` und `16px`. Der Befehl `check` prüft nach DTCG und kann diese Einträge beanstanden.',
            'Bei flachen Schlüsseln wie `button-primary-hover` ergänze `"nameSeparator": "-"` in der Konfiguration. Die Website gruppiert das Token und behält den Namen der CSS-Variablen bei.',
          ],
        },
        {
          id: 'import',
          title: 'Tokens importieren',
          steps: [
            'Öffne „Einstellungen → Import“. Wähle ein Format, lade eine Datei hoch oder füge den Inhalt ein. Klicke auf „Importvorschau“. Für den direkten Import aus Figma wähle „Aus Figma abrufen“.',
            'Klicke nach einem Ordnerwechsel auf „Vorschau aktualisieren“. Prüfe, welche Dateien Tokenbook anlegt oder überspringt. Vorhandene Dateien bleiben unverändert.',
            'Lass „Zum Projekt hinzufügen“ aktiviert, um Dateien und Themes in die Konfiguration aufzunehmen. Für eine separate Kopie wähle einen neuen Ordner und deaktiviere die Option.',
            'Klicke auf „Dateien schreiben“. Prüfe das Ergebnis und den Zielordner.',
          ],
        },
        {
          id: 'check',
          title: 'Änderungen prüfen',
          text: [
            'Führe `npx tokenbook check` aus. Suche im Bericht nach Datei und Token. Korrigiere Typ, Wert oder Verweis und wiederhole die Prüfung.',
            'Führe vor dem Push `npx tokenbook build --check` aus. Der Befehl prüft Tokens und Kontrast und testet den Build in einem temporären Ordner. Der aktuelle Build bleibt erhalten.',
            'Mit `--strict` schlagen beide Befehle auch bei Warnungen zur Token-Validierung fehl.',
          ],
        },
      ],
    },
    rules: {
      title: 'Regeln',
      lead: 'Erkläre in den Regeln, welche Tokens sich für welche Aufgaben eignen.',
      blocks: [
        {
          id: 'add',
          title: 'Regel hinzufügen',
          text: [
            'Öffne „Richtlinien“ oder einen Bereich unter „Tokens“. Klicke auf „Regel hinzufügen“, wähle Bereich, Gruppe oder Token, schreibe die Regel und speichere.',
            'Um eine Regel von Hand anzulegen, erstelle eine Markdown-Datei in `rules/`.',
          ],
        },
        {
          id: 'names',
          title: 'Dateinamen',
          list: [
            '`index.md` für allgemeine Regeln auf der Übersichtsseite.',
            '`colors.md` für den Bereich mit der ID `colors`.',
            '`color.text.md` für die gleichnamige Gruppe oder das gleichnamige Token.',
          ],
        },
        {
          id: 'write',
          title: 'Regel schreiben',
          text: [
            'Erkläre, wann das Token passt und welche Alternativen es gibt. Mit `{color.fg.default}` verlinkst du in Markdown auf die Karte. In Codeblöcken bleiben Verweise reiner Text.',
          ],
          code: '## Empfohlen\n\n- {color.bg.default} mit {color.fg.default} verwenden.\n\n## Vermeiden\n\n- Farben direkt aus der Palette verwenden.',
        },
        {
          id: 'pages',
          title: 'Seite zum Menü hinzufügen',
          steps: [
            'Erstelle `pages/usage.md` und beginne mit `# Using tokens`. Diese Überschrift erscheint im Menü.',
            'Setze den Token-Namen in geschweifte Klammern, etwa `{color.text.primary}`, um auf die Karte zu verlinken.',
            'Öffne „Einstellungen → Veröffentlichung → Seiten“. Prüfe, ob `pages/*.md` deine Datei erfasst. Speichere die Änderungen und teste den Link auf der Seite.',
          ],
        },
      ],
    },
    audit: {
      title: 'Audit',
      lead: 'Prüfe Kontraste, Skalen und die Verwendung von Tokens im Code.',
      blocks: [
        {
          id: 'read',
          title: 'Bericht lesen',
          list: [
            '„Verstoß“ bedeutet, dass der Kontrast unter dem Grenzwert liegt. Passe die Farben an und wiederhole die Prüfung.',
            'Bei „Prüfen“ sieh dir an, wie das Token in der Oberfläche eingesetzt wird. Passt der Wert zum Einsatzzweck, behalte ihn bei.',
            '„In Ordnung“ bedeutet, dass die Prüfung keine Probleme ergeben hat.',
          ],
        },
        {
          id: 'text',
          title: 'Textkontrast',
          text: [
            'Für WCAG AA muss der Kontrast bei normalem Text mindestens 4,5:1 und bei großem Text mindestens 3:1 betragen. Prüfe das Farbpaar in jedem Theme.',
            'Tokenbook bildet Farbpaare anhand der Token-Namen. Eigene Text- und Hintergrundpaare legst du unter `contrast` in der Konfiguration fest.',
          ],
        },
        {
          id: 'nonText',
          title: 'Kontrast von Rahmen und Symbolen',
          text: [
            'Prüfe im betroffenen Theme, ob wichtige Rahmen, Symbole und Fokusmarkierungen gegenüber der angrenzenden Farbe mindestens 3:1 erreichen.',
          ],
        },
        {
          id: 'apca',
          title: 'APCA und WCAG vergleichen',
          text: [
            'Vergleiche für dieselbe Text- und Hintergrundfarbe die Ergebnisse von APCA und WCAG. Prüfe, welche Schriftgrößen passen. Weichen die Ergebnisse ab, schau dir den Text in der Oberfläche an.',
          ],
        },
        {
          id: 'graph',
          title: 'Verweise auf die Palette',
          text: [
            'Prüfe, welche Farben andere Tokens verwenden. Bevor du eine Farbe ohne Verweise entfernst, suche im Code nach direkten Verwendungen.',
          ],
        },
        {
          id: 'cvd',
          title: 'Statusfarben',
          text: [
            'Vergleiche die Farben für Erfolg, Fehler und Warnungen in den Simulationen für Farbsehschwächen. Sind sie schwer zu unterscheiden, ergänze Text oder Symbole.',
          ],
        },
        {
          id: 'scale',
          title: 'Farbskalen',
          text: [
            'Prüfe Stufen, die aus der Helligkeitsfolge fallen. Vergleiche auch gleich nummerierte Stufen verschiedener Farbskalen.',
          ],
        },
        {
          id: 'grid',
          title: 'Abstände und Typografie',
          text: [
            'Das Audit markiert Abstände außerhalb des 4-px-Rasters und Schriftgrößen unter 12 px. Vergleiche die Ergebnisse mit den Regeln deines Systems.',
          ],
        },
        {
          id: 'system',
          title: 'Zustände und Themes',
          text: [
            'Prüfe fehlende Zustände sowie Farben und Schatten, die in allen Themes gleich bleiben. Das Audit markiert auch Fokusringe unter 2 px und fehlende Varianten für reduzierte Bewegung.',
          ],
        },
        {
          id: 'usage',
          title: 'Tokens im Code finden',
          text: [
            'Öffne „Einstellungen → Audit → Verwendung im Code“. Gib die Ordner relativ zur Konfigurationsdatei an und speichere. Für eine einmalige Suche führe `npx tokenbook usage ./src` aus.',
            'Der Bericht zeigt Verweise auf CSS-Variablen sowie passende Hex-Farben und Pixelwerte. Prüfe vor dem Löschen eines Tokens, ob alle relevanten Ordner erfasst wurden.',
            'Schlägt der Bericht `size.8` für `8px` vor, prüfe die Codezeile und öffne die Token-Karte. Passt das Token in jedem Theme zu dieser Eigenschaft?',
          ],
        },
        {
          id: 'cli',
          title: 'Audit im Terminal ausführen',
          text: [
            'Führe `npx tokenbook audit` aus. Bei Kontrastverstößen endet der Befehl mit Code 1. Mit `--json` erhältst du das Ergebnis als JSON.',
          ],
        },
        {
          id: 'off',
          title: 'Prüfung deaktivieren',
          text: [
            'Deaktiviere die Prüfung unter „Einstellungen → Audit → Audit-Prüfungen“ und speichere. Auch `npx tokenbook audit` überspringt diese Prüfung.',
          ],
        },
      ],
    },
    ai: {
      title: 'Für KI',
      lead: 'Wähle in den Einstellungen ein Modell oder gib einem externen Assistenten Kontextdateien und MCP-Zugriff.',
      blocks: [
        {
          id: 'assistant',
          title: 'KI-Assistenten verbinden',
          steps: [
            'Öffne „Einstellungen → KI“. Klicke auf der Karte des Assistenten auf „KI verbinden“ und wähle den Anbieter.',
            'Klicke bei Bedarf auf „API-Schlüssel anfordern“. Kopiere die Vorlage aus dem Dialog in `.env.local` neben `tokenbook.config.json`. Füge den Schlüssel hinter dem Gleichheitszeichen ein. Schließe die Datei von Git aus. Das Beispiel zeigt OpenAI.',
            'Gib für einen eigenen Server `AI_BASE_URL` und `AI_API_KEY` an. Für einen lokalen Server genügt `AI_BASE_URL=http://127.0.0.1:11434/v1`.',
            'Speichere die Datei und kehre zum Dialog zurück. „API-Schlüssel gefunden“ bestätigt, dass der Editor den Schlüssel gelesen hat. Er lädt die Modellliste automatisch, ohne Projektdaten zu senden oder eine Antwort zu erzeugen.',
            'Wähle ein Modell. Wenn es die Einstellung unterstützt, lege die Denktiefe mit dem Schieberegler fest. „Auto“ passt die Stufe an die Aufgabe an.',
            'Wähle „Ohne Nachdenken“, um die Funktion zu deaktivieren. Fehlt diese Stufe, probiere ein anderes Modell. Bei „Niedrig“ bleibt sie aktiv.',
            'Klicke auf „Speichern“. Tokenbook speichert die Projektvorgaben in `.tokenbook/ai.json`. Über „Konfigurieren“ kannst du sie ändern.',
            'Ist die Liste nicht verfügbar, prüfe deinen Zugriff und klicke auf „Erneut versuchen“. Das gespeicherte Modell bleibt sichtbar. Ein Eintrag im Katalog garantiert keine Antwort.',
            'Mit dem Schalter auf der Karte deaktivierst du den Assistenten. Beim Deaktivieren oder Anbieterwechsel werden Chat und Entwurf gelöscht. Der Schlüssel bleibt in der Umgebung. Beim erneuten Einschalten gelten das gespeicherte Modell und die Denktiefe.',
          ],
          code: 'OPENAI_API_KEY=your-openai-key',
        },
        {
          id: 'assistant-chat',
          title: 'Modell im Chat wechseln',
          text: [
            'Klicke unten rechts im Editor auf „KI fragen“. Schreibe eine Frage oder wähle ein Beispiel zur aktuellen Seite. Du kannst die Frage vor dem Senden bearbeiten.',
            'Wähle unten im Eingabefeld ein Modell desselben Anbieters und, falls verfügbar, daneben die Denktiefe. Die Auswahl gilt ab der nächsten Nachricht nur für diesen Chat.',
            'Eine einzelne Stufe ist fest vorgegeben. Bei „Modellvorgabe“ entscheidet der Anbieter. Erscheint nach einem Modellwechsel „Bestätigen“, prüfe die Einstellung vor dem Senden.',
            'Gib bis zu 4000 Zeichen ein. Enter sendet die Nachricht, Umschalt+Enter fügt einen Zeilenumbruch ein. Während du wartest, kannst du weiterschreiben. Der Entwurf bleibt auch beim Stoppen oder Wiederholen erhalten.',
            '„Neuer Chat“ löscht den Verlauf, den Entwurf und das angehängte Thema und stellt die Projektvorgaben wieder her. Änderungen aus dem vorherigen Chat kannst du dann nicht mehr rückgängig machen.',
          ],
        },
        {
          id: 'assistant-data',
          title: 'Was das Modell erhält',
          text: [
            'Das Modell erhält deine Frage, Sprache und den Seitentyp. Bei Fragen zu Tokenbook fügt der Assistent einen Auszug aus der lokalen Hilfe hinzu. Der Link unter der Antwort öffnet den Abschnitt. Bei Fragen zu einem Token können dessen Werte mitgesendet werden.',
            'Für Projektaufgaben kann der Assistent bis zu acht der letzten Nachrichten zum aktuellen Projektstand, eine Auswahl sichtbarer Tokens und Regeln, Audit-Ergebnisse und ausgewählte Änderungen mitsenden. Es gelten die Veröffentlichungs- und Kontexteinstellungen.',
            'Beim Erstellen einer Beschreibung oder Regel wird auch der ungespeicherte Entwurf gesendet. Prüfe, ob du diese Daten teilen darfst. Gib keine Schlüssel im Chat ein.',
          ],
        },
        {
          id: 'assistant-use',
          title: 'Vorschlag prüfen',
          steps: [
            'Wähle „KI fragen“ auf der Token-Karte, „Korrektur vorschlagen“ im Audit oder „Änderungen erklären“ im Änderungsprotokoll. Prüfe die Frage und sende sie ab. Das Kreuz neben dem Thema entfernt es aus der Anfrage.',
            'Schlägt das Modell einen Wert vor, klicke auf „Änderung prüfen“. Vergleiche Werte, betroffene Tokens und erwartete Audit-Ergebnisse. Die Datei bleibt vorerst unverändert.',
            '„Änderung anwenden“ aktualisiert eine Definition. „Änderung rückgängig machen“ stellt im selben Chat den vorherigen Wert wieder her, solange sich das Projekt nicht weiter geändert hat. Frage bei einem Konflikt erneut.',
            'Übernimm Beschreibungen und Regeln ins Formular, bearbeite sie und speichere. Änderst du den Text während der Wartezeit, wird die Anfrage abgebrochen.',
          ],
        },
        {
          id: 'files',
          title: 'KI-Kontextdateien',
          list: [
            '`llms.txt` enthält eine Übersicht und Links.',
            '`llms-full.txt` bündelt den ausführlichen Kontext in einer Datei.',
            '`tokens.md` listet Tokens in Markdown auf. `tokens.json` enthält strukturierte Daten.',
            '`DESIGN.md` fasst das Designsystem zusammen.',
          ],
        },
        {
          id: 'update',
          title: 'Dateikopien aktualisieren',
          text: [
            'Beim Speichern von Tokens, Richtlinien, Einstellungen oder Importen aktualisiert der Editor die Kopien. Sie liegen standardmäßig im Build-Ordner. Ändere den Pfad unter „KI-Kontext“ oder „Einstellungen → KI“.',
            'Hast du die Quellen außerhalb des Editors geändert, sichere zuerst manuelle Änderungen an den Kopien. Klicke auf „Kopien aktualisieren“. Tokenbook überschreibt die ausgewählten Dateien und zeigt an, welche sich geändert haben.',
            'Meldet der Editor einen Fehler beim Aktualisieren der Kopien, sind deine Änderungen bereits gespeichert. Prüfe Pfad und Schreibrechte und versuche es erneut.',
            'Für einen einmaligen Export in einen anderen Ordner führe `npx tokenbook context --out docs-context` aus.',
          ],
        },
        {
          id: 'mcp',
          title: 'MCP-Client verbinden',
          steps: [
            'Aktiviere unter „Einstellungen → KI → MCP-Server“ den Server und wähle die Tools. Teste ihn lokal mit `npx tokenbook mcp --port 3100`.',
            'Gib die URL aus dem Terminal in einen Client ein, der MCP über HTTP unterstützt. Öffne im Editor „KI-Kontext → MCP-Server“. Kopiere ein Beispiel aus „Was du fragen kannst“ in den Client. Die Beispiele hängen von den aktivierten Tools ab.',
            'Öffne unter „Agentenaufgaben“ ein Szenario. Der Agent braucht Zugriff auf das lokale Projekt, um Befehle auszuführen und Änderungen mit Git zu vergleichen.',
            'Führe für die Veröffentlichung auf einem Node.js-Server zuerst `npx tokenbook build` und dann `npx tokenbook start --port 8080` aus. Behalte Konfiguration und Quelldateien auf dem Server. Beschränke dort den Zugriff auf private Daten.',
          ],
        },
      ],
    },
    settings: {
      title: 'Einstellungen und Veröffentlichung',
      lead: 'Richte die Dokumentation für dein Team ein und wähle aus, was veröffentlicht wird.',
      blocks: [
        {
          id: 'project',
          title: 'Name der Website, Sprachen und Themes',
          text: [
            'Trage unter „Allgemein“ Name, Beschreibung und Links ein. Wähle unter „Sprachen“ die Standardsprache und aktiviere weitere Sprachen. Die Themes richtest du unter „Aussehen“ ein.',
            'Lade für eine eigene Übersetzung die Vorlage herunter, übersetze die Werte und lade die Datei hoch. Behalte Variablennamen und `#` bei. Ein Beispiel für Englisch ist `{count, plural, one {# token} other {# tokens}}`.',
          ],
        },
        {
          id: 'assistant',
          title: 'KI-Assistent',
          text: [
            'Verbinde unter „KI“ ein Modell oder ändere die Einstellungen. Den Chat öffnest du unten rechts im Editor.',
          ],
          related: {
            topic: 'ai',
            block: 'assistant',
            label: 'Assistenten verbinden und nutzen',
          },
        },
        {
          id: 'generate',
          title: 'Style-Dateien speichern',
          steps: [
            'Öffne „CSS“ und wähle die Formate. Auf den einzelnen Tabs siehst du die Dateivorschau.',
            'Gib Pfade relativ zu `tokenbook.config.json` an, etwa `src/styles/tokens.swift` für SwiftUI und `src/styles/tokens.xml` für Android. Leere Felder werden übersprungen, auch wenn dort ein Beispielpfad steht.',
            'Klicke auf der CSS-Seite auf „Speichern“, um die Dateien zu schreiben. Unter „Einstellungen → Veröffentlichung“ speicherst du nur Formate und Pfade.',
          ],
        },
        {
          id: 'show',
          title: 'Sichtbare Inhalte auswählen',
          text: [
            'Wähle unter „Veröffentlichung“ Token-Bereiche und Seiten. Passe unter „Aussehen“ Menü und Token-Karte an. Speichere und erstelle die Website neu.',
          ],
        },
        {
          id: 'import',
          title: 'Figma-Variablen importieren',
          text: [
            'Setze `FIGMA_TOKEN` mit der Berechtigung `file_variables:read` in `.env.local` neben `tokenbook.config.json`. Starte `npx tokenbook dev` neu.',
            'Gib unter „Import“ die URL oder den Schlüssel der Figma-Datei ein. Speichere die Einstellungen und klicke auf „Aus Figma abrufen“. Ohne API-Zugriff kannst du eine JSON-Datei mit den Variablen hochladen.',
          ],
        },
        {
          id: 'agents',
          title: 'Audit und KI-Kontext',
          text: [
            'Wähle unter „Audit“ die Prüfungen und die zu durchsuchenden Ordner. Lege unter „KI“ fest, welche Kontextdateien, Daten und MCP-Tools verfügbar sein sollen.',
          ],
        },
        {
          id: 'save',
          title: 'Änderungen speichern',
          text: [
            'Klicke auf „Speichern“. Schlägt die Prüfung fehl, korrigiere das angegebene Feld und versuche es erneut.',
            'Hat sich die Datei geändert, öffne „Mit Datei vergleichen“. Mit „Zurücksetzen“ verwirfst du deinen Entwurf und lädst die Einstellungen aus der Datei.',
            'Wähle „Mit meinen Änderungen fortfahren“, um deine Änderungen auf die neueste Version zu übertragen. Prüfe die Listen. Jede bearbeitete Liste ersetzt die entsprechende Liste in der Datei vollständig. Erst „Speichern“ schreibt die Änderungen.',
            'Ist kein Vergleich möglich, kopiere deinen Entwurf, öffne das Formular erneut und übertrage deine Änderungen.',
          ],
        },
        {
          id: 'build',
          title: 'Website erstellen und starten',
          text: [
            'Führe `npx tokenbook build` aus. Lade den Inhalt von `tokenbook-static/` auf einen statischen Webserver hoch. Für einen anderen Ausgabeordner verwende `output` oder `--out`.',
            'Beginne mit einem leeren Ordner oder einem Ordner mit Kontextkopien und `.tokenbook-context`. Bei weiteren Builds bleiben eigene Dateien wie `CNAME` erhalten. Verschiebe bei einem Pfadkonflikt deine Datei und versuche es erneut.',
            'Starte die lokale Vorschau mit `npx tokenbook start --host 127.0.0.1 --no-mcp`. Hast du beim Build `--out` oder `--base-path` verwendet, gib dieselben Optionen beim Start an.',
          ],
        },
        {
          id: 'github',
          title: 'GitHub Pages',
          steps: [
            'Führe für ein neues Projekt `npx tokenbook init --github` aus. Der Befehl fügt einen Workflow hinzu und setzt `basePath` auf den Ordnernamen. Besteht schon eine Konfiguration, ergänze den Workflow von Hand.',
            'Weichen Ordner- und Repositoryname voneinander ab, passe `basePath` an. Wähle auf GitHub Settings → Pages → Source → GitHub Actions.',
            'Der Workflow prüft Tokens bei Pull Requests und veröffentlicht die Website bei jedem Push auf `main`.',
          ],
        },
        {
          id: 'hidden',
          title: 'Ausgeblendete Inhalte',
          text: [
            'In `dev` bleiben ausgeblendete Bereiche und deaktivierte integrierte Seiten sichtbar. Der Build lässt sie aus. Wähle Markdown-Seiten separat unter „Seiten“ aus. Beschränke den Zugriff bei Bedarf auf dem Server.',
          ],
        },
        {
          id: 'versions',
          title: 'Website-Versionen und Änderungsprotokoll',
          text: [
            'Erstelle jede Version in einem eigenen Ordner, zum Beispiel mit `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Veröffentliche sie unter dem angegebenen Pfad und ergänze die URL unter „Einstellungen → Allgemein → Website-Versionen“.',
            'Öffne „Änderungsprotokoll → Arbeitskopie“ und klicke auf „Version ändern“. Gib einen Git-Branch, ein Tag oder einen Commit an und klicke auf „Vergleichen“. Filtere nach Theme, um geänderte Werte und neue Kontrastverstöße zu sehen. Unter „Verlauf“ findest du gespeicherte Einträge.',
            'Öffne auf dem Smartphone „Filter“. Mit „Über Referenz“ findest du Tokens, die einen neuen Wert übernommen haben. Bleibt die Liste leer, klicke auf „Filter zurücksetzen“.',
            'Wähle unter „Komponenten vergleichen“ Beispiel, Breite und Zustand. Aktiviere den Bereich mit `playground` in der Konfiguration. Der Link enthält Git-Revision und Vorschauoptionen. Öffne ihn im selben Projekt mit denselben Dateien, um den Vergleich zu wiederholen.',
          ],
        },
        {
          id: 'snapshots',
          title: 'Komponentenvorschau aufnehmen',
          text: [
            'Installiere Playwright und Chromium. Kopiere den Beispiellink und ersetze damit `URL` in `npx tokenbook snapshots "URL" --out shots-01`. Verwende einen neuen Ordner.',
          ],
        },
        {
          id: 'history',
          title: 'Änderungen protokollieren und Build prüfen',
          text: [
            'Ändern der Editor oder ein Import die Tokens der Website, entstehen Einträge in `tokenbook-changes/`. Führe bei manuellen Änderungen vor dem Commit `npx tokenbook diff --git HEAD --record` aus. Mit `--name 1.2.0` gibst du dem Eintrag einen Namen.',
            'Lade in der CI den Zielbranch des Pull Requests. Führe für `origin/main` den Befehl `npx tokenbook diff --git origin/main --impact --fail-on-new-warnings` aus. Ersetze `origin/main` bei Bedarf durch den tatsächlichen Zielbranch. Neue Warnungen lassen die Prüfung fehlschlagen.',
          ],
          related: {
            topic: 'tokens',
            block: 'check',
            label: 'Build vor der Veröffentlichung prüfen',
          },
        },
      ],
    },
  },
};
export default de;
