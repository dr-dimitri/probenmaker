// Executed inside the actual WKWebView or WebView2 with embedded local assets.
void (async () => {
  const find = selector => document.querySelector(selector)
  const cards = () => [...document.querySelectorAll('#entwurf .draft-card')]
  async function until(description, check) {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (check()) return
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
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(points, '9')
  points.dispatchEvent(new Event('input', { bubbles: true }))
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
  window.desktopSmokeResult = true
})().catch(error => { window.desktopSmokeResult = String(error) })
