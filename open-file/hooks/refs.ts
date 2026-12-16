// Issue references in a reply (`owner/repo#123`) and where each repository is
// served from. Pure: where the hosts are learned is the caller's.
//
// Claude Code links such a reference itself, but to the host of the session's
// own git remote, whatever repository the reference names: in a folder that is
// no repository, to github.com. The caller learns the host of each repository
// the session meets, and the reply is drawn with those references as links of
// their own, which Claude Code leaves as they are.

import { SPECIAL, escapeLabel, unfencedLines } from './paths'

// A repository and the host it is served from, lower-cased host.
export type Repo = { host: string; owner: string; repo: string }

// One reference in the text: [from, to), and what it names.
export type Ref = { from: number; to: number; owner: string; repo: string; number: number }

// Past these Claude Code links no reference, nor does the mod.
const MOST_CHARS = 100_000
const MOST_LINES = 1_000
const OUTSIDE = new RegExp(SPECIAL.source, 'g')
const REF = /([A-Za-z0-9][\w.-]*)\/([\w.-]+)#(\d{1,9})(?![A-Za-z0-9-])/g
// What may not stand before a reference: a path, a name or an address it would
// be part of (`group/subgroup/project#1`, `x.owner/repo#1`). An `_` may: emphasis.
const GLUED = /[A-Za-z0-9.\-/@#]/
// A host, with a dot, as in a URL; a port after it.
const HOST = String.raw`[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+`
const NAME = String.raw`[A-Za-z0-9_.][\w.-]*`
// A web address inside a repository: a pull request, an issue, a commit, a file.
const WEB = new RegExp(
  String.raw`https?://(?:[^\s/@]+@)?(${HOST}(?::\d{1,5})?)/(${NAME})/(${NAME}?)(?:\.git(?![\w.-])|/(?:pull|pulls|issues|commit|commits|blob|tree|compare|actions|releases|-)(?![\w.-]))`,
  'g',
)
// A remote as git writes it, ssh or scp-like: `git@host:owner/repo.git`.
const SSH = new RegExp(
  String.raw`(?:ssh://)?[\w.-]+@(${HOST})(?::\d{1,5}(?=/))?[:/](${NAME})/(${NAME}?)(?:\.git)?(?=[\s"'<>)\]\x60,;]|$)`,
  'g',
)
// gh's `-R HOST/OWNER/REPO`, `--repo=HOST/OWNER/REPO`.
const GH_REPO = new RegExp(String.raw`(?:^|\s)(?:-R|--repo)(?:=|\s+)["']?(${HOST}(?::\d{1,5})?)/(${NAME})/(${NAME})(?=["'\s]|$)`, 'g')
// Folders a command works in: `cd x`, `pushd x`, `git -C x`.
const CD = /(?:^|[;&|(\n]\s*|\s)(?:cd|pushd|git\s+-C)\s+("[^"\n]*"|'[^'\n]*'|[^\s;&|()]+)/g
// Hosts Claude Code links no reference for.
const UNLINKED = new Set(['bitbucket.org', 'codeberg.org', 'gitea.com'])

const isName = (s: string) => s !== '' && s !== '.' && s !== '..'

// The key a repository's host is kept under: GitHub's names know no case.
export const repoKey = (owner: string, repo: string) => `${owner}/${repo}`.toLowerCase()

// The references in `text` Claude Code would link: two-part, in prose, none in
// code, a link, an address or a reply past its size.
export function findRefs(text: string): Ref[] {
  if (text.length > MOST_CHARS || text.split('\n', MOST_LINES + 1).length > MOST_LINES) return []
  const refs: Ref[] = []
  for (const { line, at } of unfencedLines(text)) {
    let prose = 0
    OUTSIDE.lastIndex = 0
    for (let m = OUTSIDE.exec(line); ; m = OUTSIDE.exec(line)) {
      scanProse(line.slice(prose, m === null ? line.length : m.index), at + prose, refs)
      if (m === null) break
      prose = m.index + m[0].length
    }
  }
  return refs
}

function scanProse(text: string, at: number, refs: Ref[]): void {
  REF.lastIndex = 0
  for (let m = REF.exec(text); m !== null; m = REF.exec(text)) {
    const [whole, owner = '', repo = '', number = ''] = m
    if (m.index > 0 && GLUED.test(text.charAt(m.index - 1))) continue
    if (!isName(repo) || repo.endsWith('.')) continue
    refs.push({ from: at + m.index, to: at + m.index + whole.length, owner, repo, number: Number(number) })
  }
}

// Where a reference's issue or pull request is on `host`, as Claude Code
// spells it there; undefined where it links none.
export function issueHref(host: string, owner: string, repo: string, number: number): string | undefined {
  const at = host.toLowerCase()
  if (UNLINKED.has(at)) return undefined
  const path = `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  return at === 'gitlab.com' ? `https://${at}/${path}/-/issues/${number}` : `https://${at}/${path}/issues/${number}`
}

// The text with each reference `hrefOf` answers drawn as a link to that href.
export function relink(text: string, refs: readonly Ref[], hrefOf: (ref: Ref) => string | undefined): string {
  let out = ''
  let at = 0
  for (const ref of refs) {
    const href = hrefOf(ref)
    if (href === undefined || ref.from < at) continue
    out += `${text.slice(at, ref.from)}[${escapeLabel(text.slice(ref.from, ref.to))}](${href})`
    at = ref.to
  }
  return at === 0 ? text : out + text.slice(at)
}

const repoOf = (host: string, owner: string, repo: string, keepPort: boolean): Repo | undefined => {
  const name = repo.replace(/\.git$/, '')
  if (!isName(owner) || !isName(name)) return undefined
  const at = (keepPort ? host : host.replace(/:\d+$/, '')).toLowerCase()
  return { host: at, owner, repo: name }
}

// The repositories a text names with their host: addresses inside one, git
// remotes, gh's `-R HOST/OWNER/REPO`.
export function reposIn(text: string): Repo[] {
  const out: Repo[] = []
  const add = (r: Repo | undefined) => r !== undefined && out.push(r)
  for (const m of text.matchAll(WEB)) add(repoOf(m[1] ?? '', m[2] ?? '', m[3] ?? '', true))
  for (const m of text.matchAll(SSH)) add(repoOf(m[1] ?? '', m[2] ?? '', m[3] ?? '', false))
  for (const m of text.matchAll(GH_REPO)) add(repoOf(m[1] ?? '', m[2] ?? '', m[3] ?? '', true))
  return out
}

// The repository a git remote URL names, two-part, on a host with a dot (an
// ssh alias names no host the web knows); undefined otherwise.
export function repoOfRemote(url: string): Repo | undefined {
  const u = url.trim()
  const web = new RegExp(String.raw`^https?://(?:[^\s/@]+@)?(${HOST}(?::\d{1,5})?)/(${NAME})/(${NAME})/?$`).exec(u)
  if (web !== null) return repoOf(web[1] ?? '', web[2] ?? '', web[3] ?? '', true)
  const ssh = new RegExp(String.raw`^(?:ssh://)?(?:[\w.-]+@)?(${HOST})(?::\d{1,5}(?=/))?[:/](${NAME})/(${NAME})/?$`).exec(u)
  return ssh === null ? undefined : repoOf(ssh[1] ?? '', ssh[2] ?? '', ssh[3] ?? '', false)
}

// The repositories a git config's remotes name.
export function remotesInConfig(config: string): Repo[] {
  const out: Repo[] = []
  let inRemote = false
  for (const raw of config.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('[')) inRemote = /^\[remote\s+"[^"]*"\]$/.test(line)
    else if (inRemote) {
      const url = /^url\s*=\s*(.+)$/.exec(line)?.[1]
      const repo = url === undefined ? undefined : repoOfRemote(url.replace(/^"(.*)"$/, '$1'))
      if (repo !== undefined) out.push(repo)
    }
  }
  return out
}

// The folders a shell command moves into or runs git in, as written.
export function foldersIn(command: string): string[] {
  const out: string[] = []
  for (const m of command.matchAll(CD)) {
    const folder = (m[1] ?? '').replace(/^(["'])(.*)\1$/, '$2')
    if (folder !== '' && folder !== '-' && !folder.includes('$') && !folder.includes('`')) out.push(folder)
  }
  return out
}
