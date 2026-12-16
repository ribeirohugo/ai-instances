package filesystem

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
	"github.com/ribeirohugo/ai-instances/core/internal/platform"
	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

func TestCmdLauncher(t *testing.T) {
	got := CmdLauncher("claude-work", `C:\Users\me\.ai-instances\claude-work`, `C:\Users\me`)
	want := "@echo off\r\nrem ai-instance-managed\r\nrem Claude Code instance 'claude-work'. Manage with: ai-instances\r\n" +
		"set \"CLAUDE_CONFIG_DIR=%USERPROFILE%\\.ai-instances\\claude-work\"\r\nset \"AI_INSTANCE=claude-work\"\r\nclaude %*\r\n"
	if got != want {
		t.Fatalf("got:\n%q\nwant:\n%q", got, want)
	}
	// Outside the profile folder the path is written as it is.
	if got := CmdLauncher("claude-work", `D:\cfg\claude-work`, `C:\Users\me`); !strings.Contains(got, `set "CLAUDE_CONFIG_DIR=D:\cfg\claude-work"`) {
		t.Fatal(got)
	}
}

func TestShLauncher(t *testing.T) {
	got := ShLauncher("claude-work", "/home/me/.ai-instances/claude-work", "/home/me")
	want := "#!/bin/sh\n# ai-instance-managed\n# Claude Code instance 'claude-work'. Manage with: ai-instances\n" +
		"AI_INSTANCE=claude-work CLAUDE_CONFIG_DIR=\"$HOME/.ai-instances/claude-work\" exec claude \"$@\"\n"
	if got != want {
		t.Fatalf("got:\n%q\nwant:\n%q", got, want)
	}
	if got := ShLauncher("claude-work", "/srv/cfg/claude-work", "/home/me"); !strings.Contains(got, `CLAUDE_CONFIG_DIR="/srv/cfg/claude-work"`) {
		t.Fatal(got)
	}
}

func TestLaunchersPerOS(t *testing.T) {
	for _, goos := range []string{"linux", "darwin", "windows"} {
		home := t.TempDir()
		l := Launchers{Dirs: platform.New(goos, home, func(string) string { return "" })}
		if err := l.Write("claude-work", filepath.Join(home, ".ai-instances", "claude-work")); err != nil {
			t.Fatal(err)
		}
		want := 1
		if goos == "windows" {
			want = 2
		}
		if got := l.Existing("claude-work"); len(got) != want {
			t.Fatalf("%s: launchers %v, want %d", goos, got, want)
		}
		names, err := l.List()
		if err != nil || len(names) != 1 || names[0] != "claude-work" {
			t.Fatalf("%s: List() = %v, %v", goos, names, err)
		}
		if err := l.Remove("claude-work"); err != nil || len(l.Existing("claude-work")) != 0 {
			t.Fatalf("%s: Remove left %v (%v)", goos, l.Existing("claude-work"), err)
		}
	}
}

func configsIn(t *testing.T) Configs {
	t.Helper()
	return Configs{Dirs: platform.New("linux", t.TempDir(), func(string) string { return "" })}
}

