import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { inbox, publicRoot } from './src/sync/inbox.ts'

// Keep the policy in the document so static and offline deployments enforce it too.
function securityPolicy(): Plugin {
  let policy: string
  return {
    name: 'probenmaker-csp',
    apply: 'build',
    configResolved(config) {
      function setting(name: string): string | undefined {
        const override = config.define?.['import.meta.env.' + name]
        return override === undefined ? config.env[name] : JSON.parse(override)
      }
      const connect = new Set(["'self'"])
      const desktop = config.mode === 'desktop'
      if (desktop) {
        connect.add("ipc:")
        connect.add("http://ipc.localhost")
        connect.add("https://ipc.localhost")
      }
      function allow(address: string) {
        const url = new URL(address, 'https://local.invalid/')
        if (url.origin === 'https://local.invalid') return
        if (url.protocol !== 'https:' && !(url.protocol === 'http:' &&
          ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('HTTPS erforderlich')
        if (url.hostname.includes('*') || url.username || url.password) throw new Error('Ungültiger Dienst')
        connect.add(url.origin)
      }
      if (setting('VITE_POOL_KEYS') !== '{}') allow(setting('VITE_POOL_ROOT') || publicRoot)
      const turnstile = !desktop && setting('VITE_TURNSTILE_SITE_KEY') && 'https://challenges.cloudflare.com'
      if (!desktop && !turnstile) allow(setting('VITE_INBOX_ORIGIN') ?? inbox)
      policy = [
        "default-src 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
        "script-src 'self'" + (turnstile ? ' ' + turnstile : ''),
        'frame-src ' + (turnstile || "'none'"), "worker-src 'self'", "manifest-src 'self'",
        "style-src 'self'", "font-src 'self'", "img-src 'self' data: blob:",
        'connect-src ' + [...connect].join(' '),
      ].join('; ')
    },
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
        injectTo: 'head-prepend' }]
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), securityPolicy()],
})
