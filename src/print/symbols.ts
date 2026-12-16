import type { SymbolName } from '../tasks/schema'
import { Drawing, ink } from './drawing'

// Original print illustrations. Small motifs have a dark silhouette even on monochrome printers.
export function symbol(canvas: Drawing, name: SymbolName, cx: number, cy: number, size: number, second = false) {
  const scale = size / 40
  const x = cx - size / 2
  const y = cy - size / 2
  const pen = Math.min(1.35, .9 * scale + .45)
  const path = (d: string, fill = '#ffffff', stroke = ink) => canvas.path(x, y, d, scale, fill, stroke, pen)
  const dot = (a: number, b: number, r: number, fill: string, outline?: string) =>
    canvas.circle(x + a * scale, y + b * scale, r * scale, fill, outline, pen)
  switch (name) {
    case 'ball':
      dot(20, 20, 18, '#fffdf5', ink)
      path('M7 8 Q27 17 35 30 Q31 37 22 38 Q21 23 7 8Z', '#ef926b')
      path('M7 8 Q20 -4 34 9 Q17 5 7 8Z', '#78bdd6')
      path('M7 8 Q3 25 14 37 Q-4 30 4 12Z', '#78bdd6')
      dot(9, 10, 3.2, '#fffdf5', ink)
      break
    case 'kite':
      canvas.path(x, y, 'M19 30 Q14 39 27 35 Q33 33 37 38', scale, undefined, ink, pen)
      path('M25 31 L33 37 L32 30 L26 38 Z', '#f8ce67')
      path('M19 1 L36 12 L19 32 L2 12 Z', '#f9d375')
      path('M19 1 L36 12 H19 Z M2 12 H19 V32Z', '#8cc3df')
      break
    case 'ice':
      path('M9 15 L20 39 L31 15Z', '#efbc78')
      canvas.path(x, y, 'M13 21 L23 30 M17 18 L26 25 M15 27 L24 18 M18 32 L28 22', scale, undefined, '#956236', pen)
      path('M8 13 C8 -2 32 -2 32 13 Q38 21 28 19 Q24 17 21 20 Q17 22 14 19 Q3 22 8 13Z', '#f7a4ae')
      canvas.path(x, y, 'M13 11 Q14 6 19 6', scale, undefined, '#fff', pen + 1)
      break
    case 'fish': {
      const color = second ? '#97cfe3' : '#ffd28a'
      path('M10 19 L2 12 L3 21 L2 29 L10 23 Z', color)
      path('M16 14 L18 7 Q26 8 28 14 Z M17 26 L21 32 L26 26 Z', color)
      path('M8 21 C14 7 32 9 39 21 C31 33 15 34 8 21 Z', color)
      path('M27 13 Q20 20 27 29 Q35 27 39 21 Q34 14 27 13Z', '#fffdf5')
      if (second) {
        dot(14, 21, 1.7, ink)
        dot(20, 17, 1.6, ink)
        dot(20, 24, 1.6, ink)
      } else canvas.path(x, y, 'M16 14 Q11 21 16 28 M21 12 Q16 21 21 30', scale, undefined, ink, pen)
      dot(31, 19, 2, ink)
      break
    }
    case 'apple':
      path('M19 11 C6 3 0 20 10 34 Q14 39 20 35 Q26 39 30 34 C40 20 34 3 19 11Z', '#f5937f')
      path('M19 11 Q22 1 32 3 Q31 11 19 11Z', '#83b88a')
      canvas.path(x, y, 'M20 14 Q20 6 16 2', scale, undefined, ink, pen + .7)
      canvas.path(x, y, 'M10 19 Q10 15 14 14', scale, undefined, '#ffffff', pen + 1)
      break
    case 'sun':
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5
        const dx = Math.cos(a) * scale
        const dy = Math.sin(a) * scale
        canvas.line(cx + dx * 14, cy + dy * 14, cx + dx * 19, cy + dy * 19, ink, pen + .4)
      }
      dot(20, 20, 11, '#ffdc6b', ink)
      break
    case 'flower':
      path('M20 38 Q7 40 6 26 Q18 26 20 38 Q21 27 34 26 Q33 38 20 38Z', '#9fd1a2')
      canvas.line(cx, y + 20 * scale, cx, y + 38 * scale, ink, pen)
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3
        dot(20 + 8 * Math.cos(a), 14 + 8 * Math.sin(a), 5, '#ffb9c9', ink)
      }
      dot(20, 14, 5, '#fbd762', ink)
      break
    case 'star': path('M20 2 L25 14 L38 15 L28 24 L31 37 L20 30 L9 37 L12 24 L2 15 L15 14 Z', '#ffe28a'); break
    case 'triangle': path('M20 4 L37 35 H3 Z'); break
    case 'square': path('M5 5 H35 V35 H5 Z'); break
    case 'circle': dot(20, 20, 16, '#ffffff', ink); break
  }
}

export function footerMotifs(c: Drawing, cx: number, y: number) {
  const green = '#307a52'
  c.path(cx + 106, y, 'M0 0 Q1 10 -8 16', 1, undefined, green, 2)
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    c.circle(cx + 106 + dx * 6.8, y + dy * 6.2, 6.5, '#6bb672', green)
  }
  const x = cx - 106
  c.path(x, y, 'M-14 -14 L-5 -11 Q0 -13 5 -11 L14 -14 L12 -5 Q17 14 0 15 Q-17 14 -12 -5Z', 1, '#c39260', ink)
  c.path(x, y, 'M-8 9 Q0 -1 8 9 Q0 18 -8 9Z', 1, '#ffe4ba')
  for (const dx of [-5.8, 5.8]) {
    c.circle(x + dx, y - 3, 5.8, '#fffdf2', ink)
    c.circle(x + dx, y - 3, 2.4, ink)
  }
  c.path(x, y, 'M-3 1 H3 L0 5Z', 1, '#ffc65e', ink)
}
