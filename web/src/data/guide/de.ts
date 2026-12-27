import type { Guide } from '.'

export const DE: Guide = {
  start: {
    title: 'Der erste Plan',
    parts: [
      'Beim ersten Öffnen zeigt das Programm eine Beispielsendung. «Programm zeigen» im Menü erklärt der Reihe nach die Teile des Bildschirms. Probieren Sie Anzahlen und Maße aus: Nach jeder Änderung entsteht der Plan von selbst neu.',
      { steps: [
        'Wählen Sie im Menü «Dateien», dann «Neue leere Sendung».',
        'Drücken Sie «Aus Excel» und wählen Sie Ihre Liste, oder fügen Sie in Excel kopierte Zeilen auf der Seite ein. Mit «Position hinzufügen» tragen Sie Ware von Hand ein.',
        'Drücken Sie «Fahrzeug wählen» und wählen Sie Ihres.',
        'Lesen Sie den Plan unter «Übersicht» und holen Sie das Ladeblatt mit «Bericht».',
      ] },
      'Auch die Taste F1 öffnet diese Anleitung, und zwar beim Thema, das Sie gerade vor sich haben.',
    ],
  },
  goods: {
    title: 'Die Ladeliste',
    parts: [
      'Das Programm liest .xlsx- und .csv-Dateien, aus Excel kopierte Zeilen und Nachrichten wie „3 Paletten 80x120x145, 612 kg“. Spalten und Einheiten erkennt es selbst; wo es sich irrt, berichtigen Sie die Spalte an ihrem Kopf. Die nächste Liste im selben Aufbau wird so gelesen, wie Sie gewählt haben.',
      'Steht neben einer Menge ein Gewicht und nirgends, wofür es gilt, dann zählt es für ein Stück; kann ein Stück nicht so schwer sein, gilt es als Summe der Zeile und wird geteilt. Das Fenster sagt, was angenommen wurde. Es nennt auch Maße und Gewichte einer Nachricht, die es keiner Ware zuordnen konnte: Vergleichen Sie die Liste mit dem Text, bevor Sie laden.',
      'Ein Tipp auf eine Zeile der Liste öffnet die Einzelheiten:',
      { list: [
        ['«Darf gedreht werden»', '«Aufrecht» dreht den Karton nur auf seinem Boden, wie es aufgedruckte Pfeile verlangen. «Beliebig» legt ihn auch auf die Seite; oft passen dann mehr Kartons hinein.'],
        ['«Auflast»', 'Wie viel Kilogramm ein Karton oben tragen kann. Wissen Sie es nicht, schätzt «Aus der Pappe berechnen» den Wert aus Maß und Sorte der Pappe. Ohne Angabe gilt der Karton als stapelbar bis unter das Dach.'],
        ['«Muss auf dem Boden stehen»', 'Für schwere Stücke, die nicht auf anderer Ware stehen dürfen.'],
      ] },
    ],
  },
  vehicle: {
    title: 'Fahrzeug und Entladereihenfolge',
    parts: [
      'Unter «Fahrzeug wählen» stehen Auflieger, Container, Lkw und Transporter bereit. Ihre Maße und Gewichte sind Beispiele; tragen Sie Innenmaß, Leergewicht und Achslastgrenzen Ihres Fahrzeugs aus Papieren und Datenblatt ein.',
      'Solange «Anzahl» leer ist, nimmt das Programm so viele Fahrzeuge, wie es braucht. Eine Zahl überschreitet es nicht und nennt dann, was übrig bleibt.',
      'Bei mehreren Stopps drücken Sie «Stopp hinzufügen» und wählen für jede Position den Stopp. Sie stehen in der Reihenfolge der Entladung: Was zuerst abgeladen wird, steht nahe der Tür.',
    ],
  },
  rules: {
    title: 'Regeln',
    parts: [
      { list: [
        ['«Zugabe je Karton»', 'Zusätzlicher Platz für Kartons, die gefüllt ausbauchen. Schon eine kleine Zugabe kann eine ganze Reihe kosten: Messen Sie einige volle Kartons und tragen Sie den wirklichen Unterschied ein. Das gilt auch für Paletten: 34 Europaletten passen nur mit 1 cm Rest in einen 13,6-m-Auflieger, mit 10 mm je Palette sind es 33. Füllt eine Ladung die Länge fast ohne Rest, sagt das Programm das neben dem Plan.'],
        ['«Aufliegender Teil des Bodens»', 'Wie viel vom Boden eines Kartons aufliegen muss. «Vollständig» ergibt die standfestesten Stapel und füllt das Fahrzeug manchmal etwas weniger.'],
        ['«Spätere Stopps versperren frühere nicht»', 'Ohne diese Regel wird das Fahrzeug unter Umständen voller, aber an einem Stopp muss vielleicht Ware eines anderen heraus.'],
        ['«Achslastgrenzen einhalten»', 'Bevor eine Achse überladen wird, lädt das Programm weniger.'],
      ] },
    ],
  },
  plan: {
    title: 'Den Plan lesen und ändern',
    parts: [
      '«Übersicht» zeigt die Zahl der Fahrzeuge, ihre Füllung und ihr Gewicht und nennt den Grund, wenn etwas übrig bleibt. «Was noch hineinpasst» sagt, wie viele Stück jeder Position noch Platz haben. Mit «Dazu» bleiben die Blöcke im Fahrzeug, wo sie sind.',
      'Ziehen Sie an der Ansicht in der Mitte, um sie zu drehen, und zoomen Sie mit dem Mausrad oder zwei Fingern. Der Streifen darunter ist die Ladereihenfolge: Fahren Sie ihn entlang, füllt sich das Fahrzeug Block für Block.',
      '«Länger suchen» sucht eine weitere Minute. Ein besserer Plan erscheint von selbst.',
      'Mit «Von Hand ordnen» ziehen und drehen Sie Blöcke oder nehmen sie heraus. Mit «Fertig, den Rest plant das Programm» bleiben Ihre Blöcke stehen, und das Programm ordnet die übrigen darum herum.',
    ],
  },
  balance: {
    title: 'Achslasten',
    parts: [
      'Ein Fahrzeug kann sein Gesamtgewicht einhalten und trotzdem eine Achse überladen. «Achslast» zeigt die Last jeder Achse bei der Abfahrt und nach jedem Stopp, denn beim Entladen verschiebt sich die Last zwischen den Achsen.',
      'Die Grenzen kommen aus den Vorschriften des Landes und vom Fahrzeug selbst; es gilt die niedrigere.',
      'Manche Fahrzeuge haben schon leer weniger als 25 % des Gewichts auf den Antriebsachsen. Dort gibt es erst eine Warnung, wenn die Ladung den Anteil weiter senkt; «Achslast» sagt es.',
      'Liegen ein oder zwei schwere Stücke auf dem Fahrzeug, nennt der Rat sie: welches um wie viele Zentimeter rückt oder welche zwei die Plätze tauschen.',
      { note: 'Das Ergebnis ist so gut wie die eingetragenen Maße und Gewichte. Nahe an einer Grenze gehört das Fahrzeug auf die Waage.' },
    ],
  },
  lashing: {
    title: 'Wie viele Gurte nötig sind',
    parts: [
      '«Sicherung» berechnet mit den Formeln der EN 12195-1, wie viele Gurte die Ware bei einer Vollbremsung, in Kurven und beim Anfahren halten. Sie geben an, wie der Boden beschaffen ist, wie fest die Gurte sitzen und welches Zertifikat der Aufbau hat; ein falscher Boden verändert das Ergebnis stark.',
      'Sind viele Gurte nötig, zeigt dieselbe Seite, wie viele davon Antirutschmatten oder eine höhere Vorspannung ersparen.',
      'Die Rechnung steht auch im Ladebericht. Reichen Gurte allein nicht, sagt der Bericht das auf der ersten Seite und nennt, was nötig ist: eine Abstützung hinter der Ware, Matten oder ein festerer Aufbau. Sollen auch die Formeln in den Bericht, kreuzen Sie im Berichtsfenster «Berechnung der Sicherung mit Formeln» an.',
      'Jeder Gurt braucht ein Paar Zurrpunkte neben der Ladung. Bei einem kurzen, schweren Stück können es daneben zu wenige sein, auch wenn das Fahrzeug insgesamt genug hat; dann nennt das Programm keine Zahl und schlägt einen anderen Weg vor. Auch beim Diagonalzurren trägt kein Gurt mehr, als ein Zurrpunkt hält: wenn nötig werden zwei je Ecke vorgeschlagen.',
      'Hat Ihr Auflieger einen Lochaußenrahmen, wählen Sie unter «Zurrpunkte» «Lochaußenrahmen»: je Loch zählen höchstens 2.000 daN, je Meter und Seite höchstens 3 Gurte. Voreingestellt sind die Zurrringe (EN 12640), ein Gurt je Zurrpunkt.',
      { note: 'Die Berechnung ersetzt nicht die Kontrolle durch die für das Laden verantwortliche Person. Prüfen Sie die Gurte bald nach der Abfahrt und in jeder Pause noch einmal.' },
    ],
  },
  carton: {
    title: 'Das Maß eines Kartons ändern',
    parts: [
      '«Karton» berechnet, wie viele Kartons in das Fahrzeug passen, wenn der Karton einige Zentimeter größer oder kleiner wird. Die Grenzen setzen Sie mit «Größte Änderung» und «Verlust an Innenraum».',
      'Was ein Maß bei Ihrer wirklichen Ladung bewirkt, zeigt «Neues Maß im Plan ausprobieren». Fragen Sie vor der Entscheidung Ihren Kartonhersteller nach der Festigkeit des neuen Maßes und den Kosten des Werkzeugs.',
    ],
  },
  pallets: {
    title: 'Kartons auf Paletten',
    parts: [
      '«Auf Paletten packen» unter der Ladeliste setzt lose Kartons auf Paletten. Wählen Sie Palette, größte Höhe und Überstand; das Programm zeigt, wie viele Paletten es werden, und die Lagen jeder Palette.',
      'Nach dem Übernehmen stehen in der Liste die Paletten statt der Kartons. Wie jede Palette gepackt ist, steht im Bericht, in der Excel-Datei und auf dem Telefon im Lager.',
      'Kommen Ihre Paletten fertig an, brauchen Sie das nicht: Tragen Sie Maß und Gewicht in die Liste ein.',
      'Ware der Art «Palette» stellt das Programm auf den Boden oder auf andere Paletten. Aufeinander gestapelte Paletten bleiben unter der Türhöhe des Fahrzeugs; Kartons, die von Hand auf eine Palette kommen, dürfen bis unter das Dach reichen.',
    ],
  },
  brake: {
    title: 'Der Bremstest',
    parts: [
      '«Bremsen» schickt Ihren Plan mit einer physikalischen Berechnung durch eine Vollbremsung, eine Kurve oder ein Anfahren und zeigt, wohin ungesicherte Ware rutscht. So lässt sich im Lager und beim Fahrpersonal leicht zeigen, wozu Gurte da sind.',
      { note: 'Es ist eine Veranschaulichung: Kartons werden nicht zerdrückt, Gurte reißen nicht. Wie viele Gurte nötig sind, entscheidet die Berechnung unter «Sicherung».' },
    ],
  },
  papers: {
    title: 'Papier, Telefon, Video, Excel',
    parts: [
      { list: [
        ['«Bericht»', 'Eine PDF-Datei mit Ladereihenfolge, maßstäblichen Zeichnungen, Achslasten und Gurten, Prüfliste und Platz für Unterschriften, mit Name und Logo Ihrer Firma; beide stehen auch über dem Video, der Name auch in der Excel-Datei.'],
        ['«Verladeansicht»', 'Zeigt die Ladereihenfolge auf dem Telefon Block für Block und liest sie auf Wunsch vor. Wer lädt, trägt ein, was fehlt; am Ende gibt es eine Zusammenfassung für das Büro.'],
        ['«Teilen»', 'Gibt den Plan als Link, als Code zum Scannen oder als Datei weiter. Im Link steckt auch die Ladeliste; wer ihn hat, kann sie sehen.'],
        ['«Ladevideo»', 'Nimmt die Ladereihenfolge als kurzes Video auf, das sich als Nachricht senden lässt und auf Telefonen läuft.'],
        ['«Nach Excel exportieren»', 'Schreibt Ware, Fahrzeuge und Ladereihenfolge in Tabellenblätter.'],
      ] },
    ],
  },
  files: {
    title: 'Gespeicherte Sendungen und Datenschutz',
    parts: [
      'Gerechnet wird auf diesem Gerät; Ihre Listen und Pläne gehen an keinen Server. Sendungen, die Sie unter «Dateien» speichern, bleiben mit ihrem Plan in diesem Browser.',
      { note: 'Werden die Browserdaten gelöscht, sind auch sie weg; Safari löscht sie von selbst, wenn Sie die Website sieben Tage nicht benutzen. Legen Sie wichtige Sendungen mit «Als Datei speichern» auf Ihrem Rechner ab; auf einem anderen öffnet «Aus Datei öffnen» sie wieder.' },
    ],
  },
  questions: {
    title: 'Häufige Fragen',
    parts: [
      { list: [
        ['Warum ist das Fahrzeug nicht ganz voll?', 'Meist ist eine Gewichts- oder Achslastgrenze erreicht, Auflast oder Stopps lassen Lücken, oder die Maße passen schlecht zum Fahrzeug. Sehen Sie unter «Übersicht» nach, wie nahe das Gewicht an der Grenze liegt.'],
        ['Von Hand bekommen wir mehr Kartons hinein.', 'Prüfen Sie, ob in der Liste das Außenmaß steht und «Zugabe je Karton» null ist. Darf ein Karton liegen, wählen Sie «Beliebig». Werden Kartons im Lager zusammengedrückt, tragen Sie das wirkliche Maß ein.'],
        ['Ergibt dieselbe Liste morgen einen anderen Plan?', 'Das kann sein, denn das Ergebnis hängt davon ab, wie lange gesucht wird. Speichern Sie den Plan, der Ihnen gefällt: Eine gespeicherte Sendung öffnet sich mit demselben Plan.'],
        ['Die 3D-Ansicht öffnet sich nicht.', 'Vielleicht ist im Browser die Hardwarebeschleunigung ausgeschaltet. Der Plan erscheint dann als flache Zeichnung; die Berechnung ist dieselbe.'],
      ] },
    ],
  },
  keys: {
    title: 'Tastatur',
    parts: [
      { list: [
        ['F1', 'Öffnet die Anleitung.'],
        ['Strg Z, Strg Y', 'Macht rückgängig und wiederholt.'],
        ['Strg V', 'Übernimmt eine in Excel oder einer Nachricht kopierte Liste.'],
        ['Pfeil links und rechts', 'Einen Block zurück oder vor, solange der Ladestreifen ausgewählt ist.'],
        ['Alt', 'Schaltet beim Ordnen von Hand das Ausrichten ab.'],
        ['Esc', 'Schließt das offene Fenster.'],
      ] },
    ],
  },
}
