import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { expect, mock, test } from 'claude-code/testing'

import { RETIRED_TEXT } from '../hooks/retired'
import { PNG } from './fixtures'

const GHOSTTY = { TERM_PROGRAM: 'ghostty', TERM: 'xterm-ghostty' }

function world(on: On, env: Record<string, string>, version = '2.1.353', stored: Record<string, unknown> = {}) {
  const clock = mock.clock(on)
  mock.store(on, stored)
  mock.env(on, env)
  const toasts: string[] = []
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>row</Text>
  })
  on('session.version', () => ({ value: { version } as never }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  return { clock, toasts }
}

// Draws the row of a Read that returned a picture.
async function draws($: Engine, w: ReturnType<typeof world>, id = 'toolu_1', isFullscreen = true) {
  const ui = await $.ui.mount({
    plugin: 'peek',
    surface: 'terminal',
    component: 'ToolUse',
    requestId: id,
    viewport: { columns: 100, rows: 40, isFullscreen },
    props: {
      tool_use_id: id,
      tool: 'Read',
      input: { file_path: '/work/shot.png' },
      output: { type: 'image', file: { base64: PNG, type: 'image/png' } },
      isRunning: false,
      isErrored: false,
      isInterrupted: false,
      isExpanded: false,
    },
  } as never)
  await w.clock.settle()
  expect(await ui.find({ type: 'Image' })).toBeDefined()
  await ui.unmount()
}

test('where Claude Code draws thumbnails itself, the person is told once that peek can go', async ($, on) => {
  const w = world(on, GHOSTTY)
  await draws($, w)
  await draws($, w, 'toolu_2')
  expect(w.toasts).toEqual([RETIRED_TEXT])
})

test('it is not said again in a later session', async ($, on) => {
  const w = world(on, GHOSTTY, '2.1.360', { 'retired:told': true })
  await draws($, w)
  expect(w.toasts).toEqual([])
})

test('outside fullscreen nothing is said', async ($, on) => {
  const w = world(on, GHOSTTY)
  await draws($, w, 'toolu_1', false)
  expect(w.toasts).toEqual([])
})

const ITERM = { TERM_PROGRAM: 'iTerm.app', TERM: 'xterm-256color' }
const CASES: [string, Record<string, string>, string, boolean][] = [
  ['kitty', { TERM: 'xterm-kitty' }, '2.1.353', true],
  ['iTerm2 3.7.9', { ...ITERM, TERM_PROGRAM_VERSION: '3.7.9' }, '2.1.354', true],
  ['iTerm2 3.7.9 on 2.1.353', { ...ITERM, TERM_PROGRAM_VERSION: '3.7.9' }, '2.1.353', false],
  ['iTerm2 3.7.8', { ...ITERM, TERM_PROGRAM_VERSION: '3.7.8' }, '2.1.354', false],
  ['an older Claude Code', GHOSTTY, '2.1.352', false],
  ['another terminal', { TERM_PROGRAM: 'WezTerm', TERM: 'xterm-256color' }, '2.1.360', false],
  ['tmux', { ...GHOSTTY, TMUX: '/tmp/tmux-501/default,1,0' }, '2.1.360', false],
  ['herdr', { ...GHOSTTY, HERDR_ENV: '1' }, '2.1.360', false],
  ['Bedrock', { ...GHOSTTY, CLAUDE_CODE_USE_BEDROCK: '1' }, '2.1.360', false],
  ['thumbnails turned off', { ...GHOSTTY, CLAUDE_CODE_IMAGE_THUMBNAILS: '0' }, '2.1.360', false],
]
for (const [name, env, version, isTold] of CASES) {
  test(`${name}: ${isTold ? 'told' : 'nothing is said'}`, async ($, on) => {
    const w = world(on, env, version)
    await draws($, w)
    expect(w.toasts).toEqual(isTold ? [RETIRED_TEXT] : [])
  })
}
