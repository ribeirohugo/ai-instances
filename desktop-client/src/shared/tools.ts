// The AIs the app knows, kept in step with core/internal/domain/tool.go
// (checked by src/main/cli.test.ts), plus what only the app needs: the files
// it can edit and the texts about each AI.

export const TOOL_IDS = ['claude', 'copilot', 'codex'] as const
export type ToolId = (typeof TOOL_IDS)[number]

/** A file of an instance the app can edit, in a tab of its own. */
export interface ConfigFileInfo {
  file: string
  /** json is checked before saving; jsonc may have comments, so it is not. */
  kind: 'json' | 'jsonc' | 'text'
  hint: string
  placeholder: string
}

export interface Tool {
  /** The command that starts it, and the prefix of its instances' names. */
  id: ToolId
  label: string
  /** Variable that points it at a config folder. */
  configEnv: string
  /** Config folder of the original, in the home folder. */
  mainDir: string
  files: readonly ConfigFileInfo[]
  /** What copying a setup copies. */
  copies: string
  /** Arguments that continue the last conversation. */
  continueArgs: string
  /** It can show the instance's name (settings.json). */
  badge: boolean
  /**
   * The original's instructions file an instance can load through an import
   * line in its own (`share` / `unshare`), or '' when the AI cannot.
   */
  share: string
  /** It can continue a session in a new one (fork), as core/internal/domain/tool.go says. */
  fork: boolean
  /** The app offers its options (src/shared/launch.ts) when opening it. */
  launchOptions: boolean
  /** The app lists and edits its skills, agents and commands (src/main/library.ts). */
  library: boolean
  /** The app can read its plan usage. */
  usage: boolean
  /** Where to see the usage when the app cannot read it. */
  usageHelp: string
  /** A caveat about its logins, or ''. */
  loginNote: string
}

export const TOOLS: readonly Tool[] = [
  {
    id: 'claude',
    fork: true,
    label: 'Claude Code',
    configEnv: 'CLAUDE_CONFIG_DIR',
    mainDir: '.claude',
    files: [
      {
        file: 'settings.json',
        kind: 'json',
        hint: 'Permissions, hooks, environment variables, model and status line for this instance only. The name badge is here too, as statusLine and companyAnnouncements.',
        placeholder: '{\n}'
      },
      {
        file: 'CLAUDE.md',
        kind: 'text',
        hint: 'Instructions Claude Code reads in every project when it runs as this instance (its global memory).',
        placeholder: '# Instructions for Claude Code'
      },
      { file: 'keybindings.json', kind: 'json', hint: 'Custom keyboard shortcuts for this instance.', placeholder: '{\n}' }
    ],
    copies: 'CLAUDE.md, settings.json, keybindings.json, skills, agents and commands',
    continueArgs: '-c',
    badge: true,
    share: 'CLAUDE.md',
    launchOptions: true,
    library: true,
    usage: true,
    usageHelp: '',
    loginNote: ''
  },
  {
    id: 'copilot',
    fork: false,
    label: 'GitHub Copilot CLI',
    configEnv: 'COPILOT_HOME',
    mainDir: '.copilot',
    files: [
      {
        file: 'settings.json',
        kind: 'jsonc',
        hint: 'Model, permissions, status line and other settings for this instance only. The name badge is here too, as statusLine and companyAnnouncements.',
        placeholder: '{\n}'
      },
      {
        file: 'copilot-instructions.md',
        kind: 'text',
        hint: 'Instructions Copilot reads in every project when it runs as this instance.',
        placeholder: '# Instructions for Copilot'
      },
      {
        file: 'mcp-config.json',
        kind: 'jsonc',
        hint: 'MCP servers of this instance. It often holds tokens, so it is never copied to another instance.',
        placeholder: '{\n  "mcpServers": {}\n}'
      }
    ],
    copies:
      'copilot-instructions.md, settings.json, lsp-config.json, instructions, skills, agents and hooks (not MCP servers, which often hold tokens)',
    continueArgs: '--continue',
    badge: true,
    share: '',
    launchOptions: false,
    library: false,
    usage: false,
    usageHelp: "The app cannot read Copilot's plan usage. Type /usage in a session, or see your Copilot settings on GitHub.",
    loginNote:
      "Until you run /login in it, Copilot may start with a login it finds elsewhere: another instance's, or the GitHub CLI's (gh)."
  },
  {
    id: 'codex',
    fork: false,
    label: 'OpenAI Codex CLI',
    configEnv: 'CODEX_HOME',
    mainDir: '.codex',
    files: [
      {
        file: 'config.toml',
        kind: 'text',
        hint: 'Model, approvals, sandbox and MCP servers for this instance only.',
        placeholder: '# model = "..."'
      },
      {
        file: 'AGENTS.md',
        kind: 'text',
        hint: 'Instructions Codex reads in every project when it runs as this instance.',
        placeholder: '# Instructions for Codex'
      }
    ],
    copies: 'AGENTS.md, config.toml (MCP servers included), prompts, skills and rules',
    continueArgs: 'resume --last',
    badge: false,
    share: '',
    launchOptions: false,
    library: false,
    usage: false,
    usageHelp: "The app cannot read Codex's plan usage. Type /status in a session to see it.",
    loginNote: ''
  }
]

export function getTool(id: ToolId): Tool {
  return TOOLS.find((t) => t.id === id)!
}

export function isToolId(id: unknown): id is ToolId {
  return TOOL_IDS.includes(id as ToolId)
}
