// Package filesystem implements the use case ports on the local file system:
// launchers, config folders, the name badge and the state files of the AIs.
package filesystem

import (
	"bufio"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
	"github.com/ribeirohugo/ai-instances/core/internal/platform"
)

// Marker is on a line of its own in every launcher ai-instances writes.
const Marker = "ai-instance-managed"

// Launchers writes and finds the launchers, named after their instance
// (claude-work, copilot-work). Windows gets a
// .cmd launcher (PowerShell and cmd) plus an sh one (Git Bash); other
// systems get the sh one only.
type Launchers struct {
	Dirs platform.Paths
}

func (l Launchers) cmdPath(name domain.Name) string {
	return filepath.Join(l.Dirs.BinDir, string(name)+".cmd")
}

func (l Launchers) shPath(name domain.Name) string {
	return filepath.Join(l.Dirs.BinDir, string(name))
}

// Paths returns the launcher files of name on this system.
func (l Launchers) Paths(name domain.Name) []string {
	if l.Dirs.Windows() {
		return []string{l.cmdPath(name), l.shPath(name)}
	}
	return []string{l.shPath(name)}
}

// Existing returns the launcher files of name that exist.
func (l Launchers) Existing(name domain.Name) []string {
	var out []string
	for _, p := range l.Paths(name) {
		if _, err := os.Lstat(p); err == nil {
			out = append(out, p)
		}
	}
	return out
}

// IsManaged reports whether path is a file with the marker on a line of its own.
func (l Launchers) IsManaged(path string) bool {
	f, err := os.Open(path) //nolint:gosec // path is a launcher in the bin folder.
	if err != nil {
		return false
	}
	defer func() { _ = f.Close() }()
	if st, err := f.Stat(); err != nil || !st.Mode().IsRegular() {
		return false
	}
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimRight(sc.Text(), "\r")
		if line == "# "+Marker || line == "rem "+Marker {
			return true
		}
	}
	return false
}

// Write writes the launchers of name. They call the AI by name, resolved
// from PATH at run time, so they keep working when it updates.
func (l Launchers) Write(name domain.Name, configDir string) error {
	if err := os.MkdirAll(l.Dirs.BinDir, 0o755); err != nil { //nolint:gosec // a bin folder on PATH is readable by all, like ~/.local/bin is.
		return err
	}
	if l.Dirs.Windows() {
		if err := writeFile(l.cmdPath(name), CmdLauncher(name, configDir, l.Dirs.Home), 0o644); err != nil {
			return err
		}
		// Git Bash needs forward slashes.
		return writeFile(l.shPath(name), ShLauncher(name, filepath.ToSlash(configDir), ""), 0o755)
	}
	return writeFile(l.shPath(name), ShLauncher(name, configDir, l.Dirs.Home), 0o755)
}

