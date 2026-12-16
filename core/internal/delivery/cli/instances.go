package cli

import (
	"encoding/json"
	"errors"
	"fmt"

	"github.com/spf13/cobra"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

// ---- create / clone -------------------------------------------------------------

func (a *App) createCmd(s *streams) *cobra.Command {
	var in usecase.CreateInput
	c := &cobra.Command{
		Use:     "create <name>",
		Aliases: []string{"add", "new"},
		Short:   "Create an instance and its command, e.g. claude-work or copilot-work",
		Args:    noExtraArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			in.Name = firstArg(args)
			return a.create(s, in)
		},
	}
	f := c.Flags()
	f.BoolVar(&in.CopyMain, "copy-config", false, "copy instructions, settings, skills and the like from your original of the same AI")
	f.StringVar(&in.CopyFrom, "from", "", "copy the same items from another instance of the same AI instead")
	f.BoolVarP(&in.Force, "force", "f", false, "rewrite the launcher if it already exists")
	f.BoolVar(&in.NoBadge, "no-badge", false, "do not show the instance name inside the AI")
	f.BoolVar(&in.NoShare, "no-share", false, "do not load the instructions of your original (~/.claude/CLAUDE.md)")
	return c
}

func (a *App) cloneCmd(s *streams) *cobra.Command {
	var in usecase.CreateInput
	c := &cobra.Command{
		Use:     "clone <src> <new>",
		Aliases: []string{"cp"},
		Short:   "Create <new> with the config of <src> (no login/history)",
		Args:    exactArgs(2, "clone <src> <new>"),
		RunE: func(_ *cobra.Command, args []string) error {
			in.CopyFrom, in.Name = args[0], args[1]
			return a.create(s, in)
		},
	}
	c.Flags().BoolVarP(&in.Force, "force", "f", false, "rewrite the launcher if it already exists")
	c.Flags().BoolVar(&in.NoBadge, "no-badge", false, "do not show the instance name inside the AI")
	c.Flags().BoolVar(&in.NoShare, "no-share", false, "do not load the instructions of your original (~/.claude/CLAUDE.md)")
	return c
}

func (a *App) create(s *streams, in usecase.CreateInput) error {
	res, err := a.Instances.Create(in)
	if res != nil {
		s.printf("Created instance '%s'\n", res.Name)
		s.printf("  command: %s (%s)\n", res.Name, res.Name.Tool().Label)
		s.printf("  config:  %s\n", res.ConfigDir)
		if res.CopiedFrom != "" {
			s.printf("Copying config from %s\n", res.CopiedFrom)
			for _, item := range res.Copied {
				s.printf("  copied %s\n", item)
			}
		}
		if res.Badge != nil {
			if *res.Badge == usecase.BadgeKept {
				s.printf("  kept status line and announcements already in %s\n", res.SettingsFile)
			} else {
				s.printf("  added name badge to %s\n", res.SettingsFile)
			}
		}
		if res.ShareFile != "" {
			t := res.Name.Tool()
			s.printf("  loads your %s (%s in %s)\n", t.SharePath(), t.ShareLine(), res.ShareFile)
		}
	}
	if err != nil {
		return err
	}
	if !res.BinDirOnPath {
		s.printf("\nWarning: %s is not on your PATH, so '%s' will not be found.\n", res.BinDir, res.Name)
	}
	t := res.Name.Tool()
	s.printf("\nRun '%s' (or: ai-instances run %s) and log in.\n", res.Name, res.Name)
	s.printf("In %s: %s.\n", t.Label, t.Login)
	if t.LoginNote != "" {
		s.printf("Note: %s\n", t.LoginNote)
	}
	return nil
}

// ---- ls / inspect -------------------------------------------------------------------

func (a *App) listCmd(s *streams) *cobra.Command {
	var all, quiet, asJSON, sizes bool
	c := &cobra.Command{
		Use:     "ls",
		Aliases: []string{"list", "ps"},
		Short:   "List instances, and the original of each AI",
		Args:    noExtraArgs(0),
		RunE: func(_ *cobra.Command, _ []string) error {
			if quiet {
				names, err := a.Instances.Names(all)
				for _, n := range names {
					s.printf("%s\n", n)
				}
				return err
			}
			list, err := a.Instances.List(all, sizes)
			if err != nil {
				return err
			}
			if asJSON {
				out := make([]instanceJSON, len(list))
				for i, inst := range list {
					out[i] = toJSON(inst, sizes)
				}
				return writeJSON(s, out)
			}
			printTable(s, list, sizes)
			return nil
		},
	}
	c.Flags().BoolVarP(&all, "all", "a", false, "also show config folders left behind by 'rm'")
	c.Flags().BoolVarP(&quiet, "quiet", "q", false, "print names only (without the originals)")
	c.Flags().BoolVarP(&sizes, "size", "s", false, "also show the size of each config folder")
	c.Flags().BoolVar(&asJSON, "json", false, "print as JSON")
	return c
}

