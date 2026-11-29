// One picture a tool call returned or the person pasted, as its row draws it. Its bytes stay in the
// module, not in state: a reload reads them back from the conversation.
export type Shot = {
  // A hash of the picture's bytes.
  id: string
  mime: string
  width: number
  height: number
  // What stands in its place where it cannot be drawn: a file name, "Chrome 截图".
  label: string
}

// Whether the terminal draws pictures, as found out this session; `hintAt` is
// the row that says how to get them (`hint`), the first time on this terminal.
export type Probe = { canDraw: 'unknown' | 'yes' | 'no'; hintAt?: string; hint?: string }

// Whether the terminal reads a picture from its file, as found out the first
// time a large one is drawn so (iTerm2 and tmux take bytes alone).
export type Files = 'unknown' | 'yes' | 'no'

declare module 'claude-code' {
  interface PluginState {
    peek: {
      // The pictures each tool call returned, by its tool_use_id, and the
      // pictures pasted into each prompt, by its row's id and by its text.
      shots: StateFamily<Shot[]>
      probe: Shaped<Probe>
      // Whether the verbose setting is on.
      verbose: boolean
      // Whether the person zoomed a row's pictures with the button under them, by the row's id.
      zoomed: StateFamily<boolean>
      files: Files
      // Whether the session runs in a herdr pane.
      herdr: boolean
    }
  }
}
