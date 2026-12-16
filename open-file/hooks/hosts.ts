// Where each repository the session meets is served from, learned as it goes,
// and a reply's `owner/repo#123` drawn as a link to that host (see refs.ts).
//
// Learned from: the git remotes of the session's folder, of the folders beside
// it and in it, and of each folder a tool call works in (a file it reads or
// edits, a `cd`); and from what tool calls write and print: a pull request's
// address, a remote, gh's `-R HOST/OWNER/REPO`. Kept between sessions.

import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { resolvePath } from './paths'
import { findRefs, foldersIn, issueHref, relink, remotesInConfig, repoKey, reposIn } from './refs'
import type { Repo } from './refs'

// What the session knows: each repository's host, by repoKey, the newest last.
// A reply drawn reads it, and is drawn again when it changes.
const hosts = atom({ plugin: 'open-file', key: 'hosts' } as const, {}, { shape: 'hosts-1' })
const STORE_KEY = 'hosts'
// The most repositories kept: past it, the ones learned first are dropped.
const MOST_REPOS = 500
// The most folders looked into at the start, so many at a time.
const MOST_DIRS = 400
const BATCH = 32
// The most of one tool call's output read for repositories.
const MOST_TEXT = 200_000
// How far up from a folder its working copy is looked for.
const MOST_UP = 40
// The tools whose `path` names a folder or file they work in.
const PATH_TOOLS = new Set(['Grep', 'Glob', 'LS'])
// The most folders remembered with the working copy they are in.
const MOST_FOLDERS = 5_000

let home: string | undefined
// Each folder looked into, and the working copy it is in (its top), or null.
const copyOfFolder = new Map<string, string | null>()
// Working copies whose remotes were read.
const readCopies = new Set<string>()

async function homeOf($: EngineInterface): Promise<string> {
  home ??= (await $.env.get('HOME')) ?? ''
  return home
}

const parentOf = (dir: string) => dir.slice(0, Math.max(1, dir.lastIndexOf('/')))
const isBelow = (dir: string, top: string) => top !== '' && dir.startsWith(`${top}/`)

function isHostMap(v: unknown): v is Record<string, string> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every(x => typeof x === 'string')
}

// The git config a working copy at `dir` reads: its `.git/config`, or for a
// worktree its main repository's. Undefined where `dir` holds no `.git`.
async function configOf($: EngineInterface, dir: string): Promise<string | undefined> {
  const dotGit = `${dir}/.git`
  const stat = await $.fs.stat(dotGit).catch(() => undefined)
  if (stat?.kind === 'dir') return $.fs.read(`${dotGit}/config`).catch(() => undefined)
  if (stat?.kind !== 'file') return undefined
  const gitdir = /^gitdir:\s*(.+)$/m.exec(await $.fs.read(dotGit).catch(() => ''))?.[1]?.trim()
  const own = gitdir === undefined ? undefined : resolvePath(gitdir, dir, undefined)
  if (own === undefined) return undefined
  const common = (await $.fs.read(`${own}/commondir`).catch(() => '')).trim()
  const main = common === '' ? own : (resolvePath(common, own, undefined) ?? own)
  return $.fs.read(`${main}/config`).catch(() => undefined)
}

// The repositories the remotes of the working copy at `dir` name; none the
// second time it is asked.
async function remotesOf($: EngineInterface, dir: string): Promise<Repo[]> {
  if (readCopies.has(dir)) return []
  readCopies.add(dir)
  const config = await configOf($, dir)
  return config === undefined ? [] : remotesInConfig(config)
}

// The top of the working copy `dir` is in, or null: no higher than below the
// home folder or the root.
async function copyOf($: EngineInterface, dir: string): Promise<string | null> {
  const top = await homeOf($)
  const asked: string[] = []
  let found: string | null = null
  for (let at = dir, i = 0; i < MOST_UP && at !== '/' && at !== top; i++, at = parentOf(at)) {
    const known = copyOfFolder.get(at)
    if (known !== undefined) {
      found = known
      break
    }
    asked.push(at)
    if ((await $.fs.stat(`${at}/.git`).catch(() => undefined)) !== undefined) {
      found = at
      break
    }
  }
  if (copyOfFolder.size > MOST_FOLDERS) copyOfFolder.clear()
  for (const at of asked) copyOfFolder.set(at, found)
  return found
}

