import { matchDetails } from '../search'

// The ids mirror the official URL slugs and section numbers, not the display order.
// Labels are short editorial descriptions. See the linked syllabus for the competencies.
export interface Topic {
  id: string
  title: string
  keywords: string
  matches?: string[]
}

export interface Area {
  number: string
  title: string
  topics: Topic[]
}

export interface Subject {
  id: string
  name: string
  grades: string
  source: string
  areas: Area[]
}

type Entry = [number: string, title: string, keywords?: string]
type Section = [number: string, title: string, entries?: Entry[] | string]

function subject(id: string, name: string, sections: Section[], grades = '1/2'): Subject {
  return {
    id,
    name,
    grades,
    source: 'https://www.lehrplanplus.bayern.de/fachlehrplan/grundschule/1/' + id,
    areas: sections.map(([number, title, entries]) => {
      // A section without numbered subtopics is itself selectable.
      const topics: Entry[] = Array.isArray(entries) ? entries : [[number, title, entries]]
      return {
        number,
        title,
        topics: topics.map(([code, label, keywords = '']) => ({
          id: id + '/' + code,
          title: label,
          keywords,
        })),
      }
    }),
  }
}

const reading: Entry[] = [
  ['2.1', 'Bücher und Leseerfahrungen', 'Bibliothek Lesetagebuch Vorlesen'],
  ['2.2', 'Buchstaben, Silben und Wörter lesen', 'Lesefertigkeit Laute Anlaut Lesefluss Suchgitter'],
  ['2.3', 'Sätze und Texte verstehen', 'Lesefähigkeit Leseverständnis Sinn'],
  ['2.4', 'Texte erschließen', 'Geschichten Gedichte Figuren Medien'],
  ['2.5', 'Texte vortragen und vorstellen', 'präsentieren vorlesen'],
]

const writing: Entry[] = [
  ['3.1', 'Buchstaben und Wörter schreiben', 'Handschrift Schreibfertigkeit Druckschrift'],
  ['3.2', 'Eigene Texte planen und schreiben', 'Geschichte Satz Sätze'],
  ['3.3', 'Texte prüfen und verbessern', 'überarbeiten'],
]

