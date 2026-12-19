// Executed inside the actual WKWebView or WebView2 with embedded local assets.
void (async () => {
  const find = selector => document.querySelector(selector)
  const cards = () => [...document.querySelectorAll('#entwurf .draft-card')]
  const button = label => [...document.querySelectorAll('button')].find(item => item.textContent.trim() === label)
  function input(field, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  async function until(description, check) {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await check()) return
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    throw new Error(description + ' · ' + (find('[role=alert]')?.textContent ?? document.title))
  }
  function drag(from, to) {
    const dataTransfer = new DataTransfer()
    const dispatch = (target, type) => target.dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }))
    dispatch(from, 'dragstart')
    dispatch(to, 'dragover')
    dispatch(to, 'drop')
    dispatch(from, 'dragend')
  }

  await until('Lokaler Aufgabenpool fehlt', () => find('.task-row') && !find('[role=alert]'))
  if (!['tauri://localhost', 'https://tauri.localhost'].includes(location.protocol + '//' + location.host))
    throw new Error('Keine eingebettete App: ' + location.href)
  const { invoke } = window.__TAURI_INTERNALS__
  if (!crypto.subtle) throw new Error('Web Crypto fehlt')
  async function waitForSnapshot(check) {
    for (let attempt = 0; attempt < 100; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 50))
      const saved = await invoke('get_setting', { key: 'recovery' })
      if (saved && check(JSON.parse(saved))) return
    }
    throw new Error('Entwurf nicht lokal gesichert')
  }
  const previous = await invoke('get_setting', { key: 'recovery' })
  if (!previous) {
    const title = find('#entwurf input[maxlength="100"]')
    await until('Datei beim Start öffnen', () => title?.value === 'Apfelprobe' && cards().length === 2)
    if (cards()[0].querySelector('input[type=number]').value !== '7' || !find('.break-choice input:checked'))
      throw new Error('Punkte oder Umbruch fehlen')
    button('Vorschau').click()
    await until('Bild und Schreibfläche auf zwei A4-Seiten', () => {
      const sheets = document.querySelectorAll('dialog.preview[open] .paper')
      return sheets.length === 2 && sheets[0].querySelector('image') &&
        sheets[0].textContent.includes('Zeichne das Symbol nach.') &&
        sheets[1].textContent.includes('/7') && sheets[1].querySelectorAll('line').length > 8
    })
    find('[aria-label="Vorschau schließen"]').click()
    if (navigator.onLine) throw new Error('Offline-Start fehlgeschlagen')
    Object.defineProperty(navigator, 'onLine', { value: true })
    window.dispatchEvent(new Event('online'))
    await until('Signiertes Poolupdate nach Wiederverbindung', async () => {
      const [, data] = await invoke('read_pool', { since: null })
      if (!data) return false
      const { meta, entries } = JSON.parse(data)
      return meta.revision === 1 && entries.some(item => item.central?.title === 'Geprüfte Testaufgabe')
    })
    input(cards()[0].querySelector('input[type=number]'), '8')
    await waitForSnapshot(snapshot => snapshot.path && snapshot.probe.sections[0]?.points === 8)
    window.desktopSmokeResult = 1
    return
  }
  await until('Wiederherstellung anbieten', () => find('dialog[open] #desktop-title'))
  find('dialog[open] .btn.primary').click()
  if (!JSON.parse(previous).path) {
    await until('Unbenannten Entwurf wiederherstellen', () => cards().length === 10 &&
      cards()[8].querySelector('input[type=number]').value === '9')
    window.desktopSmokeResult = 3
    return
  }
  await until('Dateibezug und Punkte wiederherstellen', () => button('Speichern unter …') &&
    cards().length === 2 && cards()[0].querySelector('input[type=number]').value === '8')
  input(cards()[0].querySelector('input[type=number]'), '7')
  await until('Datei speichern', () => !button('Speichern').disabled)
  button('Speichern').click()
  await until('Datei gespeichert', () => find('.save-status').textContent === 'Gespeichert')
  button('Neue Probe').click()
  await until('Datei schließen', () => find('#entwurf .empty button'))
  window.desktopSmokeResult = 4
  await until('Datei im laufenden Fenster öffnen', () => cards().length === 2 &&
    find('#entwurf input[maxlength="100"]').value === 'Apfelprobe' &&
    cards()[0].querySelector('input[type=number]').value === '7')
  button('Neue Probe').click()
  await until('Leere Probe laden', () => find('#entwurf .empty button'))
  const probe = { subjectId: 'mathematik', title: 'Äpfel und Birnen', date: '', sections: [], template: 'duplex' }
  const data = JSON.stringify({ format: 'probenmaker', version: 2, grade: 1, probe })
  const file = await invoke('import_document', { name: probe.title, data })
  const listed = await invoke('list_files')
  const read = await invoke('read_document', { path: file.path })
  if (!listed.paths.includes(file.path) || read.data !== data || file.revision !== read.revision)
    throw new Error('Datei konnte nicht wieder geladen werden')
  const changed = await invoke('write_document', {
    path: file.path, revision: file.revision, name: probe.title, data: data.replace('Birnen', 'Bananen'),
  })
  const rejected = await invoke('delete_document', { path: file.path, revision: file.revision })
    .then(() => false, reason => reason === 'stale')
  if (!rejected) throw new Error('Konflikt übersehen')
  await invoke('delete_document', { path: file.path, revision: changed.revision })
  const root = document.documentElement
  for (const design of ['original', 'schulheft', 'farbkasten', 'werkbank']) {
    const select = find('select[aria-label="Design"]')
    select.value = design
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await until(design, () => (root.dataset.design ?? 'original') === design)
  }
  for (const [label, mode] of [['Darkmode', 'dark'], ['Heller Modus', 'light']]) {
    find('button[aria-label="' + label + '"]').click()
    await until(label, () => root.dataset.theme === mode)
  }

  find('#entwurf .empty button').click()
  await until('Beispiel laden', () => cards().length === 8)
  drag(find('.task-row[draggable=true]'), cards()[0])
  await until('Aufgabe einfügen', () => cards().length === 9)
  const first = cards()[0]
  drag(first.querySelector('.handle'), find('#entwurf'))
  await until('Aufgabe verschieben', () => cards()[8] === first)
  const points = first.querySelector('input[type=number]')
  input(points, '9')
  const filter = find('select[aria-label="Thema filtern"]')
  filter.selectedIndex = 1
  filter.dispatchEvent(new Event('change', { bubbles: true }))
  await until('Lehrplanfilter', () => find('.filter-tags') && cards().length === 9 && points.value === '9')
  find('#entwurf .space-picker').click()
  await until('Schreibfläche öffnen', () => find('.ruling-choice'))
  find('.ruling-choice').click()
  await until('Schreibfläche einfügen', () => cards().length === 10)
  find('#entwurf .panel-head button:last-child').click()
  await until('PDF und Vorschau erzeugen', () => find('dialog.preview[open] .paper text'))
  await waitForSnapshot(snapshot => !snapshot.path && snapshot.probe.sections.length === 10)
  window.desktopSmokeResult = 2
})().catch(error => { window.desktopSmokeResult = String(error) })
