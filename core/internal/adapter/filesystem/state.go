package filesystem

import (
	"os"
	"path/filepath"
	"regexp"
	"time"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// State reads who is logged in and when an instance was last used, from the
// files each AI keeps in its config folder.
type State struct{}

var (
	claudeEmail = regexp.MustCompile(`"emailAddress"\s*:\s*"([^"]*)"`)
	claudeOrg   = regexp.MustCompile(`"organizationName"\s*:\s*"([^"]*)"`)

	// Copilot records the active user as {"host": "https://github.com",
	// "login": "octocat"}. Older versions wrote the key in snake case.
	copilotUser  = regexp.MustCompile(`"(?:lastLoggedInUser|last_logged_in_user)"\s*:\s*\{([^}]*)\}`)
	copilotLogin = regexp.MustCompile(`"login"\s*:\s*"([^"]*)"`)
	copilotHost  = regexp.MustCompile(`"host"\s*:\s*"(?:https?://)?([^"/]*)/?"`)
)

// Read returns the account of name and when it was last used. Fields are
// found by pattern rather than by decoding the files: they can be large or
// have comments, and only a few values are needed.
func (State) Read(name domain.Name, dir string) (domain.Account, time.Time) {
	switch name.Tool().ID {
	case "claude":
		return readClaude(name, dir)
	case "copilot":
		return readCopilot(dir)
	case "codex":
		return readCodex(dir)
	}
	return domain.Account{}, time.Time{}
}

// readClaude reads Claude Code's state file. The original keeps it next to
// its config folder (~/.claude.json), not in it.
func readClaude(name domain.Name, dir string) (domain.Account, time.Time) {
	path := filepath.Join(dir, ".claude.json")
	if name.IsMain() {
		path = filepath.Join(filepath.Dir(dir), ".claude.json")
	}
	data := readFile(path)
	user := submatch(claudeEmail, data)
	return domain.Account{LoggedIn: user != "", User: user, Org: submatch(claudeOrg, data)}, newest(path)
}

// readCopilot reads the active user from config.json. The token is in the
// system keychain; where there is none, Copilot can keep it in config.json
// too, which is why only the user's object is looked at.
func readCopilot(dir string) (domain.Account, time.Time) {
	used := newest(filepath.Join(dir, "session-store.db"), filepath.Join(dir, "session-state"))
	m := copilotUser.FindSubmatch(readFile(filepath.Join(dir, "config.json")))
	if m == nil {
		return domain.Account{}, used
	}
	acct := domain.Account{User: submatch(copilotLogin, m[1]), Org: submatch(copilotHost, m[1])}
	acct.LoggedIn = acct.User != ""
	if acct.Org == "github.com" {
		acct.Org = ""
	}
	return acct, used
}

// readCodex only checks that the credentials file is there. The email is
// inside it, next to the tokens, so it is not opened.
func readCodex(dir string) (domain.Account, time.Time) {
	st, err := os.Stat(filepath.Join(dir, "auth.json"))
	return domain.Account{LoggedIn: err == nil && st.Mode().IsRegular()},
		newest(filepath.Join(dir, "history.jsonl"), filepath.Join(dir, "sessions"))
}

func submatch(re *regexp.Regexp, data []byte) string {
	if m := re.FindSubmatch(data); m != nil {
		return string(m[1])
	}
	return ""
}

func readFile(path string) []byte {
	data, err := os.ReadFile(path) //nolint:gosec // the AI's own state file.
	if err != nil {
		return nil
	}
	return data
}

// newest is the latest modified time of the paths that exist, or zero.
func newest(paths ...string) time.Time {
	var t time.Time
	for _, p := range paths {
		if st, err := os.Stat(p); err == nil && st.ModTime().After(t) {
			t = st.ModTime()
		}
	}
	return t
}