func TestAddBadgeKeepsCRLF(t *testing.T) {
	c := configsIn(t)
	f := filepath.Join(c.Dir("claude-work"), "settings.json")
	if err := os.MkdirAll(filepath.Dir(f), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(f, []byte("{\r\n  \"model\": \"opus\"\r\n}\r\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	_, res, err := c.AddBadge("claude-work")
	if err != nil || res != usecase.BadgeAdded {
		t.Fatalf("AddBadge = %v, %v", res, err)
	}
	data, _ := os.ReadFile(f)
	if strings.Contains(strings.ReplaceAll(string(data), "\r\n", ""), "\n") {
		t.Fatalf("mixed line endings: %q", data)
	}
	// A second time there is nothing left to add.
	if _, res, _ := c.AddBadge("claude-work"); res != usecase.BadgeKept {
		t.Fatalf("second AddBadge = %v", res)
	}
}

func TestShareRoundTrip(t *testing.T) {
	c := configsIn(t)
	f := filepath.Join(c.Dir("claude-work"), "CLAUDE.md")
	if err := os.MkdirAll(filepath.Dir(f), 0o700); err != nil {
		t.Fatal(err)
	}
	mine := "# Mine\r\nBe brief.\r\n"
	if err := os.WriteFile(f, []byte(mine), 0o600); err != nil {
		t.Fatal(err)
	}
	if c.Shares("claude-work") {
		t.Fatal("shares before AddShare")
	}
	if _, added, err := c.AddShare("claude-work"); err != nil || !added {
		t.Fatalf("AddShare = %v, %v", added, err)
	}
	data, _ := os.ReadFile(f)
	if want := "@~/.claude/CLAUDE.md\r\n\r\n" + mine; string(data) != want {
		t.Fatalf("got %q, want %q", data, want)
	}
	if _, added, _ := c.AddShare("claude-work"); added || !c.Shares("claude-work") {
		t.Fatal("second AddShare added the line again")
	}
	if _, removed, err := c.RemoveShare("claude-work"); err != nil || !removed {
		t.Fatalf("RemoveShare = %v, %v", removed, err)
	}
	if data, _ := os.ReadFile(f); string(data) != mine {
		t.Fatalf("got %q, want %q", data, mine)
	}
	if _, removed, _ := c.RemoveShare("claude-work"); removed {
		t.Fatal("second RemoveShare removed something")
	}
}

func TestShareMakesAndDeletesItsOwnFile(t *testing.T) {
	c := configsIn(t)
	f, _, err := c.AddShare("claude-work")
	if err != nil {
		t.Fatal(err)
	}
	if data, _ := os.ReadFile(f); string(data) != "@~/.claude/CLAUDE.md\n" {
		t.Fatalf("got %q", data)
	}
	if _, _, err := c.RemoveShare("claude-work"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(f); !os.IsNotExist(err) {
		t.Fatal("empty CLAUDE.md was kept")
	}
	if c.Shares("codex-work") {
		t.Fatal("Codex cannot share")
	}
}

func TestMoveBadge(t *testing.T) {
	c := configsIn(t)
	if _, _, err := c.AddBadge("claude-new"); err != nil {
		t.Fatal(err)
	}
	f := filepath.Join(c.Dir("claude-new"), "settings.json")
	data, _ := os.ReadFile(f)
	// Pretend it was written for "claude-old".
	_ = os.WriteFile(f, []byte(strings.ReplaceAll(string(data), "claude-new", "claude-old")), 0o600)
	if err := c.MoveBadge("claude-old", "claude-new"); err != nil {
		t.Fatal(err)
	}
	data, _ = os.ReadFile(f)
	if strings.Contains(string(data), "old") {
		t.Fatalf("badge not moved: %s", data)
	}
}

func TestTaggedSkipsForeignFolders(t *testing.T) {
	c := configsIn(t)
	if err := c.Tag("claude-work"); err != nil {
		t.Fatal(err)
	}
	for _, d := range []string{"not-ours", ".hidden", "Upper"} {
		_ = os.MkdirAll(filepath.Join(c.Dirs.InstancesDir, d), 0o700)
	}
	_ = os.WriteFile(filepath.Join(c.Dirs.InstancesDir, "Upper", TagFile), []byte("x"), 0o600)
	got, err := c.Tagged()
	if err != nil || len(got) != 1 || got[0] != domain.Name("claude-work") {
		t.Fatalf("Tagged() = %v, %v", got, err)
	}
}

func TestStateRead(t *testing.T) {
	home := t.TempDir()
	if acct, used := (State{}).Read("claude", filepath.Join(home, ".claude")); acct.User != "" || acct.LoggedIn || !used.IsZero() {
		t.Fatal("missing files should give nothing")
	}
	// The original keeps its state next to ~/.claude, an instance in its folder.
	text := []byte(`{"oauthAccount": {"emailAddress" : "a@b.c", "organizationName":"Org"}}`)
	_ = os.WriteFile(filepath.Join(home, ".claude.json"), text, 0o600)
	acct, used := (State{}).Read("claude", filepath.Join(home, ".claude"))
	if acct != (domain.Account{LoggedIn: true, User: "a@b.c", Org: "Org"}) || time.Since(used) > time.Minute {
		t.Fatalf("Read(claude) = %+v, %v", acct, used)
	}
	if acct, _ := (State{}).Read("claude-work", home); acct.User != "a@b.c" {
		t.Fatalf("Read(claude-work) = %+v", acct)
	}
}

func TestStateReadCopilotOldFormat(t *testing.T) {
	dir := t.TempDir()
	_ = os.WriteFile(filepath.Join(dir, "config.json"), []byte(`{"last_logged_in_user": {"host": "https://github.com", "login": "octocat"}}`), 0o600)
	acct, used := (State{}).Read("copilot-work", dir)
	if acct != (domain.Account{LoggedIn: true, User: "octocat"}) || !used.IsZero() {
		t.Fatalf("Read = %+v, %v", acct, used)
	}
}

func TestMisdirected(t *testing.T) {
	home := t.TempDir()
	l := Launchers{Dirs: platform.New(runtime.GOOS, home, func(string) string { return "" })}
	dir := filepath.Join(home, ".ai-instances", "claude-work")
	if err := l.Write("claude-work", dir); err != nil {
		t.Fatal(err)
	}
	if got := l.Misdirected("claude-work", dir); len(got) != 0 {
		t.Fatalf("fresh launchers reported as misdirected: %v", got)
	}
	if got := l.Misdirected("claude-work", filepath.Join(home, "elsewhere", "claude-work")); len(got) != len(l.Existing("claude-work")) {
		t.Fatalf("Misdirected = %v, want every launcher", got)
	}
	// A launcher without the folder in it (an older format) is not reported.
	for _, p := range l.Existing("claude-work") {
		if err := os.WriteFile(p, []byte("#!/bin/sh\n# ai-instance-managed\nexec claude \"$@\"\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if got := l.Misdirected("claude-work", filepath.Join(home, "elsewhere", "claude-work")); len(got) != 0 {
		t.Fatalf("old-format launchers reported: %v", got)
	}
}

func TestLauncherTargetGitBashPath(t *testing.T) {
	l := Launchers{Dirs: platform.New("windows", `C:\Users\me`, func(string) string { return "" })}
	got, ok := l.launcherTarget("CLAUDE_CONFIG_DIR", `CLAUDE_CONFIG_DIR="/c/Users/me/.ai-instances/claude-work" exec claude`, false)
	if !ok || got != "c:/Users/me/.ai-instances/claude-work" {
		t.Fatalf("launcherTarget = %q, %v", got, ok)
	}
}
