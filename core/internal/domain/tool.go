package domain

import "strings"

// Tool is an AI command line tool whose instances are managed here. Every
// supported one keeps its login, settings and history in one folder and has
// an environment variable that moves that folder: that is all an instance
// needs. To support another AI, add it to Tools and teach the State adapter
// to read its account.
type Tool struct {
	// ID is the command that starts the AI and the prefix of its instances'
	// names: copilot, as in copilot-work.
	ID string
	// Label is the product name, for messages.
	Label string
	// ConfigEnv is the variable that points the AI at a config folder.
	ConfigEnv string
	// MainDir is the config folder of the original, in the home folder.
	MainDir string
	// InstallURL says how to install the AI.
	InstallURL string
	// Login says how to log in and how to see the account in use.
	Login string
	// LoginNote is a caveat about logins, shown by create and doctor, or "".
	LoginNote string
	// LoginEnvs are variables that win over the login saved in an instance:
	// with one of them set, every instance uses the same account.
	LoginEnvs []string
	// CopyItems are copied by create --copy-config / --from and clone.
	// Logins, history, sessions and files meant for secrets are never listed.
	CopyItems []string
	// Badge is true when settings.json takes statusLine and
	// companyAnnouncements, which show the instance's name in the AI.
	Badge bool
	// Share is the instructions file of the original that an instance can
	// load with an import line in its own copy of that file (Claude Code's
	// @path), or "" when the AI cannot import files. With its config variable
	// set, the AI no longer reads the original's file on its own.
	Share string
	// Resume are the arguments that continue a session, with {id} for its id.
	Resume []string
	// Fork are the arguments added to Resume to continue in a new session
	// instead; nil when the AI cannot.
	Fork []string
}

// ResumeArgs are the arguments that continue session id, in a new session
// when fork is set. It is false when the AI cannot fork.
func (t *Tool) ResumeArgs(id string, fork bool) ([]string, bool) {
	if fork && t.Fork == nil {
		return nil, false
	}
	out := make([]string, 0, len(t.Resume)+len(t.Fork))
	for _, a := range t.Resume {
		out = append(out, strings.ReplaceAll(a, "{id}", id))
	}
	if fork {
		out = append(out, t.Fork...)
	}
	return out, true
}

// SharePath is the original's file an instance can share, as ~/<MainDir>/<Share>.
func (t *Tool) SharePath() string { return "~/" + t.MainDir + "/" + t.Share }

// ShareLine is the line that makes an instance load SharePath. The AI
// expands ~ itself, so the line works on every system.
func (t *Tool) ShareLine() string { return "@" + t.SharePath() }

// Tools are the supported AIs, in the order they are listed.
var Tools = []*Tool{
	{
		ID:         "claude",
		Label:      "Claude Code",
		ConfigEnv:  "CLAUDE_CONFIG_DIR",
		MainDir:    ".claude",
		InstallURL: "https://claude.com/claude-code",
		Login:      "/login to log in, /status to see the account",
		LoginEnvs:  []string{"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"},
		CopyItems:  []string{"CLAUDE.md", "settings.json", "keybindings.json", "skills", "agents", "commands"},
		Badge:      true,
		Share:      "CLAUDE.md",
		Resume:     []string{"--resume", "{id}"},
		Fork:       []string{"--fork-session"},
	},
	{
		ID:         "copilot",
		Label:      "GitHub Copilot CLI",
		ConfigEnv:  "COPILOT_HOME",
		MainDir:    ".copilot",
		InstallURL: "https://docs.github.com/copilot/how-tos/copilot-cli",
		Login:      "/login to log in, /user to see the account",
		// Copilot keeps logins in the system keychain, one per GitHub user,
		// and only the name of the active user in the config folder.
		LoginNote: "Until you run /login in it, Copilot may start with a login it finds elsewhere: another instance's, or the GitHub CLI's (gh).",
		LoginEnvs: []string{"COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"},
		// Not mcp-config.json or providers.json: they often hold tokens.
		CopyItems: []string{"copilot-instructions.md", "settings.json", "lsp-config.json", "instructions", "skills", "agents", "hooks"},
		Badge:     true,
		Resume:    []string{"--resume={id}"},
	},
	{
		ID:         "codex",
		Label:      "OpenAI Codex CLI",
		ConfigEnv:  "CODEX_HOME",
		MainDir:    ".codex",
		InstallURL: "https://developers.openai.com/codex/cli",
		Login:      "'codex login' to log in, 'codex login status' to see how",
		LoginEnvs:  []string{"CODEX_ACCESS_TOKEN"},
		CopyItems:  []string{"AGENTS.md", "config.toml", "prompts", "skills", "rules"},
		Resume:     []string{"resume", "{id}"},
	},
}

// ToolByID finds a supported AI by its command, or nil.
func ToolByID(id string) *Tool {
	for _, t := range Tools {
		if t.ID == id {
			return t
		}
	}
	return nil
}

// toolNames joins f of every tool as "a, b or c".
func toolNames(f func(*Tool) string) string {
	parts := make([]string, len(Tools))
	for i, t := range Tools {
		parts[i] = f(t)
	}
	last := len(parts) - 1
	return strings.Join(parts[:last], ", ") + " or " + parts[last]
}
