import { useState } from 'react'
import { Curriculum } from './Curriculum'
import { Editor } from './Editor'
import { defaultTitle, newProbe, subjectOf, toggleTopic } from './probe'
import type { Subject } from './curriculum/grade1'

export function App() {
  const [probe, setProbe] = useState(() => newProbe())

  function changeSubject(next: Subject) {
    if (probe.sections.length && !confirm('Fach wechseln und die ausgewählten Themen entfernen?')) return
    const autoTitle = probe.title === defaultTitle(subjectOf(probe))
    setProbe({ ...probe, subjectId: next.id, title: autoTitle ? defaultTitle(next) : probe.title, sections: [] })
  }

  return (
    <>
      <header className="top">
        <div className="wrap">
          <div className="brand"><img width="39" height="39" src="./logo.svg" alt="" />Probenmaker</div>
          <div className="school">
            <span className="bavaria" />Grundschule Bayern <span className="grade">1. Klasse</span>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="title-row">
          <h1>Neue Probe</h1>
        </div>
        <div className="workspace">
          <Curriculum key={probe.subjectId} probe={probe} onSubject={changeSubject}
            onTopic={(area, topic) => setProbe(toggleTopic(probe, area, topic))} />
          <Editor probe={probe} onChange={setProbe} />
        </div>
      </main>
    </>
  )
}
