import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

import { findRefs, foldersIn, issueHref, relink, remotesInConfig, repoOfRemote, reposIn } from '../hooks/refs'

const HOME = '/Users/me'
const GHE = 'github.corp.example'
const REPLY = 'Pushed a fix to frodo/frodo#16046, which so/search#3429 needs.'
const LINKED = `Pushed a fix to [frodo/frodo#16046](https://${GHE}/frodo/frodo/issues/16046), which so/search#3429 needs.`

const refsOf = (text: string) => findRefs(text).map(r => `${r.owner}/${r.repo}#${r.number}`)

test('references are found in prose only, two-part, as Claude Code links them', () => {
  expect(refsOf('Fixed frodo/frodo#16046 and so/search#3429.')).toEqual(['frodo/frodo#16046', 'so/search#3429'])
  expect(refsOf('修好了frodo/frodo#16046的类型检查，**so/search#3429** 和 _a/b#1_ 也是')).toEqual([
    'frodo/frodo#16046',
    'so/search#3429',
    'a/b#1',
  ])
  // Not a bare number, a nested path, code, a link, an address or a fence.
  expect(refsOf('#12, group/sub/project#3, `a/b#4`, [a/b#5](https://x.dev), https://x.dev/a/b#6, me@a/b#7')).toEqual([])
  expect(refsOf('```\nfrodo/frodo#1\n```\nafter a/b#2')).toEqual(['a/b#2'])
  expect(refsOf('a/b#12x, a/b#1-2, a/..#3, kadaliao/claude-mods#10')).toEqual(['kadaliao/claude-mods#10'])
  // Past Claude Code's size no reference is linked.
  expect(refsOf(`${'x\n'.repeat(1_000)}a/b#1`)).toEqual([])
})

test('a reference links where its host keeps issues, as Claude Code spells it', () => {
  expect(issueHref(GHE, 'frodo', 'frodo', 16046)).toBe(`https://${GHE}/frodo/frodo/issues/16046`)
  expect(issueHref('GitHub.com', 'a', 'b', 1)).toBe('https://github.com/a/b/issues/1')
  expect(issueHref('gitlab.com', 'a', 'b', 2)).toBe('https://gitlab.com/a/b/-/issues/2')
  expect(issueHref('bitbucket.org', 'a', 'b', 3)).toBeUndefined()
  const text = 'See frodo/frodo#1 and a/b#2.'
  const refs = findRefs(text)
  expect(relink(text, refs, r => (r.owner === 'frodo' ? 'https://x/1' : undefined))).toBe('See [frodo/frodo#1](https://x/1) and a/b#2.')
  expect(relink(text, refs, () => undefined)).toBe(text)
  expect(relink('a_b/c_d#1', findRefs('a_b/c_d#1'), () => 'https://x/1')).toBe('[a\\_b/c\\_d#1](https://x/1)')
})

test('repositories and their hosts are read from addresses, remotes and gh', () => {
  const said = [
    `https://${GHE}/frodo/frodo/pull/16046`,
    `origin\tgit@${GHE}:so/search.git (fetch)`,
    'gh pr checks 1 -R github.corp.example/dae/web',
    'https://gitlab.com/g/p/-/merge_requests/4',
    'git clone https://github.com/kadaliao/claude-mods.git',
    'ssh://git@git.example.org:2222/team/tool.git',
    // Not inside a repository: no host taken.
    'https://docs.python.org/3/library/re.html https://example.com/a/b',
  ].join('\n')
  expect(reposIn(said).map(r => `${r.host} ${r.owner}/${r.repo}`).sort()).toEqual([
    'git.example.org team/tool',
    'github.com kadaliao/claude-mods',
    'github.corp.example dae/web',
    `${GHE} frodo/frodo`,
    `${GHE} so/search`,
    'gitlab.com g/p',
  ].sort())

  expect(repoOfRemote(`git@${GHE}:frodo/frodo.git`)).toEqual({ host: GHE, owner: 'frodo', repo: 'frodo' })
  expect(repoOfRemote('https://token@GitHub.com/a/b/')).toEqual({ host: 'github.com', owner: 'a', repo: 'b' })
  expect(repoOfRemote('https://git.example.org:8443/a/b.git')).toEqual({ host: 'git.example.org:8443', owner: 'a', repo: 'b' })
  // An ssh alias, a nested group, a local path: no host the web knows.
  expect(repoOfRemote('github-work:a/b.git')).toBeUndefined()
  expect(repoOfRemote('https://gitlab.com/g/sub/p.git')).toBeUndefined()
  expect(repoOfRemote('/srv/git/a.git')).toBeUndefined()

  const config = `[core]\n\turl = https://not.a/re/mote\n[remote "origin"]\n\turl = git@${GHE}:frodo/frodo.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n[remote "upstream"]\n\turl = https://github.com/up/frodo\n`
  expect(remotesInConfig(config)).toEqual([
    { host: GHE, owner: 'frodo', repo: 'frodo' },
    { host: 'github.com', owner: 'up', repo: 'frodo' },
  ])
  expect(foldersIn('cd ~/w/frodo && git -C "/a b/c" log; (cd ../x); cd -; cd $TMP; pushd src')).toEqual(['~/w/frodo', '/a b/c', '../x', 'src'])
})

