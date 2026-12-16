import type { SymbolName } from '../tasks/schema'
import { Drawing, ink } from './drawing'

// Original print illustrations. Small motifs have a dark silhouette even on monochrome printers.
export function symbol(canvas: Drawing, name: SymbolName, cx: number, cy: number, size: number, second = false) {
  const scale = size / 40
  const x = cx - size / 2
  const y = cy - size / 2
  const pen = Math.min(1.35, .9 * scale + .45)
  const path = (d: string, fill = '#ffffff', stroke = ink) => canvas.path(x, y, d, scale, fill, stroke, pen)
  const stroke = (d: string) => canvas.path(x, y, d, scale, undefined, ink, pen)
  const dot = (a: number, b: number, r: number, fill: string, outline?: string) =>
    canvas.circle(x + a * scale, y + b * scale, r * scale, fill, outline, pen)
  switch (name) {
    case 'moon':
      path('M26 2 C14 12 20 29 36 27 C28 44 2 38 3 19 Q5 1 26 2Z', '#ffdb78')
      path('M31 5 L33 10 L38 12 L33 14 L31 19 L29 14 L24 12 L29 10Z', '#ffd566')
      break
    case 'mouse':
      stroke('M9 29 C0 28 0 17 6 15 Q10 12 7 9')
      path('M6 28 C6 12 21 9 31 18 L38 28 Q36 35 17 34 Q6 34 6 28Z', '#ccd5dc')
      dot(27, 13, 6, '#e1e7eb', ink)
      dot(18, 15, 7, '#c5cfd7', ink)
      dot(18, 15, 4, '#faacb2')
      dot(30, 23, 1.8, ink)
      dot(37, 28, 1.7, ink)
      stroke('M25 28 L33 27 M27 32 L34 29 M10 35 H16 M22 35 H27')
      break
    case 'winterTree':
    case 'autumnTree':
    case 'summerTree':
    case 'springTree':
    case 'tree':
      path('M17 18 L16 33 L12 38 H28 L24 33 L23 18Z', '#d99961')
      if (name !== 'winterTree') {
        path('M20 24 C12 32 -1 23 5 14 Q1 7 13 6 Q19 -3 26 5 Q35 5 34 14 C41 25 29 32 20 24Z',
          name === 'autumnTree' ? '#f5bc57' : '#98cd88')
      }
      stroke('M20 30 V12 M20 23 L28 15 M20 19 L13 13')
      if (name === 'winterTree') {
        stroke('M13 13 L13 5 M13 13 L5 11 M9 12 L7 7 M28 15 L28 7 M28 15 L36 11 M33 12 V7 M20 13 V2 M20 10 L15 5 M20 8 L25 4')
      } else if (name === 'autumnTree') {
        path('M4 23 Q11 23 10 29 Q3 29 4 23Z M29 12 Q31 5 36 7 Q35 14 29 12Z M6 37 Q4 30 12 33 Q12 38 6 37Z M32 26 Q39 27 35 33 Q30 30 32 26Z', '#cd6941')
      } else if (name === 'springTree') {
        for (const [a, b] of [[11, 12], [21, 6], [30, 18], [16, 22]]) {
          for (const s of [-2, 2]) for (const t of [-2, 2]) dot(a + s, b + t, 2.4, '#fff3f5', '#994769')
          dot(a, b, 1.5, '#ffc535', ink)
        }
      } else if (name === 'summerTree') {
        for (const [a, b] of [[10, 17], [20, 10], [29, 18]]) {
          dot(a, b, 4, '#ec7462', ink)
          canvas.line(x + a * scale, y + (b - 3) * scale, x + (a - 1) * scale, y + (b - 7) * scale, ink, pen)
        }
      }
      break
    case 'house':
      path('M6 16 V37 H34 V16 L20 5 Z', '#fff1cb')
      path('M26 12 V4 H31 V16 M2 17 L20 2 L38 17 L35 20 L20 8 L5 20 Z', '#df785b')
      path('M11 22 H19 V37 H11Z', '#e4aa74')
      dot(17, 30, .9, ink)
      path('M23 21 H31 V29 H23 Z M27 21 V29 M23 25 H31', '#a6d9ee')
      break
    case 'rain':
    case 'cloud':
      path(name === 'rain'
        ? 'M9 23 C-1 22 0 11 8 11 C9 2 23 -1 27 9 C39 5 42 21 32 23Z'
        : 'M9 30 C-1 29 0 18 8 18 C9 9 23 6 27 16 C39 12 42 28 32 30Z', '#d2e3ef')
      if (name === 'rain') for (const a of [10, 21, 32]) {
        path('M' + a + ' 26 q-9 10 -3 11 q6 0 3 -11Z', '#76bded')
      }
      break
    case 'snow':
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3
        const dx = Math.sin(a) * scale, dy = Math.cos(a) * scale
        const line = (k: number, l: number, m: number) => canvas.line(cx + k * dx, cy + k * dy,
          cx + l * dx + m * dy, cy + l * dy - m * dx, '#286283', pen * 1.45)
        line(0, 19, 0)
        line(10, 14, 5)
        line(10, 14, -5)
      }
      dot(20, 20, 4, '#f4fcff', '#286283')
      break
    case 'bee':
      path('M21 19 C-2 15 7 -6 21 15 C32 -9 43 15 21 19Z', '#c8e9f4')
      path('M12 16 Q32 10 36 23 L39 26 L35 27 Q26 39 12 31Z', '#ffcf52')
      path('M20 15 Q24 24 20 33 H24 Q28 24 24 15 Z M29 17 Q32 24 29 32 L32 30 Q35 24 32 19Z', ink)
      stroke('M6 20 Q7 14 2 13 M12 18 L14 11')
      dot(10, 24, 8.5, '#ffde78', ink)
      dot(7, 23, 1.3, ink)
      dot(13, 23, 1.3, ink)
      stroke('M7 27 Q10 30 13 27')
      break
    case 'leaf':
      path('M8 32 Q1 7 35 3 Q35 38 8 32Z', '#a3d18c')
      stroke('M3 38 L29 10 M12 28 L11 19 M18 22 L19 12 M12 28 L24 27 M18 22 L28 20')
      break
    case 'bird':
      stroke('M17 28 V37 H12 M23 28 V37 H18')
      path('M9 20 C3 -1 27 0 26 16 L38 13 L34 23 C29 36 12 34 9 20Z', '#87c5e0')
      path('M9 12 L1 16 L10 18Z', '#f4aa48')
      path('M15 20 Q21 15 32 21 Q20 33 15 20Z', '#558ebc')
      dot(14, 12, 1.9, ink)
      break
    case 'eye':
      stroke('M4 13 Q20 0 36 13')
      path('M1 22 Q20 1 39 22 Q20 43 1 22Z')
      dot(20, 22, 9.5, '#95cbe4', ink)
      dot(20, 22, 5, ink)
      dot(23, 19, 1.8, '#ffffff')
      break
    case 'nose':
      path('M15 3 Q15 14 9 21 C1 21 2 34 11 33 Q20 40 29 33 C39 34 39 21 31 21 Q26 15 25 3', '#f6c19a')
      stroke('M9 31 Q11 27 16 32 M24 32 Q29 27 31 31')
      break
    case 'ear':
      path('M8 16 C4 -4 35 -3 33 16 C32 25 24 25 23 32 Q21 41 13 37 Q9 35 10 29 Q13 24 8 16Z', '#f6c19a')
      stroke('M13 16 C10 6 28 3 28 15 Q27 21 19 24 M13 16 Q24 17 17 23 Q13 26 16 30')
      break
    case 'book':
      path('M2 9 H38 V34 H2Z', '#77b6d2')
      path('M4 6 Q14 4 20 9 Q26 4 36 6 V30 Q28 28 20 33 Q12 28 4 30Z', '#fff9e6')
      stroke('M20 9 V33 M7 12 L16 14 M7 17 L16 19 M7 22 L16 24 M24 14 L33 12 M24 19 L33 17 M24 24 L33 22')
      break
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
