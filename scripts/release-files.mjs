import { closeSync, constants, copyFileSync, lstatSync, mkdirSync, openSync, readdirSync, readSync } from 'node:fs'
import { join } from 'node:path'

function checkVersion(version) {
  const parts = version?.split('.') ?? []
  if (parts.length !== 3 || parts.some(part => !/^(0|[1-9]\d{0,4})$/.test(part) || Number(part) > 65535)) {
    throw new Error('Version im Format X.Y.Z angeben, je Zahl 0 bis 65535 ohne führende Nullen.')
  }
}

function packages(version) {
  return [
    {
      target: 'x86_64-pc-windows-msvc', suffix: '-setup.exe',
      native: `Probenmaker_${version}_x64-setup.exe`,
      asset: `Probenmaker-${version}-Setup.exe`,
    },
    {
      target: 'aarch64-apple-darwin', suffix: '.dmg',
      native: `Probenmaker_${version}_aarch64.dmg`,
      asset: `Probenmaker-${version}-arm64.dmg`,
    },
  ]
}

// Inspect just the headers, even for large offline installers. A Windows x64
// bundle can have a 32-bit NSIS bootstrap. Its architecture describes the
// installer, while the target and Tauri filename identify the payload.
function checkContents(path) {
  const info = lstatSync(path)
  if (!info.isFile() || !info.size) throw new Error('Paket fehlt oder ist leer · ' + path)
  const fd = openSync(path, 'r')
  function read(offset, length) {
    const bytes = Buffer.alloc(length)
    if (offset < 0 || readSync(fd, bytes, 0, length, offset) !== length) {
      throw new Error('Unvollständiges Paket · ' + path)
    }
    return bytes
  }
  try {
    if (path.endsWith('.dmg')) {
      if (read(info.size - 512, 4).toString() !== 'koly') throw new Error('Ungültiges DMG · ' + path)
    } else {
      const header = read(0, 64)
      const pe = read(header.readUInt32LE(60), 6)
      if (header.toString('utf8', 0, 2) !== 'MZ' || pe.readUInt32LE() !== 0x4550 ||
          ![0x014c, 0x8664].includes(pe.readUInt16LE(4))) {
        throw new Error('Ungültiger Windows-Installer · ' + path)
      }
    }
  } finally { closeSync(fd) }
}

export function releaseFiles([action, version, ...args]) {
  checkVersion(version)
  const expected = packages(version)
  if (action === 'version' && args.length === 0) return version
  if (action === 'collect' && args.length === 3) {
    const [target, bundleDir, outputDir] = args
    const info = expected.find(item => item.target === target)
    if (!info) throw new Error('Unbekannte Zielplattform')
    const candidates = readdirSync(bundleDir).filter(name => name.toLowerCase().endsWith(info.suffix))
    if (candidates.length !== 1 || candidates[0] !== info.native) {
      throw new Error('Erwartet wird genau eine Datei namens ' + info.native)
    }
    const source = join(bundleDir, info.native)
    const destination = join(outputDir, info.asset)
    checkContents(source)
    mkdirSync(outputDir, { recursive: true })
    copyFileSync(source, destination, constants.COPYFILE_EXCL)
    return destination
  }
  if (action === 'verify' && args.length === 1) {
    const [dir] = args
    const names = readdirSync(dir)
    if (names.length !== expected.length || expected.some(info => !names.includes(info.asset))) {
      throw new Error('Erwartet werden nur ' + expected.map(item => item.asset).join(' und '))
    }
    for (const { asset } of expected) checkContents(join(dir, asset))
    return 'Beide Pakete geprüft.'
  }
  throw new Error('Ungültiger Aufruf der Paketprüfung')
}

if (import.meta.main) {
  try { console.log(releaseFiles(process.argv.slice(2))) }
  catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