// CmdLauncher is the Windows launcher. Under the profile folder it refers to
// the config folder through %USERPROFILE%.
func CmdLauncher(name domain.Name, configDir, home string) string {
	ref := configDir
	if home != "" && len(configDir) > len(home) && strings.EqualFold(configDir[:len(home)+1], home+`\`) {
		ref = `%USERPROFILE%` + configDir[len(home):]
	}
	lines := []string{
		"@echo off",
		"rem " + Marker,
		fmt.Sprintf("rem %s instance '%s'. Manage with: ai-instances", name.Tool().Label, name),
		fmt.Sprintf(`set "%s=%s"`, name.Tool().ConfigEnv, ref),
		fmt.Sprintf(`set "AI_INSTANCE=%s"`, name),
		name.Tool().ID + " %*",
	}
	return strings.Join(lines, "\r\n") + "\r\n"
}

// ShLauncher is the sh launcher. Under home (when given) it refers to the
// config folder through $HOME.
func ShLauncher(name domain.Name, configDir, home string) string {
	ref := configDir
	if home != "" && strings.HasPrefix(configDir, home+"/") {
		ref = "$HOME/" + strings.TrimPrefix(configDir, home+"/")
	}
	t := name.Tool()
	return fmt.Sprintf("#!/bin/sh\n# %s\n# %s instance '%s'. Manage with: ai-instances\nAI_INSTANCE=%s %s=\"%s\" exec %s \"$@\"\n",
		Marker, t.Label, name, name, t.ConfigEnv, ref, t.ID)
}

var msysDrive = regexp.MustCompile(`^/([a-zA-Z])(/|$)`)

// Misdirected returns the managed launchers of name that point the AI at
// a folder other than configDir, for example after AI_INSTANCES_DIR
// changed. A launcher the folder cannot be read from is not reported.
func (l Launchers) Misdirected(name domain.Name, configDir string) []string {
	want := l.normalize(configDir)
	var out []string
	for _, p := range l.Existing(name) {
		if !l.IsManaged(p) {
			continue
		}
		data, err := os.ReadFile(p) //nolint:gosec // path is a launcher in the bin folder.
		if err != nil {
			continue
		}
		got, ok := l.launcherTarget(name.Tool().ConfigEnv, string(data), strings.HasSuffix(p, ".cmd"))
		if ok && l.normalize(got) != want {
			out = append(out, p)
		}
	}
	return out
}

// launcherTarget reads the config folder a launcher sets in configEnv, with
// $HOME or %USERPROFILE% expanded.
func (l Launchers) launcherTarget(configEnv, text string, cmd bool) (string, bool) {
	if cmd {
		m := regexp.MustCompile(`(?i)set "` + configEnv + `=([^"]*)"`).FindStringSubmatch(text)
		if m == nil {
			return "", false
		}
		const profile = "%USERPROFILE%"
		if len(m[1]) >= len(profile) && strings.EqualFold(m[1][:len(profile)], profile) {
			return l.Dirs.Home + m[1][len(profile):], true
		}
		return m[1], true
	}
	m := regexp.MustCompile(configEnv + `="([^"]*)"`).FindStringSubmatch(text)
	if m == nil {
		return "", false
	}
	dir := m[1]
	for _, v := range []string{"$HOME", "${HOME}"} {
		if rest, ok := strings.CutPrefix(dir, v); ok {
			return l.Dirs.Home + rest, true
		}
	}
	if l.Dirs.Windows() {
		// Git Bash paths such as /c/Users/me.
		dir = msysDrive.ReplaceAllString(dir, "$1:/")
	}
	return dir, true
}

func (l Launchers) normalize(dir string) string {
	dir = filepath.Clean(filepath.FromSlash(dir))
	if l.Dirs.Windows() {
		dir = strings.ToLower(dir)
	}
	return dir
}

// Remove deletes the managed launchers of name.
func (l Launchers) Remove(name domain.Name) error {
	for _, p := range l.Existing(name) {
		if !l.IsManaged(p) {
			continue
		}
		if err := os.Remove(p); err != nil {
			return err
		}
	}
	return nil
}

// List returns the names with a managed launcher in the bin folder, sorted by
// AI and then by name.
func (l Launchers) List() ([]domain.Name, error) {
	entries, err := os.ReadDir(l.Dirs.BinDir)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var names []domain.Name
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		n := e.Name()
		if l.Dirs.Windows() {
			n = strings.TrimSuffix(n, ".cmd")
		}
		name, err := domain.ParseName(n)
		if err != nil || slices.Contains(names, name) {
			continue
		}
		if l.IsManaged(filepath.Join(l.Dirs.BinDir, e.Name())) {
			names = append(names, name)
		}
	}
	domain.SortNames(names)
	return names, nil
}

// writeFile writes through a temporary file, so a launcher is never left half written.
func writeFile(path, text string, perm os.FileMode) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, []byte(text), perm); err != nil {
		return err
	}
	if err := os.Chmod(tmp, perm); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return nil
}
