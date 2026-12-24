import type { EngineInterface, RenderViewport } from 'claude-code'

import { isNewer } from './update'

// peek is deprecated: Claude Code draws thumbnails itself, in fullscreen, on the
// terminals below. Where it does, both draw and every picture shows twice, so the
// person is told once that peek can go. Where it does not (outside fullscreen, in
// tmux, on a third-party provider, an older version) nothing is said.

const TOLD_KEY = 'retired:told'
// The first Claude Code version that draws thumbnails in Ghostty and kitty, and in iTerm2.
const SINCE_KITTY = '2.1.353'
const SINCE_ITERM = '2.1.354'
// The first iTerm2 it draws them in.
const ITERM = '3.7.9'

// A toast shows three lines of some 38 columns: longer, and the command is cut off.
export const RETIRED_TEXT =
  'Claude Code 已自带缩略图，peek 已废弃，可以卸载：claude plugin uninstall peek@kadaliao'

const isAtLeast = (version: string, least: string) => version === least || isNewer(version, least)

// Whether Claude Code draws the thumbnails itself here, given fullscreen rendering.
async function isBuiltIn($: EngineInterface): Promise<boolean> {
  if ((await $.env.get('CLAUDE_CODE_IMAGE_THUMBNAILS')) === '0') return false
  // In herdr peek holds the pictures back until a click, which Claude Code does not.
  if ((await $.env.get('HERDR_ENV')) || (await $.env.get('TMUX'))) return false
  // Another provider, or a gateway.
  if ((await $.env.get('CLAUDE_CODE_USE_BEDROCK')) || (await $.env.get('CLAUDE_CODE_USE_VERTEX'))) return false
  if ((await $.env.get('CLAUDE_CODE_USE_FOUNDRY')) || (await $.env.get('ANTHROPIC_BASE_URL'))) return false
  const { version } = await $.session.version()
  const program = await $.env.get('TERM_PROGRAM')
  if (program === 'iTerm.app') {
    return isAtLeast(version, SINCE_ITERM) && isAtLeast((await $.env.get('TERM_PROGRAM_VERSION')) ?? '', ITERM)
  }
  const isKitty = program === 'ghostty' || /^xterm-(ghostty|kitty)$/.test((await $.env.get('TERM')) ?? '')
  return isKitty && isAtLeast(version, SINCE_KITTY)
}

// Looked into once a session, at the first row with a picture in fullscreen.
let isAsked = false

export async function sayRetired($: EngineInterface, viewport: RenderViewport | undefined): Promise<void> {
  if (isAsked || viewport?.isFullscreen !== true) return
  isAsked = true
  if ((await $.store.get(TOLD_KEY)) === true || !(await isBuiltIn($))) return
  await $.store.set(TOLD_KEY, true)
  $.ui.toast(RETIRED_TEXT, { timeoutMs: 15_000 })
}
