import type { Page } from '@playwright/test'

interface Command {
  key: string
  value: string | null
  generation: number
  since: number | null
  name: string
  path: string | null
  revision: string | null
  data: string
  message: string
  notice: boolean
}

type Listener = (message: { event: string; id: number; payload: string }) => void
type TestHost = typeof window & {
  desktopInvoke: (command: string, args: Command) => Promise<unknown>
  desktopAction: (payload: string) => void
}

// Keep the simulated filesystem and SQLite state outside the WebView so a reload
// interrupts the editor without losing the last completed write.
export async function desktop(page: Page) {
  const root = '/Meine Proben'
  const files = new Map<string, { path: string; updatedAt: number; revision: string; data: string }>()
  const settings = new Map<string, string>()
  let pool: string | null = null
  let generation = 0
  let revision = 0
  function write(path: string, data: string) {
    const stamp = { path, updatedAt: Date.now(), revision: String(++revision) }
    files.set(path, { ...stamp, data })
    return stamp
  }

  const host = {
    settings, files, closed: false, writeError: '',
    dialogError: false,
    questions: [] as { message: string; notice: boolean }[],
    exportError: '',
    queue: [] as string[],
    reads: [] as string[],
    pendingRead: undefined as Promise<void> | undefined,
    prints: 0,
    exports: [] as { name: string; bytes: Buffer }[],
    title(path: string): string {
      return JSON.parse(files.get(path)!.data).probe.title
    },
    externalEdit(path: string, title: string) {
      const file = JSON.parse(files.get(path)!.data)
      file.probe.title = title
      write(path, JSON.stringify(file))
    },
    action(payload: string) {
      return page.evaluate(value => (window as TestHost).desktopAction(value), payload)
    },
  }

  await page.exposeFunction('desktopInvoke', async (command: string, args: Command) => {
    switch (command) {
      case 'read_pool': return [generation, args.since === generation ? null : pool]
      case 'write_pool':
        if (generation !== args.generation) return false
        pool = args.data
        generation++
        return true
      case 'get_setting': return settings.get(args.key) ?? null
      case 'set_setting':
        if (args.value === null) settings.delete(args.key)
        else settings.set(args.key, args.value)
        return
      case 'list_files': return { root, missing: false, paths: [...files.keys()] }
      case 'choose_files': return [...files.keys()].slice(0, 1)
      case 'read_document':
        host.reads.push(args.path!)
        await host.pendingRead
        return files.get(args.path!) ?? { rejection: 'missing' }
      case 'write_document': {
        if (host.writeError) {
          const rejection = host.writeError
          host.writeError = ''
          return { rejection }
        }
        if (args.path && files.get(args.path)?.revision !== args.revision) return { rejection: 'stale' }
        return write(args.path ?? root + '/' + args.name, args.data)
      }
      case 'take_documents': return host.queue.splice(0)
      case 'ask_user':
        host.questions.push({ message: args.message, notice: args.notice })
        if (host.dialogError) return { rejection: 'dialog' }
        return
      case 'print_document':
        host.prints++
        return
      case 'export_document':
        if (host.exportError) return { rejection: host.exportError }
        host.exports.push({ name: args.name, bytes: Buffer.from(args.data, 'base64') })
        return
      case 'close_window':
        host.closed = true
        return
      default: throw new Error('Unbekannter Desktop-Befehl ' + command)
    }
  })

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { value: false })
    const callbacks = new Map<number, Listener>()
    const events = new Map<number, string>()
    let next = 0
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        transformCallback(callback: Listener) {
          callbacks.set(++next, callback)
          return next
        },
        async invoke(command: string, args: Command & { event: string; handler: number }) {
          if (command === 'plugin:event|listen') {
            events.set(args.handler, args.event)
            return args.handler
          }
          if (command === 'plugin:event|unlisten') return
          const result = await (window as TestHost).desktopInvoke(command, args)
          if (result && typeof result === 'object' && 'rejection' in result) throw result.rejection
          if (command === 'ask_user') {
            if (!args.notice) return window.confirm(args.message)
            window.alert(args.message)
            return true
          }
          return result
        },
      },
      __TAURI_EVENT_PLUGIN_INTERNALS__: {
        unregisterListener(_event: string, id: number) {
          events.delete(id)
          callbacks.delete(id)
        },
      },
      desktopAction(payload: string) {
        for (const [id, event] of events) {
          if (event === 'desktop-action') callbacks.get(id)!({ event, id, payload })
        }
      },
    })
  })
  await page.goto('./')
  await page.getByLabel('Titel der Probe').waitFor()
  await page.locator('#desktop-loading').waitFor({ state: 'detached' })
  return host
}