func printTable(s *streams, list []domain.Instance, sizes bool) {
	const row = "%-20s %-19s %-30s %-17s %s\n"
	const sizedRow = "%-20s %-19s %-30s %-17s %-9s %s\n"
	if sizes {
		s.printf(sizedRow, "NAME", "AI", "ACCOUNT", "LAST USED", "SIZE", "CONFIG")
	} else {
		s.printf(row, "NAME", "AI", "ACCOUNT", "LAST USED", "CONFIG")
	}
	instances := 0
	for _, i := range list {
		ai := i.Name.Tool().Label
		if i.Removed {
			ai = "(removed)"
		}
		if !i.Main {
			instances++
		}
		acct := accountText(i.Account, "-")
		if sizes {
			s.printf(sizedRow, i.Name, ai, acct, formatTime(i), formatSize(i.SizeBytes), i.ConfigDir)
		} else {
			s.printf(row, i.Name, ai, acct, formatTime(i), i.ConfigDir)
		}
	}
	if instances == 0 {
		s.printf("\nNo instances yet. Create one with: ai-instances create <name>, e.g. claude-work or copilot-work\n")
	}
}

// accountText is the user of an account, or whether there is a login when
// the user is not known.
func accountText(a domain.Account, none string) string {
	switch {
	case a.User != "":
		return a.User
	case a.LoggedIn:
		return "(logged in)"
	}
	return none
}

func (a *App) inspectCmd(s *streams) *cobra.Command {
	var asJSON bool
	c := &cobra.Command{
		Use:   "inspect <name>",
		Short: "Show details: command, config, account, size, last use",
		Args:  noExtraArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			inst, err := a.Instances.Inspect(firstArg(args))
			if err != nil {
				return err
			}
			if asJSON {
				return writeJSON(s, toJSON(inst, true))
			}
			printDetails(s, inst)
			return nil
		},
	}
	c.Flags().BoolVar(&asJSON, "json", false, "print as JSON")
	return c
}

func printDetails(s *streams, i domain.Instance) {
	acct := accountText(i.Account, "not logged in")
	if i.Account.Org != "" {
		acct += " (" + i.Account.Org + ")"
	}
	cmd := i.Command()
	if cmd == "" {
		cmd = "(removed)"
	}
	s.printf("Name:       %s\n", i.Name)
	s.printf("AI:         %s\n", i.Name.Tool().Label)
	s.printf("Command:    %s\n", cmd)
	if i.Main {
		s.printf("Managed:    no (your original; never changed or removed by ai-instances)\n")
	}
	s.printf("Config:     %s\n", i.ConfigDir)
	for _, l := range i.Launchers {
		s.printf("Launcher:   %s\n", l)
	}
	s.printf("Account:    %s\n", acct)
	s.printf("Last used:  %s\n", formatTime(i))
	s.printf("Size:       %s\n", formatSize(i.SizeBytes))
	if i.CanShare() {
		t := i.Name.Tool()
		if i.Shares {
			s.printf("Shares:     your %s (%s in its %s)\n", t.SharePath(), t.ShareLine(), t.Share)
		} else {
			s.printf("Shares:     no, it does not load your %s (ai-instances share %s)\n", t.SharePath(), i.Name)
		}
	}
}

// ---- run ------------------------------------------------------------------------

func (a *App) runCmd() *cobra.Command {
	return &cobra.Command{
		Use:     "run <name> [args...]",
		Aliases: []string{"start"},
		Short:   "Start an instance; extra args go to the AI",
		// Everything after the name belongs to the AI, flags included.
		DisableFlagParsing: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			if len(args) > 0 && (args[0] == "-h" || args[0] == "--help") {
				return cmd.Help()
			}
			rest := []string{}
			if len(args) > 1 {
				rest = args[1:]
			}
			if len(rest) > 0 && rest[0] == "--" {
				rest = rest[1:]
			}
			code, err := a.Instances.Run(cmd.Context(), firstArg(args), rest)
			if err != nil {
				return err
			}
			if code != 0 {
				return exitError{code}
			}
			return nil
		},
	}
}

// ---- rename -----------------------------------------------------------------------

func (a *App) renameCmd(s *streams) *cobra.Command {
	return &cobra.Command{
		Use:     "rename <old> <new>",
		Aliases: []string{"mv"},
		Short:   "Rename an instance (moves its config folder)",
		Args:    exactArgs(2, "rename <old> <new>"),
		RunE: func(_ *cobra.Command, args []string) error {
			name, dir, err := a.Instances.Rename(args[0], args[1])
			if err != nil {
				return err
			}
			s.printf("Renamed '%s' to '%s'\n", args[0], name)
			s.printf("  command: %s\n", name)
			s.printf("  config:  %s\n", dir)
			return nil
		},
	}
}

