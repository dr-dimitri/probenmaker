import type { Design } from './DesignPicker'

export function Brand({ design }: { design: Design }) {
  if (design === 'original') return <img width="39" height="39" src="./logo.svg" alt="" />

  return <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    {design === 'schulheft' && <>
      <path fill="currentColor" d="M1 8q10-2 18 4v23Q11 29 1 31zM39 8q-10-2-18 4v23q8-6 18-4z"/>
      <path stroke="var(--page)" strokeWidth="2" d="M5 6v20q7-1 14 4M35 6v20q-7-1-14 4"/>
      <path fill="currentColor" d="M6 4q6-1 13 4v4L6 10zM34 4q-6-1-13 4v4l13-2z"/>
      <path fill="#f3a347" d="M26 6q3-1.6 6-1.8V20l-3-2-3 3z"/>
    </>}
    {design === 'werkbank' && <>
      <path fill="#789dff" d="M2 12 23 2l15 7-21 10z"/>
      <path fill="#fff" d="m2 16 15 7L38 13v6L17 29 2 22z"/>
      <path fill="#789dff" d="m2 26 15 7 11-5v6l-11 5-15-7z"/>
    </>}
    {design === 'farbkasten' && <g stroke="currentColor" strokeLinejoin="round">
      <path fill="#ff9072" d="M4 13 7 4l5 8 4 22-8 1z"/>
      <path fill="#ffce55" d="m16 10 4-8 4 8v26h-8z"/>
      <path fill="#83d3bf" d="m28 12 6-7 2 9-5 22-8-2z"/>
      <path d="m4 13 8-1m4-2h8m4 2 8 2"/>
    </g>}
  </svg>
}
