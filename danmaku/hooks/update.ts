import type { EngineInterface } from 'claude-code'

// Saying when a newer version of the mod is out. Once a day at most, the plugin.json
// on GitHub is read and set against the installed one's; a newer version is mentioned
// once, with the commands that install it. Nothing is installed for the person.
//
// The same file is in every mod of the marketplace, which names the mod by
// $.plugin.name: change one, copy it to the others (each mod installs on its own).
// GitHub is read rather than the marketplace's clone under ~/.claude/plugins, which
// Claude Code leaves as it was while the marketplace's auto-update is off: the case
// this is for.

const MARKETPLACE = 'kadaliao'
const REPO = 'kadaliao/claude-mods'
const CHECK_EVERY_MS = 24 * 3_600_000
const CHECKED_KEY = 'update:checkedAt'
const TOLD_KEY = 'update:told'

export const latestUrl = (name: string) =>
  `https://raw.githubusercontent.com/${REPO}/main/${name}/.claude-plugin/plugin.json`

// "0.3.1" as [0, 3, 1], or null.
function parseVersion(s: string): number[] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(s.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

export function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  if (a === null || b === null) return false
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) return x > y
  }
  return false
}

// The `version` of a plugin.json's text, or undefined.
export function versionOf(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined
  try {
    const version = (JSON.parse(text) as { version?: unknown }).version
    return typeof version === 'string' && parseVersion(version) !== null ? version : undefined
  } catch {
    return undefined
  }
}

// A toast shows three lines of some 38 columns: longer, and the commands are cut off.
// Both are needed: `plugin update` alone does not refresh a third-party marketplace.
export const updateText = (name: string, latest: string) =>
  `有新版本 ${latest}：claude plugin marketplace update ${MARKETPLACE} && claude plugin update ${name}@${MARKETPLACE}`

export async function checkForUpdate($: EngineInterface): Promise<void> {
  if (await $.env.get('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC')) return
  const now = await $.clock.now()
  if (now - Number((await $.store.get(CHECKED_KEY)) ?? 0) < CHECK_EVERY_MS) return
  const name = $.plugin.name
  const current = versionOf(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))
  if (current === undefined) return
  // Counted before asking, so a network that fails is not asked again at every start.
  await $.store.set(CHECKED_KEY, now)
  const r = await $.http.fetch(latestUrl(name))
  const latest = r.ok ? versionOf(r.text) : undefined
  if (latest === undefined || !isNewer(latest, current) || (await $.store.get(TOLD_KEY)) === latest) return
  await $.store.set(TOLD_KEY, latest)
  $.ui.toast(updateText(name, latest), { timeoutMs: 15_000 })
}