export const subjects: Subject[] = [
  subject('deutsch', 'Deutsch', [
    ['1', 'Sprechen und Zuhören', [
      ['1.1', 'Zuhören und verstehen', 'verstehend zuhören Hörverstehen'],
      ['1.2', 'Erzählen und vor anderen sprechen', 'vortragen'],
      ['1.3', 'Gespräche führen', 'Gesprächsregeln Fragen'],
      ['1.4', 'Über das eigene Lernen sprechen', 'Lernwege'],
      ['1.5', 'Szenen spielen', 'szenisch Rollenspiel'],
    ]],
    ['2', 'Lesen, Texte und Medien', reading],
    ['3', 'Schreiben', writing],
    ['4', 'Sprache und Sprachgebrauch', [
      ['4.1', 'Verständigung untersuchen', 'Kommunikation'],
      ['4.2', 'Sprachen und Dialekte vergleichen', 'Mehrsprachigkeit'],
      ['4.3', 'Wörter, Sätze und Texte untersuchen', 'Grammatik Wortarten Nomen Namenwörter Artikel Verben Adjektive Silben Satzbau Satzzeichen Fragezeichen'],
      ['4.4', 'Richtig schreiben', 'Rechtschreibung Laute Anlaute Buchstaben Großschreibung Diktat Grundwortschatz'],
    ]],
  ]),
  subject('mathematik', 'Mathematik', [
    ['1', 'Zahlen und Operationen', [
      ['1.1', 'Zahlen darstellen, ordnen und vergleichen', 'Zählen Mengen Zahlenstrahl Zahlzerlegung Zehner Einer 20 100'],
      ['1.2', 'Rechnen und Rechenwege entdecken', 'Addition Subtraktion Plus Minus Multiplikation Division Zahlenraum bis 20 bis 100 Hundert Zehnerübergang'],
      ['1.3', 'Sachaufgaben verstehen und lösen', 'Textaufgaben Rechengeschichten'],
    ]],
    ['2', 'Raum und Form', [
      ['2.1', 'Lage und Richtung im Raum', 'Orientierung links rechts'],
      ['2.2', 'Geometrische Figuren und Körper', 'Geometrie Quadrat Dreieck Kreis Rechteck Würfel'],
      ['2.3', 'Spiegeln und Symmetrie', 'geometrische Abbildungen Geometrie'],
      ['2.4', 'Geometrische Muster fortsetzen', 'Geometrie'],
      ['2.5', 'Flächen und Umfänge vergleichen', 'Geometrie Flächeninhalt'],
    ]],
    ['3', 'Größen und Messen', [
      ['3.1', 'Messen und vergleichen', 'Länge Meter Zentimeter Zeit Uhr'],
      ['3.2', 'Größen schätzen und einordnen', 'Geld Euro Cent Uhrzeit Einheiten'],
      ['3.3', 'Mit Größen im Alltag rechnen', 'Geld Euro Cent Länge Zeit Sachaufgaben'],
    ]],
    ['4', 'Daten und Zufall', [
      ['4.1', 'Daten sammeln und darstellen', 'Tabellen Strichlisten Diagramme'],
      ['4.2', 'Zufall und Wahrscheinlichkeit erkunden', 'Würfel Experimente'],
    ]],
  ]),
  subject('hsu', 'Heimat- und Sachunterricht', [
    ['1', 'Demokratie und Gesellschaft', [
      ['1.1', 'Familie, Schule und Gemeinschaft', 'Regeln Klasse Zusammenleben'],
      ['1.2', 'Medien und Konsum im Alltag', 'Werbung Wünsche'],
    ]],
    ['2', 'Körper und Gesundheit', [
      ['2.1', 'Körper und Ernährung', 'Sinne Zähne Zahnpflege Hygiene gesund Obst Gemüse'],
      ['2.2', 'Gefühle und Wohlbefinden'],
    ]],
    ['3', 'Natur und Umwelt', [
      ['3.1', 'Pflanzen, Tiere und ihre Lebensräume', 'Wiese Hecke Bäume Wald'],
      ['3.2', 'Stoffe und Energie', 'Materialien'],
      ['3.3', 'Wasser, Luft und Wetter', 'Temperatur Regen Wind'],
    ]],
    ['4', 'Zeit und Wandel', [
      ['4.1', 'Tage, Monate und Jahreszeiten', 'Kalender Woche Wochentage Wochenende Tagesablauf Uhr Zeit Frühling Sommer Herbst Winter'],
      ['4.2', 'Früher und heute', 'Vergangenheit Wandel'],
      ['4.3', 'Wirklichkeit und Erfindung', 'Fakten Fiktion'],
    ]],
    ['5', 'Raum und Mobilität', [
      ['5.1', 'Sich in der Umgebung orientieren', 'Schule Ort'],
      ['5.2', 'Räume nutzen und schützen', 'Umwelt'],
      ['5.3', 'Sicher unterwegs sein', 'Schulweg Verkehr Straße Fußgänger'],
    ]],
    ['6', 'Technik und Kultur', [
      ['6.1', 'Berufe, Werkzeuge und technische Entwicklung', 'Arbeit'],
      ['6.2', 'Bauen und konstruieren', 'Stabilität'],
    ]],
  ]),
  subject('kunst', 'Kunst', [
    ['1', 'Bildende Kunst entdecken', 'Künstler Werke Bilder betrachten'],
    ['2', 'Die gestaltete Umgebung', 'Architektur Design'],
    ['3', 'Bilder und visuelle Medien', 'Fotografie'],
    ['4', 'Eigene Erfahrungen gestalten', 'Erfahrungswelten Alltag'],
    ['5', 'Fantasiewelten darstellen', 'Farbe malen zeichnen'],
  ]),
  subject('musik', 'Musik', [
    ['1', 'Mit Stimme und Instrumenten musizieren', 'Singen Sprechen Lieder'],
    ['2', 'Menschen und Musik im Wandel der Zeit', 'hören'],
    ['3', 'Bewegung, Tanz und Spiel', 'Szene'],
    ['4', 'Musikalische Grundlagen', 'Rhythmus Klänge Tonhöhe'],
  ]),
  subject('werken-und-gestalten', 'Werken und Gestalten', [
    ['1', 'Formen, Farben und Gestaltung', 'Gestaltungselemente Prinzipien'],
    ['2', 'Materialien untersuchen', 'Werkstoffe Papier Textilien'],
    ['3', 'Techniken und Arbeitsschritte', 'Werkzeuge Arbeitsabläufe'],
    ['4', 'Gestaltung und Kultur', 'Handwerk'],
  ]),
  subject('sport', 'Sport', [
    ['1', 'Fitness und Gesundheit', 'Körper'],
    ['2', 'Fair handeln und zusammenarbeiten', 'Kooperation Fairness Selbstkompetenz'],
    ['3', 'Freizeit und Umwelt'],
    ['4', 'Sportliche Handlungsfelder', [
      ['4.1', 'Laufen, springen und werfen', 'Leichtathletik'],
      ['4.2', 'Bewegung im Wasser', 'Schwimmen'],
      ['4.3', 'Spiele mit und ohne Ball', 'Wettkampf'],
      ['4.4', 'Turnen und Bewegungskünste', 'Geräte'],
      ['4.5', 'Gymnastik und Tanz', 'Ausdruck'],
      ['4.6', 'Wintersport auf Eis und Schnee'],
    ]],
  ]),
  subject('ethik', 'Ethik', [
    ['1', 'Sich selbst kennenlernen', [
      ['1.1', 'Das macht mich einzigartig'],
      ['1.2', 'Grenzen erkennen und Hilfe annehmen'],
      ['1.3', 'Eigene Gefühle verstehen'],
      ['1.4', 'Mit Wünschen umgehen'],
    ]],
    ['2', 'Mit anderen zusammenleben', [
      ['2.1', 'Gemeinschaften kennenlernen'],
      ['2.2', 'Regeln verstehen'],
      ['2.3', 'Streit und Konflikte lösen'],
      ['2.4', 'Respekt zeigen'],
      ['2.5', 'Einander helfen'],
    ]],
    ['3', 'Religion und Kultur', [
      ['3.1', 'Rituale im Alltag'],
      ['3.2', 'Feste und Feiertage'],
      ['3.3', 'Religiöse Vorstellungen erkunden'],
    ]],
    ['4', 'Mensch und Umwelt', [
      ['4.1', 'Den Wert der Natur entdecken'],
      ['4.2', 'Zum Naturschutz beitragen'],
    ]],
  ]),
  subject('evangelische-religionslehre', 'Evangelische Religionslehre', [
    ['1', 'Gott als Begleiter'],
    ['2', 'Jesus Christus und die Menschwerdung'],
    ['3', 'Die Welt als Gottes Schöpfung'],
    ['4', 'Feste im Kirchenjahr'],
    ['5', 'Mit Gott sprechen und beten'],
    ['6', 'Die Kirche entdecken'],
    ['7', 'Eigenes und Vielfalt entdecken'],
    ['8', 'Das Buch der Bibel'],
    ['9', 'Ich und mein Leben'],
    ['10', 'Das Miteinander gestalten'],
  ]),
  subject('katholische-religionslehre', 'Katholische Religionslehre', [
    ['1', 'Einmaligkeit und Gemeinschaft'],
    ['2', 'Gottes Schöpfung entdecken'],
    ['3', 'Gottesbilder und biblische Erzählungen'],
    ['4', 'Glaube in Gebeten, Taten und Symbolen'],
    ['5', 'Glaubenserfahrungen in der Bibel'],
    ['6', 'Jesu Botschaft vom Reich Gottes'],
    ['7', 'Leben und Auferstehung Jesu'],
    ['8', 'Kirche und Gemeinde'],
    ['9', 'Gottesdienst und Feste im Kirchenjahr'],
    ['10', 'Andere Religionen und Weltanschauungen'],
  ]),
  subject('orthodoxe-religionslehre', 'Orthodoxe Religionslehre', [
    ['1', 'Einzigartigkeit und Annahme durch Gott'],
    ['2', 'Gottesbilder und Beten'],
    ['3', 'Unsere Welt als Schöpfung'],
    ['4', 'Gottes Treue erfahren'],
    ['5', 'Die Heilige Schrift entdecken'],
    ['6', 'Gottes Menschwerdung'],
    ['7', 'Kirchenraum und Gottesdienst'],
    ['8', 'Orthodox sein'],
    ['9', 'Feste im Kirchenjahr'],
    ['10', 'Maria und die Heiligen'],
  ]),
  subject('iu', 'Islamischer Unterricht', [
    ['1', 'Werte und Zusammenleben'],
    ['2', 'Den Islam im Alltag erleben'],
    ['3', 'Glaube und Verantwortung'],
    ['4', 'Propheten und Tugenden'],
    ['5', 'Muhammad als Vorbild'],
    ['6', 'Koran und Überlieferung im Alltag'],
    ['7', 'Verbindendes zwischen Religionen'],
  ]),
  subject('daz', 'Deutsch als Zweitsprache', [
    ['1', 'Hören, Sprechen und Zuhören', [
      ['1.1', 'Laute und Silben erkennen'],
      ['1.2', 'Zuhören und verstehen'],
      ['1.3', 'Aussprache üben', 'Laute Wörter Sätze'],
      ['1.4', 'Vor anderen sprechen'],
      ['1.5', 'Gespräche führen'],
      ['1.6', 'Szenen spielen', 'Rollenspiel'],
    ]],
    ['2', 'Lesen und Texte verstehen', reading],
    ['3', 'Schreiben', writing],
    ['4', 'Wortschatz und Sprachstrukturen', [
      ['4.1', 'Passende Wörter auswählen'],
      ['4.2', 'Sich auf Deutsch ausdrücken'],
      ['4.3', 'Verständigung untersuchen'],
      ['4.4', 'Sprachen vergleichen', 'Mehrsprachigkeit'],
      ['4.5', 'Wörter richtig schreiben', 'Rechtschreibung'],
    ]],
  ], '1–4'),
]

export function searchAreas(subject: Subject, query: string): Area[] {
  if (!query.trim()) return subject.areas
  return subject.areas.flatMap(area => {
    const topics = area.topics.flatMap(topic => {
      const matches = matchDetails(query, [area.title, topic.title], [topic.id.split('/')[1], ...topic.keywords.split(' ')])
      return matches ? [{ ...topic, matches }] : []
    })
    return topics.length ? [{ ...area, topics }] : []
  })
}