// ---- share / unshare ------------------------------------------------------------

const shareHelp = `With CLAUDE_CONFIG_DIR set, Claude Code no longer reads your ~/.claude/CLAUDE.md,
so an instance does not get the instructions you gave your original. 'share'
puts the line @~/.claude/CLAUDE.md at the top of the instance's own CLAUDE.md,
which makes Claude Code load your original's file as well: edit it in one place
and every instance that shares it follows. 'unshare' takes the line out again.
The rest of the instance's CLAUDE.md is never changed.

New Claude Code instances share by default (create --no-share to opt out).
Copilot and Codex cannot load another file from theirs.`

func (a *App) shareCmd(s *streams) *cobra.Command {
	return a.shareCommand(s, true, "share <name>... | --all", "Load your original's instructions (~/.claude/CLAUDE.md) in instances")
}

func (a *App) unshareCmd(s *streams) *cobra.Command {
	return a.shareCommand(s, false, "unshare <name>... | --all", "Stop loading your original's instructions in instances")
}

func (a *App) shareCommand(s *streams, on bool, use, short string) *cobra.Command {
	var all bool
	c := &cobra.Command{
		Use:   use,
		Short: short,
		Long:  short + ".\n\n" + shareHelp,
		RunE: func(_ *cobra.Command, args []string) error {
			outcomes, err := a.Instances.Share(args, all, on)
			for _, o := range outcomes {
				t := o.Name.Tool()
				switch {
				case on && o.Changed:
					s.printf("'%s' now loads your %s (added %s to %s)\n", o.Name, t.SharePath(), t.ShareLine(), o.File)
				case on:
					s.printf("'%s' already loads your %s\n", o.Name, t.SharePath())
				case o.Changed:
					s.printf("'%s' no longer loads your %s (took %s out of %s)\n", o.Name, t.SharePath(), t.ShareLine(), o.File)
				default:
					s.printf("'%s' does not load your %s\n", o.Name, t.SharePath())
				}
			}
			if err == nil && all && len(outcomes) == 0 {
				s.printf("No instances that can share their original's instructions.\n")
			}
			if err == nil && on && len(outcomes) > 0 {
				s.printf("Running sessions see the change when they start again.\n")
			}
			return err
		},
	}
	c.Flags().BoolVarP(&all, "all", "a", false, "every instance of an AI that can (Claude Code)")
	return c
}

// ---- rm / prune -------------------------------------------------------------------

func (a *App) removeCmd(s *streams) *cobra.Command {
	var all, purge, yes bool
	c := &cobra.Command{
		Use:     "rm <name>... | --all",
		Aliases: []string{"remove"},
		Short:   "Remove instance commands; config folders are kept unless --purge",
		RunE: func(_ *cobra.Command, args []string) error {
			var confirm usecase.Confirm
			if !yes {
				confirm = s.confirm
			}
			var outcomes []usecase.RemoveOutcome
			var err error
			if all {
				if len(args) > 0 {
					return errors.New("give instance names or --all, not both")
				}
				shown := false
				outcomes, err = a.Instances.RemoveAll(purge, func(names []domain.Name) {
					shown = true
					if purge && !yes {
						s.printf("Instances:\n")
						for _, n := range names {
							s.printf("  %s\n", n)
						}
					}
				}, confirm)
				if err == nil && !shown {
					s.printf("No instances to remove.\n")
				}
			} else {
				outcomes, err = a.Instances.Remove(args, purge, confirm)
			}
			for _, o := range outcomes {
				if o.HadCommand {
					s.printf("Removed command '%s'\n", o.Name)
				}
				switch {
				case !o.ConfigFound:
				case o.Deleted:
					s.printf("Deleted %s\n", o.ConfigDir)
				case o.Declined:
					s.printf("Kept config folder %s\n", o.ConfigDir)
				default:
					s.printf("Kept config folder %s (delete later with: ai-instances prune)\n", o.ConfigDir)
				}
			}
			return err
		},
	}
	c.Flags().BoolVarP(&all, "all", "a", false, "remove every instance (never the originals); with --purge, removed ones too")
	c.Flags().BoolVar(&purge, "purge", false, "also delete the config folder (login, history, settings)")
	c.Flags().BoolVarP(&yes, "yes", "y", false, "do not ask for confirmation")
	return c
}

