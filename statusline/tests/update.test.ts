import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { expect, mock, test } from 'claude-code/testing'

import { isNewer, latestUrl, updateText, versionOf } from '../hooks/update'

// The same test is in every mod of the marketplace; NAME is the one line that differs.
const NAME = 'statusline'
const LATEST_URL = `https://raw.githubusercontent.com/kadaliao/claude-mods/main/${NAME}/.claude-plugin/plugin.json`
const NOW = 1_000_000_000
const DAY = 86_400_000
// A store from a check over a day ago. The clock is not moved on a day instead:
// a mod's own timers (peek's runs every second) would fire all the way there.
const CHECKED_YESTERDAY = { 'update:checkedAt': NOW - DAY - 1 }

type World = {
  installed?: string
  github?: string | null // null: the network fails
  stored?: Record<string, unknown>
  env?: Record<string, string>
}

function world(on: On, { installed = '0.3.1', github = '0.4.0', stored = {}, env = {} }: World) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on, stored)
  mock.env(on, env)
  const fetched: string[] = []
  const toasts: string[] = []
  // What a mod's own session.start asks of the world beside the check.
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('env.set', () => ({ value: {} }))
  on('fs.read', (_, e) => {
    if (!e.path.endsWith('/.claude-plugin/plugin.json')) throw new Error('ENOENT')
    return { value: JSON.stringify({ name: NAME, version: installed }) }
  })
  on('http.fetch', (_, e) => {
    fetched.push(e.url)
    if (github === null) throw new Error('offline')
    const text = JSON.stringify({ name: NAME, version: github })
    return { value: { status: 200, ok: true, headers: {}, text } }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  return { clock, fetched, toasts }
}

async function start($: Engine, w: ReturnType<typeof world>, isInteractive = true) {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive })
  await w.clock.settle()
}

test('versions are compared as numbers', () => {
  expect(isNewer('0.3.1', '0.3.0')).toBe(true)
  expect(isNewer('0.10.0', '0.9.9')).toBe(true)
  expect(isNewer('0.3.1', '0.3.1')).toBe(false)
  expect(isNewer('0.3.0', '0.3.1')).toBe(false)
  expect(isNewer('main', '0.3.1')).toBe(false)
  expect(versionOf('{"version":"1.2.3"}')).toBe('1.2.3')
  expect(versionOf('404: Not Found')).toBeUndefined()
  expect(versionOf('{"version":"next"}')).toBeUndefined()
  expect(latestUrl(NAME)).toBe(LATEST_URL)
})

test('the mention fits the three lines a toast shows', () => {
  const lines: string[] = []
  // Broken at spaces, as the toast does; a Chinese character takes two columns.
  const width = (t: string) => [...t].reduce((n, c) => n + (c > '\u2e7f' ? 2 : 1), 0)
  for (const word of updateText(NAME, '10.10.10').split(' ')) {
    const last = lines.at(-1)
    if (last !== undefined && width(`${last} ${word}`) <= 38) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  expect(lines.length).toBeLessThanOrEqual(3)
})

test('a newer version on GitHub is mentioned, and GitHub is not asked again that day', async ($, on) => {
  const w = world(on, {})
  await start($, w)
  expect(w.fetched).toEqual([LATEST_URL])
  expect(w.toasts).toEqual([updateText(NAME, '0.4.0')])
  expect(w.toasts[0]).toContain(`claude plugin update ${NAME}@kadaliao`)
  await start($, w)
  expect(w.fetched).toHaveLength(1)
  expect(w.toasts).toHaveLength(1)
})

test('a day later GitHub is asked again, and a version already mentioned is not mentioned again', async ($, on) => {
  const w = world(on, { stored: { ...CHECKED_YESTERDAY, 'update:told': '0.4.0' } })
  await start($, w)
  expect(w.fetched).toHaveLength(1)
  expect(w.toasts).toEqual([])
})

test('a version newer than the one mentioned is mentioned', async ($, on) => {
  const w = world(on, { github: '0.4.1', stored: { ...CHECKED_YESTERDAY, 'update:told': '0.4.0' } })
  await start($, w)
  expect(w.toasts).toEqual([updateText(NAME, '0.4.1')])
})

test('nothing is said when the installed version is the latest or newer', async ($, on) => {
  const same = world(on, { github: '0.3.1' })
  await start($, same)
  expect(same.fetched).toHaveLength(1)
  expect(same.toasts).toEqual([])
})

test('nothing is said when GitHub has an older version', async ($, on) => {
  const w = world(on, { github: '0.3.0' })
  await start($, w)
  expect(w.fetched).toHaveLength(1)
  expect(w.toasts).toEqual([])
})

test('a failing network says nothing and is not asked again that day', async ($, on) => {
  const w = world(on, { github: null })
  await start($, w)
  await start($, w)
  expect(w.fetched).toHaveLength(1)
  expect(w.toasts).toEqual([])
})

test('no check with nonessential traffic off', async ($, on) => {
  const w = world(on, { env: { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } })
  await start($, w)
  expect(w.fetched).toEqual([])
  expect(w.toasts).toEqual([])
})

test('a session nobody watches does not check', async ($, on) => {
  const w = world(on, {})
  await start($, w, false)
  expect(w.fetched).toEqual([])
})