// The world beneath the mod: folders holding files, git working copies among
// them, the session in `cwd`, its store, and the text each reply is drawn with.
type World = { cwd: string; root?: string; files: Record<string, string>; dirs?: Record<string, string[]>; env?: Record<string, string>; stored?: Record<string, unknown> }

function world(on: On, { cwd, root = cwd, files, dirs = {}, env = {}, stored = {} }: World) {
  const clock = mock.clock(on)
  const store: Record<string, unknown> = { ...stored }
  on('store.get', (_, e) => ({ value: store[e.key] }))
  on('store.set', (_, e) => {
    store[e.key] = JSON.parse(JSON.stringify(e.value))
    return { value: undefined }
  })
  mock.env(on, { HOME, ...env })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('env.set', () => ({ value: {} }))
  on('session.cwd', () => ({ value: cwd }))
  on('session.root', () => ({ value: root }))
  const isDir = (path: string) => dirs[path] !== undefined || Object.keys(files).some(f => f.startsWith(`${path}/`))
  on('fs.stat', (_, e) => {
    const text = files[e.path]
    if (text !== undefined) return { value: { kind: 'file', size: text.length, mtimeMs: 1, isLink: false } }
    if (isDir(e.path)) return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } }
    throw new Error(`stat ${e.path} failed: ENOENT`)
  })
  on('fs.read', (_, e) => {
    const text = files[e.path]
    if (text === undefined) throw new Error(`read ${e.path} failed: ENOENT`)
    return { value: text }
  })
  on('fs.exists', (_, e) => ({ value: files[e.path] !== undefined || isDir(e.path) }))
  on('fs.list', (_, e) => ({ value: (dirs[e.path ?? cwd] ?? []).map(name => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })) }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{(e.props as { text?: string }).text ?? 'engine'}</Text>
  })
  return { clock, store }
}

const gitConfig = (url: string) => `[remote "origin"]\n\turl = ${url}\n`

async function start($: Engine, w: ReturnType<typeof world>) {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await w.clock.settle()
}

async function drawn($: Engine, text: string, isFullscreen = false): Promise<string | undefined> {
  const ui = await $.ui.mount({
    plugin: 'open-file',
    component: 'AssistantMessage',
    requestId: 'm1',
    props: { text, isFirstOfReply: true },
    viewport: { columns: 160, rows: 40, isFullscreen },
    surface: 'terminal',
  })
  const md = await ui.find({ type: 'Markdown' })
  const out = md === undefined ? (await ui.find({ type: 'Text' }))?.text : String(md.props.text)
  await ui.unmount()
  return out
}

test('a reference links to the host of the checkout beside the session, not to github.com', async ($, on) => {
  const w = world(on, {
    cwd: `${HOME}/w/douban/notes`,
    dirs: { [`${HOME}/w/douban`]: ['notes', 'frodo', 'mine'] },
    files: {
      [`${HOME}/w/douban/frodo/.git/config`]: gitConfig(`git@${GHE}:frodo/frodo.git`),
      [`${HOME}/w/douban/mine/.git/config`]: gitConfig('git@github.com:me/mine.git'),
    },
  })
  await start($, w)
  expect(await drawn($, REPLY)).toBe(LINKED)
  expect(await drawn($, 'and me/mine#2')).toBe('and [me/mine#2](https://github.com/me/mine/issues/2)')
})

