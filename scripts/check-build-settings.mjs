// The settings an app build can't do without (.env, or the environment: read as Vite reads them), and
// whether each has a value: without one the app builds, but can't load its content. Run by the push hook
// before it builds (ARCHITECTURE.md §7).
//
//   node scripts/check-build-settings.mjs     exit 0: all there; 1: the missing ones printed, never a value
import { realpathSync } from 'node:fs'

export const REQUIRED = [
  'VITE_BASEROW_URL', 'VITE_BASEROW_KEY',
  'VITE_BASEROW_TABLE_SCIENCES', 'VITE_BASEROW_TABLE_RESOURCES', 'VITE_BASEROW_TABLE_QURAN',
]

/** The names in `env` without a value, or, for the address, without a valid https one. */
export function missingSettings(env) {
  return REQUIRED.filter((name) => {
    const value = (env[name] ?? '').trim()
    if (name !== 'VITE_BASEROW_URL') return !value
    return !URL.canParse(value) || new URL(value).protocol !== 'https:'
  })
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  const { loadEnv } = await import('vite')
  const missing = missingSettings(loadEnv('production', process.cwd(), 'VITE_'))
  if (missing.length) {
    console.log(missing.join('\n'))
    process.exit(1)
  }
}
