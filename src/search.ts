function normalize(text: string) {
  return text.normalize('NFC').toLowerCase().replaceAll('ß', 'ss').replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe').replaceAll('ü', 'ue')
}

// null means a term is missing. Otherwise return the fields needed to explain the match.
export function matchDetails(query: string, shown: string[], details: string[]): string[] | null {
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean)
  const visible = normalize(shown.join(' '))
  const evidence = new Set<string>()
  for (const word of words) {
    const matches = (value: string) => /^\d+$/.test(word)
      ? value.split(/\D+/).includes(word)
      : value.includes(word)
    if (matches(visible)) continue
    const detail = details.find(item => matches(normalize(item)))
    if (!detail) return null
    evidence.add(detail)
  }
  return [...evidence]
}