func (a *App) pruneCmd(s *streams) *cobra.Command {
	var yes bool
	c := &cobra.Command{
		Use:   "prune",
		Short: "Delete config folders of removed instances",
		Args:  noExtraArgs(0),
		RunE: func(_ *cobra.Command, _ []string) error {
			var confirm usecase.Confirm
			if !yes {
				confirm = s.confirm
			}
			shown := false
			deleted, err := a.Instances.Prune(func(dirs []string) {
				shown = true
				s.printf("Config folders of removed instances:\n")
				for _, d := range dirs {
					s.printf("  %s\n", d)
				}
			}, confirm)
			for _, d := range deleted {
				s.printf("Deleted %s\n", d)
			}
			if err == nil && !shown {
				s.printf("Nothing to prune.\n")
			}
			return err
		},
	}
	c.Flags().BoolVarP(&yes, "yes", "y", false, "do not ask for confirmation")
	return c
}

// ---- env --------------------------------------------------------------------------

func (a *App) envCmd(s *streams) *cobra.Command {
	var unset bool
	var shell string
	c := &cobra.Command{
		Use:   "env <name>",
		Short: "Print the line that points the plain command in this shell at an instance",
		Long: `Print the line that makes the plain command of an AI (claude, copilot or codex)
use an instance, in this shell only. 'env claude' undoes it for Claude Code,
'env copilot' for Copilot, and so on; 'env --unset' undoes it for all.

  sh, bash, zsh:   eval "$(ai-instances env copilot-work)"
  PowerShell:      ai-instances env copilot-work | Invoke-Expression`,
		Args: noExtraArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			if shell == "" {
				shell = a.defaultShell()
			}
			sh, err := parseShell(shell)
			if err != nil {
				return err
			}
			t, err := a.Instances.Env(firstArg(args), unset)
			if err != nil {
				return err
			}
			s.printf("%s", envLines(sh, t))
			return nil
		},
	}
	c.Flags().BoolVarP(&unset, "unset", "u", false, "print the line that undoes it")
	c.Flags().StringVar(&shell, "shell", "", "sh (bash, zsh), powershell (pwsh) or cmd; default: this system's shell")
	return c
}

// defaultShell is sh, except in a Windows console outside Git Bash.
func (a *App) defaultShell() string {
	if v := a.Getenv("AI_INSTANCES_SHELL"); v != "" {
		return v
	}
	if a.Paths.Windows() && a.Getenv("MSYSTEM") == "" {
		return "powershell"
	}
	return "sh"
}

// ---- shared ---------------------------------------------------------------------

// instanceJSON is the output of inspect --json and ls --json, which the
// desktop app reads. Keys and types must stay compatible.
type instanceJSON struct {
	Name      string   `json:"name"`
	Tool      string   `json:"tool"`
	Command   *string  `json:"command"`
	Main      bool     `json:"main"`
	Config    string   `json:"config"`
	Launchers []string `json:"launchers"`
	LoggedIn  bool     `json:"loggedIn"`
	Account   *string  `json:"account"`
	Org       *string  `json:"org"`
	LastUsed  *string  `json:"lastUsed"`
	SizeBytes *int64   `json:"sizeBytes,omitempty"`
	// Shares is whether it loads the original's instructions; left out for
	// originals and AIs that cannot.
	Shares *bool `json:"shares,omitempty"`
}

func toJSON(i domain.Instance, withSize bool) instanceJSON {
	out := instanceJSON{
		Name:      string(i.Name),
		Tool:      i.Name.Tool().ID,
		Command:   optional(i.Command()),
		Main:      i.Main,
		Config:    i.ConfigDir,
		Launchers: i.Launchers,
		LoggedIn:  i.Account.LoggedIn,
		Account:   optional(i.Account.User),
		Org:       optional(i.Account.Org),
	}
	if out.Launchers == nil {
		out.Launchers = []string{}
	}
	if !i.LastUsed.IsZero() {
		t := i.LastUsed.Format("2006-01-02T15:04:05.000Z07:00")
		out.LastUsed = &t
	}
	if withSize {
		out.SizeBytes = &i.SizeBytes
	}
	if i.CanShare() {
		out.Shares = &i.Shares
	}
	return out
}

func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func writeJSON(s *streams, v any) error {
	enc := json.NewEncoder(s.out)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	return enc.Encode(v)
}

func formatTime(i domain.Instance) string {
	if i.LastUsed.IsZero() {
		return "never"
	}
	return i.LastUsed.Format("2006-01-02 15:04")
}

func formatSize(b int64) string {
	const k = 1024
	switch {
	case b >= k*k*k:
		return fmt.Sprintf("%.1f GB", float64(b)/(k*k*k))
	case b >= k*k:
		return fmt.Sprintf("%.1f MB", float64(b)/(k*k))
	case b >= k:
		return fmt.Sprintf("%.1f KB", float64(b)/k)
	}
	return fmt.Sprintf("%d B", b)
}