async function childrenOf($: EngineInterface, dir: string): Promise<string[]> {
  const entries = await $.fs.list(dir).catch(() => [])
  return entries.filter(x => x.kind === 'dir' && !x.name.startsWith('.')).map(x => `${dir}/${x.name}`)
}

// Takes in repositories and their hosts; a later one in `found` wins.
async function learn($: EngineInterface, found: readonly Repo[]): Promise<void> {
  if (found.length === 0) return
  const known = await read($, hosts)
  if (found.every(r => known[repoKey(r.owner, r.repo)] === r.host)) return
  const now = await update($, hosts, old => {
    const out = { ...old }
    for (const r of found) {
      const key = repoKey(r.owner, r.repo)
      delete out[key]
      out[key] = r.host
    }
    const keys = Object.keys(out)
    for (const key of keys.slice(0, Math.max(0, keys.length - MOST_REPOS))) delete out[key]
    return out
  })
  await $.store.set(STORE_KEY, now)
}

// At the start: what earlier sessions learned, under what this one has.
export async function loadHosts($: EngineInterface): Promise<void> {
  const stored = await $.store.get(STORE_KEY)
  if (isHostMap(stored)) await update($, hosts, old => ({ ...stored, ...old }))
}

// At the start: the remotes of the working copies in the session's folder and
// beside it, then of the one it is in, which wins. A folder is listed only
// below the home folder, never the home folder itself.
export async function scanNearby($: EngineInterface): Promise<void> {
  const top = await homeOf($)
  const root = await $.session.root()
  const cwd = await $.session.cwd()
  const nearby: string[] = []
  for (const dir of [parentOf(root), root]) if (isBelow(dir, top)) nearby.push(...(await childrenOf($, dir)))
  const own: string[] = []
  for (const dir of [root, cwd]) {
    const copy = await copyOf($, dir)
    if (copy !== null) own.push(copy)
  }
  // The session's own copy last, whatever the cap.
  const unique = [...new Set([...nearby.slice(0, MOST_DIRS).filter(dir => !own.includes(dir)), ...own])]
  const found: Repo[] = []
  for (let i = 0; i < unique.length; i += BATCH) {
    const batch = await Promise.all(unique.slice(i, i + BATCH).map(dir => remotesOf($, dir)))
    found.push(...batch.flat())
  }
  await learn($, found)
}

// After a tool call: the repositories it names, and the remotes of the
// working copies it worked in.
export async function learnFromCall($: EngineInterface, input: Record<string, unknown>, output: string, cwd: string): Promise<void> {
  const command = typeof input.command === 'string' ? input.command : ''
  const found = reposIn(`${command}\n${output.slice(0, MOST_TEXT)}`)
  const top = await homeOf($)
  const toAbs = (path: string) => resolvePath(path, cwd, top === '' ? undefined : top)
  const folders: (string | undefined)[] = []
  for (const key of ['file_path', 'notebook_path']) {
    const path = input[key]
    const file = typeof path === 'string' ? toAbs(path) : undefined
    if (file !== undefined) folders.push(parentOf(file))
  }
  if (PATH_TOOLS.has(String(input.tool)) && typeof input.path === 'string') folders.push(toAbs(input.path))
  for (const folder of foldersIn(command)) folders.push(toAbs(folder))
  for (const folder of new Set(folders)) {
    if (folder === undefined) continue
    const copy = await copyOf($, folder)
    if (copy !== null) found.push(...(await remotesOf($, copy)))
  }
  await learn($, found)
}

// A reply's text with each `owner/repo#123` whose host is known drawn as a
// link there; the text itself when none is, or links are off.
export async function relinkRefs($: EngineInterface, text: string): Promise<string> {
  const refs = findRefs(text)
  if (refs.length === 0) return text
  // As Claude Code reads it: 0 draws no reference as a link.
  const forced = await $.env.get('FORCE_HYPERLINK')
  if (forced !== undefined && forced !== '' && Number.parseInt(forced, 10) === 0) return text
  const known = await read($, hosts)
  return relink(text, refs, ref => {
    const host = known[repoKey(ref.owner, ref.repo)]
    return host === undefined ? undefined : issueHref(host, ref.owner, ref.repo, ref.number)
  })
}
