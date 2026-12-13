// Package selfinstall puts the ai-instances program in the bin folder
// (~/.local/bin), next to the instance launchers, and finds what is there.
package selfinstall

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/ribeirohugo/ai-instances/core/internal/platform"
	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

// Command is the name of the installed command; Alias is for those who forget
// the s.
const (
	Command = "ai-instances"
	Alias   = "ai-instance"
)

// Installer implements usecase.Installer on the local file system.
type Installer struct {
	Dirs platform.Paths
}

var _ usecase.Installer = Installer{}

func (i Installer) exe(name string) string {
	if i.Dirs.Windows() {
		return name + ".exe"
	}
	return name
}

// Target is where the program is installed.
func (i Installer) Target() string { return filepath.Join(i.Dirs.BinDir, i.exe(Command)) }

// Find returns the ai-instances in the bin folder.
func (i Installer) Find() (usecase.Installation, bool) {
	target := i.Target()
	if !isFile(target) {
		return usecase.Installation{}, false
	}
	return usecase.Installation{Path: target, Version: binaryVersion(target)}, true
}

var versionOutput = regexp.MustCompile(`ai-instances\s+(\S+)`)

// binaryVersion asks an installed program for its version.
func binaryVersion(path string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, path, "version").Output()
	if err != nil {
		return ""
	}
	if m := versionOutput.FindSubmatch(out); m != nil {
		return string(m[1])
	}
	return ""
}

// Install copies src into the bin folder. A running program cannot be
// overwritten on Windows, but it can be renamed: the old copy is moved
// aside first and deleted when possible.
func (i Installer) Install(src string) (string, error) {
	if err := os.MkdirAll(i.Dirs.BinDir, 0o755); err != nil { //nolint:gosec // a bin folder on PATH is readable by all, like ~/.local/bin is.
		return "", err
	}
	target := i.Target()
	tmp := target + ".new"
	if err := copyExecutable(src, tmp); err != nil {
		_ = os.Remove(tmp)
		return "", err
	}
	old := target + ".old"
	_ = os.Remove(old)
	if isFile(target) {
		if err := os.Rename(target, old); err != nil {
			_ = os.Remove(tmp)
			return "", fmt.Errorf("could not replace %s: %w", target, err)
		}
	}
	if err := os.Rename(tmp, target); err != nil {
		_ = os.Rename(old, target)
		_ = os.Remove(tmp)
		return "", err
	}
	_ = os.Remove(old) // Fails while the old copy runs; the next install removes it.

	if err := i.writeAliases(); err != nil {
		return target, err
	}
	return target, nil
}

func copyExecutable(src, dst string) error {
	in, err := os.Open(src) //nolint:gosec // the running program.
	if err != nil {
		return err
	}
	defer func() { _ = in.Close() }()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755) //nolint:gosec // an executable must be executable.
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	if err := out.Close(); err != nil {
		return err
	}
	return os.Chmod(dst, 0o755) //nolint:gosec // see above.
}

// writeAliases writes ai-instance, which runs ai-instances.
func (i Installer) writeAliases() error {
	if i.Dirs.Windows() {
		cmd := "@echo off\r\n\"%~dp0" + i.exe(Command) + "\" %*\r\n"
		if err := os.WriteFile(filepath.Join(i.Dirs.BinDir, Alias+".cmd"), []byte(cmd), 0o644); err != nil { //nolint:gosec // a launcher anyone may read.
			return err
		}
		// Git Bash.
		sh := "#!/bin/sh\nexec \"$(dirname \"$0\")/" + i.exe(Command) + "\" \"$@\"\n"
		return os.WriteFile(filepath.Join(i.Dirs.BinDir, Alias), []byte(sh), 0o755) //nolint:gosec // see above.
	}
	sh := "#!/bin/sh\nexec ai-instances \"$@\"\n"
	return os.WriteFile(filepath.Join(i.Dirs.BinDir, Alias), []byte(sh), 0o755) //nolint:gosec // see above.
}

// runsUs reports whether a small wrapper file starts ai-instances.
func runsUs(path string) bool {
	st, err := os.Stat(path)
	if err != nil || !st.Mode().IsRegular() || st.Size() > 4096 {
		return false
	}
	data, err := os.ReadFile(path) //nolint:gosec // a file in the bin folder.
	return err == nil && strings.Contains(string(data), Command)
}

// Uninstall removes the program and its aliases.
func (i Installer) Uninstall() ([]string, error) {
	var removed []string
	var errs []error
	target := i.Target()
	if isFile(target) {
		if err := removeExecutable(target); err != nil {
			errs = append(errs, err)
		} else {
			removed = append(removed, target)
		}
	}
	_ = os.Remove(target + ".old")
	aliases := []string{filepath.Join(i.Dirs.BinDir, Alias)}
	if i.Dirs.Windows() {
		aliases = append(aliases, filepath.Join(i.Dirs.BinDir, Alias+".cmd"))
	}
	for _, p := range aliases {
		if runsUs(p) {
			if err := os.Remove(p); err != nil {
				errs = append(errs, err)
			} else {
				removed = append(removed, p)
			}
		}
	}
	return removed, errors.Join(errs...)
}

// removeExecutable deletes a program that may be running. Windows refuses
// to delete a running program but lets it be moved; it is moved to the temp
// folder, which Windows cleans up.
func removeExecutable(path string) error {
	err := os.Remove(path)
	if err == nil || errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	aside := filepath.Join(os.TempDir(), fmt.Sprintf("%s-%d.old", filepath.Base(path), time.Now().UnixNano()))
	if os.Rename(path, aside) == nil {
		return nil
	}
	if os.Rename(path, path+".old") == nil {
		return nil
	}
	return err
}

// SameFile reports whether a and b are the same file.
func (Installer) SameFile(a, b string) bool {
	sa, errA := os.Stat(a)
	sb, errB := os.Stat(b)
	return errA == nil && errB == nil && os.SameFile(sa, sb)
}

func isFile(p string) bool {
	st, err := os.Stat(p)
	return err == nil && st.Mode().IsRegular()
}