test('a worktree is known by its main repository’s remotes', async ($, on) => {
  const w = world(on, {
    cwd: `${HOME}/w/frodo-fix/models`,
    files: {
      [`${HOME}/w/frodo-fix/.git`]: `gitdir: ${HOME}/w/frodo/.git/worktrees/frodo-fix\n`,
      [`${HOME}/w/frodo/.git/worktrees/frodo-fix/commondir`]: '../..\n',
      [`${HOME}/w/frodo/.git/config`]: gitConfig(`https://${GHE}/frodo/frodo.git`),
    },
  })
  await start($, w)
  expect(await drawn($, REPLY)).toBe(LINKED)
})

test('what a tool call prints or works in teaches a repository’s host, kept for the next session', async ($, on) => {
  const w = world(on, {
    cwd: `${HOME}/notes`,
    files: {
      [`${HOME}/w/search/.git/config`]: gitConfig(`git@${GHE}:so/search.git`),
      [`${HOME}/w/search/models/term.py`]: 'x = 1\n',
    },
  })
  on('tool.call', (_, e) => {
    const text = e.tool === 'Bash' ? `https://${GHE}/frodo/frodo/pull/16046\n` : 'ok'
    return { result: text, text }
  })
  await start($, w)
  expect(await drawn($, REPLY)).toBe(REPLY)

  await $.tool.call({ tool: 'Bash', command: 'gh pr edit 16046 --body-file pr.md' })
  await w.clock.settle()
  expect(await drawn($, REPLY)).toBe(LINKED)

  await $.tool.call({ tool: 'Read', file_path: `${HOME}/w/search/models/term.py` })
  await w.clock.settle()
  const both = `Pushed a fix to [frodo/frodo#16046](https://${GHE}/frodo/frodo/issues/16046), which [so/search#3429](https://${GHE}/so/search/issues/3429) needs.`
  expect(await drawn($, REPLY)).toBe(both)
  expect(w.store.hosts).toEqual({ 'frodo/frodo': GHE, 'so/search': GHE })
})

test('what earlier sessions learned links at once; the session’s own checkout wins', async ($, on) => {
  const w = world(on, {
    cwd: `${HOME}/w/frodo`,
    files: { [`${HOME}/w/frodo/.git/config`]: gitConfig(`git@${GHE}:frodo/frodo.git`) },
    stored: { hosts: { 'frodo/frodo': 'github.com', 'so/search': GHE } },
  })
  await start($, w)
  const both = `Pushed a fix to [frodo/frodo#16046](https://${GHE}/frodo/frodo/issues/16046), which [so/search#3429](https://${GHE}/so/search/issues/3429) needs.`
  expect(await drawn($, REPLY)).toBe(both)
})

test('in fullscreen a reference and a file path are both linked', async ($, on) => {
  const w = world(on, {
    cwd: `${HOME}/w/frodo`,
    files: {
      [`${HOME}/w/frodo/.git/config`]: gitConfig(`git@${GHE}:frodo/frodo.git`),
      [`${HOME}/w/frodo/models/search.py`]: 'x = 1\n',
    },
  })
  await start($, w)
  expect(await drawn($, 'Fixed models/search.py:1 for frodo/frodo#16046.', true)).toBe(
    `Fixed [models/search.py:1](file://${HOME}/w/frodo/models/search.py#L1) for [frodo/frodo#16046](https://${GHE}/frodo/frodo/issues/16046).`,
  )
})

test('with FORCE_HYPERLINK=0 a reference stays as Claude Code draws it', async ($, on) => {
  const w = world(on, {
    cwd: `${HOME}/w/frodo`,
    env: { FORCE_HYPERLINK: '0' },
    files: { [`${HOME}/w/frodo/.git/config`]: gitConfig(`git@${GHE}:frodo/frodo.git`) },
  })
  await start($, w)
  expect(await drawn($, REPLY)).toBe(REPLY)
})
