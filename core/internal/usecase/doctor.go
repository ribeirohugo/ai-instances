package usecase

import (
	"fmt"
	"path/filepath"
	"slices"
	"strings"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// CheckStatus is the outcome of one doctor check.
type CheckStatus string

// Outcomes of a doctor check. Only CheckFail makes doctor fail.
const (
	CheckOK   CheckStatus = "ok"
	CheckInfo CheckStatus = "info"
	CheckWarn CheckStatus = "warn"
	CheckFail CheckStatus = "fail"
)

// Check is one finding of doctor.
type Check struct {
	Status CheckStatus
	// ID names the kind of check, for programs: it never changes, while
	// the texts may.
	ID string
	// Title is one line; Detail and Fix are optional.
	Title  string
	Detail string
	Fix    string
	// FixArgs, when set, are the arguments of the ai-instances command that
	// fixes it. It asks nothing, but 'run' starts the AI, which needs a
	// terminal.
	FixArgs []string
}

// IDs of the checks.
const (
	CheckTool          = "tool"
	CheckToolShim      = "tool-shim"
	CheckToolMissing   = "tool-missing"
	CheckToolAbsent    = "tool-not-installed"
	CheckNoAI          = "no-ai"
	CheckPath          = "path"
	CheckList          = "list"
	CheckLauncher      = "launcher"
	CheckConfigMissing = "config-missing"
	CheckInstancesOK   = "instances"
	CheckSameAccount   = "same-account"
	CheckNoLogin       = "no-login"
	CheckShare         = "share"
	CheckLoginEnv      = "login-env"
	CheckShell         = "shell"
	CheckRemoved       = "removed"
)

// DoctorInput is what doctor needs from the current shell.
type DoctorInput struct {
	// Getenv reads this shell's variables.
	Getenv func(string) string
}

// Doctor checks the setup and returns what it found, problems first in
// the order they are worth fixing. It reads, and never changes, anything.
func (s *Instances) Doctor(in DoctorInput) []Check {
	names, err := s.Launchers.List()

	out := s.checkTools(names)
	if s.BinDirOnPath == nil || s.BinDirOnPath() {
		out = append(out, Check{Status: CheckOK, ID: CheckPath, Title: s.BinDir + " is on PATH"})
	} else {
		out = append(out, Check{
			Status: CheckWarn,
			ID:     CheckPath,
			Title:  s.BinDir + " is not on PATH",
			Detail: "Terminals will not find the commands of your instances.",
			Fix:    "Add it to PATH and open a new terminal. Until then: ai-instances run <name>",
		})
	}
	if err != nil {
		return append(out, Check{Status: CheckFail, ID: CheckList, Title: "Could not list instances", Detail: err.Error()})
	}

	out = append(out, s.checkInstances(names)...)
	out = append(out, s.checkAccounts(names)...)
	out = append(out, s.checkShares(names)...)
	out = append(out, checkLoginEnvs(names, in.Getenv)...)
	for _, t := range s.toolsInUse(names) {
		out = append(out, checkShell(t, in.Getenv))
	}

	if orphans, err := s.Orphans(); err == nil && len(orphans) > 0 {
		out = append(out, Check{
			Status:  CheckInfo,
			ID:      CheckRemoved,
			Title:   fmt.Sprintf("%d config folder(s) kept by 'rm': %s", len(orphans), joinNames(orphans, ", ")),
			Detail:  "Restore one with 'ai-instances create <name>'.",
			Fix:     "To delete them: ai-instances prune",
			FixArgs: []string{"prune", "--yes"},
		})
	}
	return out
}

func joinNames(names []domain.Name, sep string) string {
	return strings.Join(nameStrings(names), sep)
}

func nameStrings(names []domain.Name) []string {
	list := make([]string, len(names))
	for i, n := range names {
		list[i] = string(n)
	}
	return list
}

// checkTools reports which AIs are installed. A missing one is a problem only
// when it has instances, or when there is no AI at all.
func (s *Instances) checkTools(names []domain.Name) []Check {
	var out, missing []Check
	for _, t := range domain.Tools {
		path, ok := s.Runner.Find(t)
		hasInstances := slices.ContainsFunc(names, func(n domain.Name) bool { return n.Tool() == t })
		switch {
		case ok && strings.Contains(path, "copilot-shim"):
			// VS Code puts a 'copilot' on PATH that starts the real one and
			// offers to install it when there is none.
			out = append(out, Check{
				Status: CheckInfo,
				ID:     CheckToolShim,
				Title:  fmt.Sprintf("'%s' on PATH is VS Code's helper, not %s itself", t.ID, t.Label),
				Detail: "It starts the real one, and offers to install it when it is missing.",
				Fix:    fmt.Sprintf("Run '%s' once, or install it: %s", t.ID, t.InstallURL),
			})
		case ok:
			out = append(out, Check{Status: CheckOK, ID: CheckTool, Title: fmt.Sprintf("%s ('%s') is on PATH", t.Label, t.ID)})
		case hasInstances:
			out = append(out, Check{
				Status: CheckFail,
				ID:     CheckToolMissing,
				Title:  fmt.Sprintf("%s ('%s') is not on PATH", t.Label, t.ID),
				Detail: fmt.Sprintf("Its instances run the '%s' command, so none of them can start.", t.ID),
				Fix:    fmt.Sprintf("Install %s (%s), then open a new terminal.", t.Label, t.InstallURL),
			})
		default:
			missing = append(missing, Check{
				Status: CheckInfo,
				ID:     CheckToolAbsent,
				Title:  fmt.Sprintf("%s ('%s') is not installed", t.Label, t.ID),
				Detail: "Only needed if you want instances of it.",
				Fix:    t.InstallURL,
			})
		}
	}
	if len(out) == 0 {
		out = append(out, Check{
			Status: CheckFail,
			ID:     CheckNoAI,
			Title:  "No supported AI is on PATH",
			Detail: "Instances run an AI you have installed, and none was found.",
			Fix:    "Install one of these, then open a new terminal.",
		})
	}
	return append(out, missing...)
}

// checkInstances reports launchers that point at the wrong folder and
// instances whose config folder is gone.
func (s *Instances) checkInstances(names []domain.Name) []Check {
	var out []Check
	for _, n := range names {
		dir := s.Configs.Dir(n)
		for _, p := range s.Launchers.Misdirected(n, dir) {
			out = append(out, Check{
				Status:  CheckWarn,
				ID:      CheckLauncher,
				Title:   fmt.Sprintf("%s does not use the config folder %s", p, dir),
				Detail:  "It was probably written before AI_INSTANCES_DIR changed, so it starts another folder.",
				Fix:     fmt.Sprintf("Rewrite it: ai-instances create %s --force", n),
				FixArgs: []string{"create", string(n), "--force"},
			})
		}
		if !s.Configs.DirExists(dir) {
			out = append(out, Check{
				Status:  CheckWarn,
				ID:      CheckConfigMissing,
				Title:   fmt.Sprintf("The config folder of '%s' is missing: %s", n, dir),
				Detail:  "Its login and settings are gone. It starts from nothing, or not at all (Codex wants the folder to exist).",
				Fix:     fmt.Sprintf("Recreate it: ai-instances create %s --force", n),
				FixArgs: []string{"create", string(n), "--force"},
			})
		}
	}
	if len(out) == 0 {
		title := "No instances yet (create one with: ai-instances create <name>)"
		if len(names) > 0 {
			title = fmt.Sprintf("%d instance(s), each launcher uses its own config folder", len(names))
		}
		out = append(out, Check{Status: CheckOK, ID: CheckInstancesOK, Title: title})
	}
	return out
}

// checkAccounts reports instances of one AI logged in to the same account,
// which is usually a mistake: the reason to have two instances is two
// accounts. It also reports instances that may borrow a login.
func (s *Instances) checkAccounts(names []domain.Name) []Check {
	var out []Check
	for _, t := range domain.Tools {
		byUser := map[string][]domain.Name{}
		var users []string
		var borrowing []domain.Name
		for _, n := range append([]domain.Name{t.MainName()}, names...) {
			if n.Tool() != t {
				continue
			}
			acct, _ := s.State.Read(n, s.configDir(n))
			if !acct.LoggedIn && !n.IsMain() {
				borrowing = append(borrowing, n)
			}
			if acct.User == "" {
				continue
			}
			key := strings.ToLower(acct.User)
			if acct.Org != "" && t.ID == "copilot" {
				key += " on " + strings.ToLower(acct.Org) // The same name on another GitHub is another user.
			}
			if _, seen := byUser[key]; !seen {
				users = append(users, key)
			}
			byUser[key] = append(byUser[key], n)
		}
		slices.Sort(users)
		for _, u := range users {
			if who := byUser[u]; len(who) > 1 {
				out = append(out, Check{
					Status:  CheckWarn,
					ID:      CheckSameAccount,
					Title:   fmt.Sprintf("%s are logged in to the same account (%s)", joinNames(who, " and "), u),
					Detail:  "Fine if that's on purpose. Otherwise, start one of them and log in with the other account.",
					Fix:     fmt.Sprintf("ai-instances run %s (%s)", who[len(who)-1], t.Login),
					FixArgs: []string{"run", string(who[len(who)-1])},
				})
			}
		}
		if t.LoginNote != "" && len(borrowing) > 0 {
			out = append(out, Check{
				Status:  CheckInfo,
				ID:      CheckNoLogin,
				Title:   fmt.Sprintf("No login of its own yet: %s", joinNames(borrowing, ", ")),
				Detail:  t.LoginNote,
				Fix:     fmt.Sprintf("ai-instances run %s (%s)", borrowing[0], t.Login),
				FixArgs: []string{"run", string(borrowing[0])},
			})
		}
	}
	return out
}

// checkShares reports instances that do not load the instructions of their
// original, when the original has some. That can be on purpose, so it is
// only information.
func (s *Instances) checkShares(names []domain.Name) []Check {
	var out []Check
	for _, t := range domain.Tools {
		if t.Share == "" {
			continue
		}
		var without []domain.Name
		for _, n := range names {
			if n.Tool() == t && !s.Configs.Shares(n) {
				without = append(without, n)
			}
		}
		if len(without) == 0 || !s.Configs.FileExists(filepath.Join(s.configDir(t.MainName()), t.Share)) {
			continue
		}
		out = append(out, Check{
			Status:  CheckInfo,
			ID:      CheckShare,
			Title:   fmt.Sprintf("Not loading your %s: %s", t.SharePath(), joinNames(without, ", ")),
			Detail:  fmt.Sprintf("%s reads it only in the original. An instance loads it through the line %s in its own %s.", t.Label, t.ShareLine(), t.Share),
			Fix:     fmt.Sprintf("ai-instances share %s", joinNames(without, " ")),
			FixArgs: append([]string{"share"}, nameStrings(without)...),
		})
	}
	return out
}

// checkLoginEnvs reports variables that make every instance of an AI use one
// account. Their values are never shown.
func checkLoginEnvs(names []domain.Name, getenv func(string) string) []Check {
	var out []Check
	for _, t := range domain.Tools {
		if !slices.ContainsFunc(names, func(n domain.Name) bool { return n.Tool() == t }) {
			continue
		}
		for _, env := range t.LoginEnvs {
			if getenv(env) != "" {
				out = append(out, Check{
					Status: CheckWarn,
					ID:     CheckLoginEnv,
					Title:  fmt.Sprintf("%s is set in this shell", env),
					Detail: fmt.Sprintf("%s uses it instead of the login of each instance, so they can all end up on one account.", t.Label),
					Fix:    "Unset it, here or in your shell profile, if you want each instance to use its own login.",
				})
			}
		}
	}
	return out
}

// checkShell says whether this shell points the plain command of an AI at an
// instance.
func checkShell(t *domain.Tool, getenv func(string) string) Check {
	dir := getenv(t.ConfigEnv)
	if dir == "" {
		return Check{Status: CheckOK, ID: CheckShell, Title: fmt.Sprintf("Plain '%s' in this shell uses your original ~/%s", t.ID, t.MainDir)}
	}
	target := dir
	if n := domain.Name(getenv("AI_INSTANCE")); n.Tool() == t {
		target = fmt.Sprintf("instance '%s' (%s)", n, dir)
	}
	return Check{
		Status: CheckInfo,
		ID:     CheckShell,
		Title:  fmt.Sprintf("%s is set in this shell, so plain '%s' uses %s", t.ConfigEnv, t.ID, target),
		Detail: "The commands of your instances are not affected: each sets its own folder.",
		Fix:    fmt.Sprintf("To switch plain '%s' back to ~/%s: ai-instances env %s", t.ID, t.MainDir, t.ID),
	}
}
