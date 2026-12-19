import { invoke } from '@tauri-apps/api/core'

// WKWebView silently cancels window.confirm and suppresses window.alert.
export async function askUser(message: string, notice = false) {
  if (import.meta.env.MODE !== 'desktop') {
    if (!notice) return window.confirm(message)
    window.alert(message)
    return true
  }
  try {
    return await invoke<boolean>('ask_user', { message, notice }) === true
  } catch {
    // Keep the draft intact and show the error even inside another modal.
    const dialog = document.createElement('dialog')
    dialog.className = 'task-dialog panel'
    dialog.setAttribute('aria-label', 'Hinweis')
    const text = document.createElement('p')
    text.textContent = notice ? message : 'Die Bestätigung konnte nicht angezeigt werden. Die Aktion wurde abgebrochen.'
    const close = document.createElement('button')
    close.className = 'btn primary mt-4'
    close.textContent = 'Schließen'
    close.onclick = () => dialog.close()
    dialog.onclose = () => dialog.remove()
    dialog.append(text, close)
    document.body.append(dialog)
    dialog.showModal()
    return false
  }
}
