package main

// End-to-end tests: every test runs the real program in a throwaway home
// folder, with fake 'claude', 'copilot' and 'codex' commands first on PATH
// that print the environment they were started with. Nothing outside the
// temporary folder is read or written.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

var (
	cliBin    string // the built ai-instances
	fakeBin   string // folder with the fake AIs
	isWindows = runtime.GOOS == "windows"
)

func exe(name string) string {
	if isWindows {
		return name + ".exe"
	}
	return name
}

func TestMain(m *testing.M) {
	os.Exit(func() int {
		dir, err := os.MkdirTemp("", "ai-instances-e2e-")
		if err != nil {
			panic(err)
		}
		defer func() { _ = os.RemoveAll(dir) }()
		cliBin = filepath.Join(dir, "cli", exe("ai-instances"))
		fakeBin = filepath.Join(dir, "fakebin")
		build := func(out, pkg string) {
			cmd := exec.Command("go", "build", "-o", out, pkg)
			cmd.Stderr = os.Stderr
			if err := cmd.Run(); err != nil {
				panic(fmt.Sprintf("go build %s: %v", pkg, err))
			}
		}
		build(cliBin, ".")
		for _, ai := range []string{"claude", "copilot", "codex"} {
			build(filepath.Join(fakeBin, exe(ai)), "../../test/fakeai")
		}
		return m.Run()
	}())
}

// ---- harness --------------------------------------------------------------------

type sandbox struct {
	t    *testing.T
	home string
	bin  string // ~/.local/bin
	idir string // ~/.ai-instances
	env  map[string]string
	path []string
}

type result struct {
	out, err string
	code     int
}

func newSandbox(t *testing.T) *sandbox {
	t.Helper()
	home := t.TempDir()
	// Resolve symlinks (macOS /var -> /private/var) so paths match the output.
	if r, err := filepath.EvalSymlinks(home); err == nil {
		home = r
	}
	s := &sandbox{
		t:    t,
		home: home,
		bin:  filepath.Join(home, ".local", "bin"),
		idir: filepath.Join(home, ".ai-instances"),
		env:  map[string]string{},
	}
	s.path = []string{fakeBin, s.bin}
	if isWindows {
		root := os.Getenv("SystemRoot")
		s.path = append(s.path, filepath.Join(root, "System32"), root)
		s.env["SystemRoot"] = root
		s.env["ComSpec"] = os.Getenv("ComSpec")
		s.env["PATHEXT"] = ".COM;.EXE;.BAT;.CMD"
	} else {
		s.path = append(s.path, "/usr/bin", "/bin")
	}
	return s
}

func (s *sandbox) environ() []string {
	env := []string{
		"HOME=" + s.home,
		"USERPROFILE=" + s.home,
		"PATH=" + strings.Join(s.path, string(os.PathListSeparator)),
		"TMP=" + os.TempDir(),
		"TEMP=" + os.TempDir(),
		"TMPDIR=" + os.TempDir(),
	}
	for k, v := range s.env {
		env = append(env, k+"="+v)
	}
	return env
}

func (s *sandbox) runProgram(stdin, program string, args ...string) result {
	s.t.Helper()
	cmd := exec.Command(program, args...)
	cmd.Env = s.environ()
	cmd.Dir = s.home
	cmd.Stdin = strings.NewReader(stdin)
	var out, errb bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errb
	err := cmd.Run()
	r := result{out: out.String(), err: errb.String()}
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		r.code = exit.ExitCode()
	} else if err != nil {
		s.t.Fatalf("run %s: %v", program, err)
	}
	return r
}

func (s *sandbox) cli(args ...string) result {
	s.t.Helper()
	return s.runProgram("", cliBin, args...)
}

func (s *sandbox) cliInput(stdin string, args ...string) result {
	s.t.Helper()
	return s.runProgram(stdin, cliBin, args...)
}

// launch runs the launcher of an instance, as a user typing its name would.
func (s *sandbox) launch(name string, args ...string) result {
	s.t.Helper()
	if isWindows {
		return s.runProgram("", "cmd.exe", append([]string{"/d", "/c", filepath.Join(s.bin, name+".cmd")}, args...)...)
	}
	return s.runProgram("", "sh", append([]string{filepath.Join(s.bin, name)}, args...)...)
}

func (s *sandbox) write(path, text string) {
	s.t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		s.t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		s.t.Fatal(err)
	}
}

func (s *sandbox) read(path string) string {
	s.t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		s.t.Fatal(err)
	}
	return string(data)
}

// launcher is the launcher file a user runs on this system.
func (s *sandbox) launcher(name string) string {
	if isWindows {
		return filepath.Join(s.bin, name+".cmd")
	}
	return filepath.Join(s.bin, name)
}

func (r result) ok(t *testing.T) result {
	t.Helper()
	if r.code != 0 {
		t.Fatalf("exit code %d, want 0\nstdout: %s\nstderr: %s", r.code, r.out, r.err)
	}
	return r
}

func (r result) fails(t *testing.T) result {
	t.Helper()
	if r.code == 0 {
		t.Fatalf("succeeded, want a failure\nstdout: %s", r.out)
	}
	return r
}

func contains(t *testing.T, text, want string) {
	t.Helper()
	if !strings.Contains(text, want) {
		t.Fatalf("missing %q in:\n%s", want, text)
	}
}

func notContains(t *testing.T, text, unwanted string) {
	t.Helper()
	if strings.Contains(text, unwanted) {
		t.Fatalf("unexpected %q in:\n%s", unwanted, text)
	}
}

func exists(p string) bool {
	_, err := os.Lstat(p)
	return err == nil
}

func mustExist(t *testing.T, p string) {
	t.Helper()
	if !exists(p) {
		t.Fatalf("missing %s", p)
	}
}

func mustNotExist(t *testing.T, p string) {
	t.Helper()
	if exists(p) {
		t.Fatalf("should not exist: %s", p)
	}
}

// ---- basics ---------------------------------------------------------------------

func TestVersionAndHelp(t *testing.T) {
	s := newSandbox(t)
	for _, args := range [][]string{{"version"}, {"--version"}, {"-v"}} {
		contains(t, s.cli(args...).ok(t).out, "ai-instances ")
	}
	contains(t, s.cli().ok(t).out, "Usage:")
	contains(t, s.cli("help").ok(t).out, "Usage:")

	var v map[string]string
	if err := json.Unmarshal([]byte(s.cli("version", "--json").ok(t).out), &v); err != nil || v["version"] == "" {
		t.Fatalf("version --json: %v %v", v, err)
	}
}

func TestUnknownCommand(t *testing.T) {
	s := newSandbox(t)
	contains(t, s.cli("frobnicate").fails(t).err, "unknown command 'frobnicate'")
}

// ---- create ---------------------------------------------------------------------

func TestCreate(t *testing.T) {
	s := newSandbox(t)
	contains(t, s.cli("create", "claude-work").ok(t).out, "Created instance 'claude-work'")

	l := s.launcher("claude-work")
	mustExist(t, l)
	marker := "# ai-instance-managed"
	if isWindows {
		marker = "rem ai-instance-managed"
		mustExist(t, filepath.Join(s.bin, "claude-work")) // Git Bash launcher
	} else if st, _ := os.Stat(l); st.Mode()&0o111 == 0 {
		t.Fatal("launcher is not executable")
	}
	contains(t, s.read(l), marker)

	if got := s.read(filepath.Join(s.idir, "claude-work", ".ai-instance")); strings.TrimSpace(got) != "claude-work" {
		t.Fatalf("config folder is not tagged: %q", got)
	}
	settings := s.read(filepath.Join(s.idir, "claude-work", "settings.json"))
	contains(t, settings, `"echo claude-work"`)
	contains(t, settings, `"Claude Code instance: claude-work"`)
	var parsed map[string]any
	if err := json.Unmarshal([]byte(settings), &parsed); err != nil {
		t.Fatalf("settings.json is not valid JSON: %v\n%s", err, settings)
	}
}

func TestCreateAliases(t *testing.T) {
	s := newSandbox(t)
	s.cli("add", "claude-a").ok(t)
	s.cli("new", "claude-b").ok(t)
	out := s.cli("ls", "-q").ok(t).out
	contains(t, out, "claude-a\n")
	contains(t, out, "claude-b\n")
}

func TestLauncherRunsClaude(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	out := s.launch("claude-work", "-c", "--model", "opus").ok(t).out
	contains(t, out, "CLAUDE_CONFIG_DIR="+filepath.Join(s.idir, "claude-work"))
	contains(t, out, "AI_INSTANCE=claude-work")
	contains(t, out, "ARGS=-c --model opus")
}

func TestLauncherUsesHomeVariable(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	if isWindows {
		contains(t, s.read(s.launcher("claude-work")), `set "CLAUDE_CONFIG_DIR=%USERPROFILE%\.ai-instances\claude-work"`)
		return
	}
	contains(t, s.read(s.launcher("claude-work")), `CLAUDE_CONFIG_DIR="$HOME/.ai-instances/claude-work"`)
}

func TestCreateNoBadge(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work", "--no-badge").ok(t)
	mustNotExist(t, filepath.Join(s.idir, "claude-work", "settings.json"))
}

func TestBadgeKeepsUserSettings(t *testing.T) {
	s := newSandbox(t)
	f := filepath.Join(s.idir, "claude-work", "settings.json")
	s.write(f, "{\n  \"statusLine\": { \"type\": \"command\", \"command\": \"my-line\" },\n  \"model\": \"opus\"\n}\n")
	s.cli("create", "claude-work").ok(t)
	got := s.read(f)
	contains(t, got, `"my-line"`)
	notContains(t, got, `"echo claude-work"`)
	contains(t, got, `"Claude Code instance: claude-work"`)
	contains(t, got, `"model": "opus"`)
	var parsed map[string]any
	if err := json.Unmarshal([]byte(got), &parsed); err != nil {
		t.Fatalf("settings.json is not valid JSON: %v\n%s", err, got)
	}
}

func TestCreateExisting(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	contains(t, s.cli("create", "claude-work").fails(t).err, "already exists")
	s.cli("create", "claude-work", "--force").ok(t)
}

func TestCreateCustomInstancesDir(t *testing.T) {
	s := newSandbox(t)
	elsewhere := filepath.Join(s.home, "elsewhere")
	s.env["AI_INSTANCES_DIR"] = elsewhere
	s.cli("create", "claude-work").ok(t)
	mustExist(t, filepath.Join(elsewhere, "claude-work"))
	mustNotExist(t, filepath.Join(s.idir, "claude-work"))
	contains(t, s.launch("claude-work").ok(t).out, "CLAUDE_CONFIG_DIR="+filepath.Join(elsewhere, "claude-work"))
}

func TestCreateWithoutClaude(t *testing.T) {
	s := newSandbox(t)
	s.path = s.path[1:] // drop the fake AIs
	contains(t, s.cli("create", "claude-work").fails(t).err, "claude is not on PATH")
	mustNotExist(t, s.launcher("claude-work"))
}

func TestCreateWarnsWhenBinNotOnPath(t *testing.T) {
	s := newSandbox(t)
	s.path = []string{s.path[0]}
	if isWindows {
		s.path = append(s.path, filepath.Join(os.Getenv("SystemRoot"), "System32"))
	}
	contains(t, s.cli("create", "claude-work").ok(t).out, "is not on your PATH")
}

// ---- security: names, unmanaged files, main, logins -------------------------------

func TestRejectsBadNames(t *testing.T) {
	s := newSandbox(t)
	for _, n := range []string{"../evil", "a/b", `a\b`, "Work", "a b", "a;touch x", "$(id)", ".hidden", "work", "main", "gemini-work",
		"claude", "copilot", "codex", "claude-", "claude--x", "copilot-../evil", "claude-code", "claude-instance", "claude-instances"} {
		if r := s.cli("create", n); r.code == 0 {
			t.Errorf("name %q was accepted", n)
		}
	}
	entries, _ := os.ReadDir(s.home)
	for _, e := range entries {
		t.Errorf("created %s", e.Name())
	}
}

func TestRejectsOptionLikeNames(t *testing.T) {
	s := newSandbox(t)
	contains(t, s.cli("create", "-rf").fails(t).err, "unknown option '-rf'")
}

func TestCreateDoesNotReplaceForeignFile(t *testing.T) {
	s := newSandbox(t)
	s.write(s.launcher("claude-foo"), "mine\n")
	contains(t, s.cli("create", "claude-foo").fails(t).err, "was not created by ai-instances")
	if s.read(s.launcher("claude-foo")) != "mine\n" {
		t.Fatal("foreign file was changed")
	}
}

func TestLsIgnoresForeignFiles(t *testing.T) {
	s := newSandbox(t)
	s.write(filepath.Join(s.bin, "claude-foo"), "#!/bin/sh\necho hi\n")
	s.write(filepath.Join(s.bin, "claude-foo.cmd"), "@echo hi\r\n")
	s.cli("create", "claude-work").ok(t)
	out := s.cli("ls", "-q").ok(t).out
	if strings.TrimSpace(out) != "claude-work" {
		t.Fatalf("ls -q = %q, want only work", out)
	}
}

func TestRmRefusesForeignFile(t *testing.T) {
	s := newSandbox(t)
	s.write(s.launcher("claude-foo"), "mine\n")
	s.cli("rm", "claude-foo", "-y").fails(t)
	mustExist(t, s.launcher("claude-foo"))
}

func TestMainIsProtected(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude").fails(t)
	contains(t, s.cli("rm", "claude", "-y").fails(t).err, "does not remove it")
	s.cli("create", "claude-work").ok(t)
	contains(t, s.cli("rename", "claude", "claude-x").fails(t).err, "does not rename it")
	contains(t, s.cli("rename", "claude-work", "claude").fails(t).err, "your original Claude Code")
	s.cli("inspect", "claude").ok(t)
	mustNotExist(t, s.launcher("claude"))
}

func TestRemoveAll(t *testing.T) {
	s := newSandbox(t)
	contains(t, s.cli("rm", "--all").ok(t).out, "No instances to remove.")
	s.write(filepath.Join(s.home, ".claude", "settings.json"), "{}")
	s.write(filepath.Join(s.idir, "not-ours", "file"), "x")
	s.write(filepath.Join(s.bin, "claude-mine"), "#!/bin/sh\n")
	s.cli("self", "install").ok(t)
	s.cli("create", "claude-old").ok(t)
	s.cli("rm", "claude-old").ok(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "codex-work").ok(t)

	contains(t, s.cli("rm", "claude-work", "--all").fails(t).err, "not both")
	mustExist(t, s.launcher("claude-work"))

	// Without the right answer nothing changes.
	r := s.cliInput("no\n", "rm", "--all", "--purge").fails(t)
	contains(t, r.err, "aborted, nothing deleted")
	for _, n := range []string{"claude-old", "claude-work", "codex-work"} {
		contains(t, r.out, n)
		mustExist(t, filepath.Join(s.idir, n))
	}
	mustExist(t, s.launcher("codex-work"))

	// Without --purge the config folders are kept.
	s.cli("rm", "--all").ok(t)
	mustNotExist(t, s.launcher("claude-work"))
	mustNotExist(t, s.launcher("codex-work"))
	mustExist(t, filepath.Join(s.idir, "claude-work"))

	// With it they go, and so do those of instances removed earlier.
	s.cli("create", "copilot-new").ok(t)
	out := s.cli("rm", "--all", "--purge", "--yes").ok(t).out
	contains(t, out, "Removed command 'copilot-new'")
	notContains(t, out, "Removed command 'claude-old'")
	for _, n := range []string{"claude-old", "claude-work", "codex-work", "copilot-new"} {
		contains(t, out, "Deleted "+filepath.Join(s.idir, n))
		mustNotExist(t, filepath.Join(s.idir, n))
	}

	// The originals, the command and files of others are left alone.
	mustExist(t, filepath.Join(s.home, ".claude", "settings.json"))
	mustExist(t, filepath.Join(s.bin, exe("ai-instances")))
	mustExist(t, filepath.Join(s.bin, "claude-mine"))
	mustExist(t, filepath.Join(s.idir, "not-ours", "file"))
}

// A file that is in use cannot be deleted on Windows: the others are still
// removed, and what is left can be removed later.
func TestRemoveAllGoesOnAfterAFailure(t *testing.T) {
	if !isWindows {
		t.Skip("open files can be deleted here")
	}
	s := newSandbox(t)
	s.cli("create", "claude-busy").ok(t)
	s.cli("create", "claude-free").ok(t)
	busy := filepath.Join(s.idir, "claude-busy", "history.jsonl")
	s.write(busy, "x")
	f, err := os.Open(busy)
	if err != nil {
		t.Fatal(err)
	}
	r := s.cli("rm", "--all", "--purge", "--yes").fails(t)
	_ = f.Close()
	contains(t, r.err, "is claude-busy still running?")
	mustNotExist(t, filepath.Join(s.idir, "claude-free"))
	mustExist(t, busy)
	s.cli("rm", "--all", "--purge", "--yes").ok(t)
	mustNotExist(t, filepath.Join(s.idir, "claude-busy"))
}

func TestPruneKeepsUntaggedFolders(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("rm", "claude-work").ok(t)
	s.write(filepath.Join(s.idir, "not-ours", "file"), "x")
	s.write(filepath.Join(s.idir, ".hidden", "file"), "x")
	contains(t, s.cli("prune", "--yes").ok(t).out, "Deleted "+filepath.Join(s.idir, "claude-work"))
	mustNotExist(t, filepath.Join(s.idir, "claude-work"))
	mustExist(t, filepath.Join(s.idir, "not-ours", "file"))
	mustExist(t, filepath.Join(s.idir, ".hidden"))
}

func TestCopyNeverCopiesLogins(t *testing.T) {
	s := newSandbox(t)
	main := filepath.Join(s.home, ".claude")
	s.write(filepath.Join(main, "CLAUDE.md"), "hi")
	s.write(filepath.Join(main, "skills", "s1", "SKILL.md"), "skill")
	s.write(filepath.Join(main, ".credentials.json"), "secret")
	s.write(filepath.Join(main, "history.jsonl"), "history")
	s.write(filepath.Join(main, ".claude.json"), "state")
	out := s.cli("create", "claude-work", "--copy-config", "--no-share").ok(t).out
	contains(t, out, "copied CLAUDE.md")
	w := filepath.Join(s.idir, "claude-work")
	mustExist(t, filepath.Join(w, "CLAUDE.md"))
	mustExist(t, filepath.Join(w, "skills", "s1", "SKILL.md"))
	mustNotExist(t, filepath.Join(w, ".credentials.json"))
	mustNotExist(t, filepath.Join(w, "history.jsonl"))
	mustNotExist(t, filepath.Join(w, ".claude.json"))
}

func TestCreateSharesOriginalInstructions(t *testing.T) {
	s := newSandbox(t)
	out := s.cli("create", "claude-work").ok(t).out
	contains(t, out, "loads your ~/.claude/CLAUDE.md")
	f := filepath.Join(s.idir, "claude-work", "CLAUDE.md")
	if got := s.read(f); got != "@~/.claude/CLAUDE.md\n" {
		t.Fatalf("CLAUDE.md = %q", got)
	}
	contains(t, s.cli("inspect", "claude-work", "--json").ok(t).out, `"shares": true`)
	notContains(t, s.cli("inspect", "claude", "--json").ok(t).out, `"shares"`)

	// Copying from the original loads its CLAUDE.md instead of copying it.
	s.write(filepath.Join(s.home, ".claude", "CLAUDE.md"), "be brief")
	out = s.cli("create", "claude-copy", "--copy-config").ok(t).out
	notContains(t, out, "copied CLAUDE.md")
	if got := s.read(filepath.Join(s.idir, "claude-copy", "CLAUDE.md")); got != "@~/.claude/CLAUDE.md\n" {
		t.Fatalf("CLAUDE.md = %q", got)
	}

	// A clone keeps the line once, and --no-share takes it out.
	s.cli("clone", "claude-work", "claude-clone").ok(t)
	if got := s.read(filepath.Join(s.idir, "claude-clone", "CLAUDE.md")); got != "@~/.claude/CLAUDE.md\n" {
		t.Fatalf("CLAUDE.md = %q", got)
	}
	s.cli("clone", "claude-work", "claude-alone", "--no-share").ok(t)
	mustNotExist(t, filepath.Join(s.idir, "claude-alone", "CLAUDE.md"))
	contains(t, s.cli("inspect", "claude-alone", "--json").ok(t).out, `"shares": false`)

	// Codex cannot import files.
	s.cli("create", "codex-work").ok(t)
	mustNotExist(t, filepath.Join(s.idir, "codex-work", "AGENTS.md"))
	notContains(t, s.cli("inspect", "codex-work", "--json").ok(t).out, `"shares"`)
}

func TestShareAndUnshare(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work", "--no-share").ok(t)
	f := filepath.Join(s.idir, "claude-work", "CLAUDE.md")
	s.write(f, "# Work\nUse the work style.\n")
	contains(t, s.cli("inspect", "claude-work").ok(t).out, "ai-instances share claude-work")

	contains(t, s.cli("share", "claude-work").ok(t).out, "'claude-work' now loads your ~/.claude/CLAUDE.md")
	if got := s.read(f); got != "@~/.claude/CLAUDE.md\n\n# Work\nUse the work style.\n" {
		t.Fatalf("CLAUDE.md = %q", got)
	}
	contains(t, s.cli("share", "claude-work").ok(t).out, "already loads")

	contains(t, s.cli("unshare", "claude-work").ok(t).out, "no longer loads")
	if got := s.read(f); got != "# Work\nUse the work style.\n" {
		t.Fatalf("CLAUDE.md = %q", got)
	}

	s.cli("create", "claude-other", "--no-share").ok(t)
	s.cli("create", "copilot-work").ok(t)
	out := s.cli("share", "--all").ok(t).out
	contains(t, out, "'claude-work' now loads")
	contains(t, out, "'claude-other' now loads")
	notContains(t, out, "copilot-work")

	contains(t, s.cli("share", "claude").fails(t).err, "your original")
	contains(t, s.cli("share", "copilot-work").fails(t).err, "cannot load another file")
	contains(t, s.cli("share", "claude-nope").fails(t).err, "no instance named")
	s.cli("share").fails(t)
	contains(t, s.cli("share", "claude-work", "--all").fails(t).err, "not both")
}

func TestDoctorShare(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work", "--no-share").ok(t)
	// Nothing to share yet.
	for _, c := range s.doctor().Checks {
		if strings.Contains(c.Title, "CLAUDE.md") {
			t.Fatalf("unexpected check: %+v", c)
		}
	}
	s.write(filepath.Join(s.home, ".claude", "CLAUDE.md"), "be brief")
	contains(t, s.doctor().find(t, "info", "Not loading your ~/.claude/CLAUDE.md: claude-work"), "ai-instances share claude-work")
	if got := s.doctor().byID(t, "share").FixArgs; strings.Join(got, " ") != "share claude-work" {
		t.Fatalf("fixArgs = %q", got)
	}
	s.cli("share", "claude-work").ok(t)
	for _, c := range s.doctor().Checks {
		if strings.Contains(c.Title, "Not loading") {
			t.Fatalf("still reported: %+v", c)
		}
	}
}

func TestCloneNeverCopiesLogins(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	w := filepath.Join(s.idir, "claude-work")
	s.write(filepath.Join(w, "CLAUDE.md"), "hi")
	s.write(filepath.Join(w, ".credentials.json"), "secret")
	s.write(filepath.Join(w, ".claude.json"), `{"oauthAccount":{"emailAddress":"work@example.com"}}`)
	s.cli("clone", "claude-work", "claude-copy").ok(t)
	c := filepath.Join(s.idir, "claude-copy")
	mustExist(t, filepath.Join(c, "CLAUDE.md"))
	mustNotExist(t, filepath.Join(c, ".credentials.json"))
	mustNotExist(t, filepath.Join(c, ".claude.json"))
	// The badge copied with settings.json now names the clone.
	settings := s.read(filepath.Join(c, "settings.json"))
	contains(t, settings, `"echo claude-copy"`)
	notContains(t, settings, `"echo claude-work"`)
}

func TestCloneMissingSource(t *testing.T) {
	s := newSandbox(t)
	contains(t, s.cli("clone", "claude-nope", "claude-copy").fails(t).err, "source config folder not found")
	mustNotExist(t, s.launcher("claude-copy"))
}

// ---- ls / inspect / run / env ---------------------------------------------------------

func TestLs(t *testing.T) {
	s := newSandbox(t)
	s.write(filepath.Join(s.home, ".claude.json"), `{"oauthAccount":{"emailAddress":"main@example.com"}}`)
	out := s.cli("ls").ok(t).out
	contains(t, out, "main@example.com")
	contains(t, out, "No instances yet")

	s.cli("create", "claude-work").ok(t)
	s.write(filepath.Join(s.idir, "claude-work", ".claude.json"), `{"oauthAccount":{"emailAddress":"work@example.com"}}`)
	out = s.cli("list").ok(t).out
	contains(t, out, "claude-work")
	contains(t, out, "work@example.com")
	lines := strings.Split(out, "\n")
	if !strings.HasPrefix(lines[1], "claude ") {
		t.Fatalf("first row should be the original: %q", lines[1])
	}
}

func TestLsAllShowsRemoved(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-home").ok(t)
	s.cli("rm", "claude-home").ok(t)
	notContains(t, s.cli("ls").ok(t).out, "claude-home")
	out := s.cli("ls", "-a").ok(t).out
	contains(t, out, "claude-home")
	contains(t, out, "(removed)")
	if got := s.cli("ls", "-aq").ok(t).out; strings.TrimSpace(got) != "claude-home" {
		t.Fatalf("ls -aq = %q", got)
	}
}

func TestLsJSON(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "claude-old").ok(t)
	s.cli("rm", "claude-old").ok(t)
	var list []map[string]any
	if err := json.Unmarshal([]byte(s.cli("ls", "-a", "--json").ok(t).out), &list); err != nil {
		t.Fatal(err)
	}
	var names []any
	for _, i := range list {
		names = append(names, i["name"])
	}
	if got := fmt.Sprint(names); got != "[claude claude-work copilot codex claude-old]" {
		t.Fatalf("ls --json lists %s", got)
	}
	if list[0]["main"] != true || list[1]["main"] != false || list[1]["tool"] != "claude" || list[4]["command"] != nil {
		t.Fatalf("ls --json = %v", list)
	}
	if _, ok := list[1]["sizeBytes"]; ok {
		t.Fatal("ls --json without --size should not report sizes")
	}

	if err := json.Unmarshal([]byte(s.cli("ls", "-a", "--json", "--size").ok(t).out), &list); err != nil {
		t.Fatal(err)
	}
	if size, ok := list[1]["sizeBytes"].(float64); !ok || size <= 0 {
		t.Fatalf("ls --json --size: sizeBytes = %v", list[1]["sizeBytes"])
	}
	contains(t, s.cli("ls", "-s").ok(t).out, "SIZE")
}

func TestInspectJSON(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.write(filepath.Join(s.idir, "claude-work", ".claude.json"),
		`{"oauthAccount":{"emailAddress":"work@example.com","organizationName":"Acme"}}`)
	out := s.cli("inspect", "claude-work", "--json").ok(t).out
	contains(t, out, `"name": "claude-work"`)
	contains(t, out, `"command": "claude-work"`)
	contains(t, out, `"main": false`)
	contains(t, out, `"account": "work@example.com"`)
	var j struct {
		Launchers []string `json:"launchers"`
		Org       string   `json:"org"`
		LastUsed  string   `json:"lastUsed"`
		SizeBytes int64    `json:"sizeBytes"`
	}
	if err := json.Unmarshal([]byte(out), &j); err != nil {
		t.Fatal(err)
	}
	if j.Org != "Acme" || len(j.Launchers) == 0 || j.SizeBytes == 0 {
		t.Fatalf("inspect --json = %+v", j)
	}
	if _, err := time.Parse(time.RFC3339, j.LastUsed); err != nil {
		t.Fatalf("lastUsed %q: %v", j.LastUsed, err)
	}

	contains(t, s.cli("inspect", "claude", "--json").ok(t).out, `"main": true`)
	s.cli("inspect", "claude-nope").fails(t)

	out = s.cli("inspect", "claude-work").ok(t).out
	contains(t, out, "work@example.com (Acme)")
	contains(t, out, "Launcher:")
}

func TestRun(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	out := s.cli("run", "claude-work", "-p", "hello").ok(t).out
	contains(t, out, "CLAUDE_CONFIG_DIR="+filepath.Join(s.idir, "claude-work"))
	contains(t, out, "AI_INSTANCE=claude-work")
	contains(t, out, "ARGS=-p hello")

	contains(t, s.cli("start", "claude-work", "--", "--help").ok(t).out, "ARGS=--help")

	s.env["CLAUDE_CONFIG_DIR"] = "/somewhere"
	s.env["AI_INSTANCE"] = "x"
	out = s.cli("run", "claude").ok(t).out
	contains(t, out, "CLAUDE_CONFIG_DIR=<unset>")
	contains(t, out, "AI_INSTANCE=<unset>")

	s.cli("run", "claude-nope").fails(t)
}

func TestRunPassesExitCode(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.env["FAKE_AI_EXIT"] = "3"
	if r := s.cli("run", "claude-work"); r.code != 3 {
		t.Fatalf("exit code %d, want 3", r.code)
	}
}

func TestEnv(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	cfg := filepath.ToSlash(filepath.Join(s.idir, "claude-work"))
	contains(t, s.cli("env", "claude-work", "--shell", "sh").ok(t).out, "export CLAUDE_CONFIG_DIR='"+cfg+"' AI_INSTANCE='claude-work'")
	contains(t, s.cli("env", "-u", "--shell", "sh").ok(t).out, "unset CLAUDE_CONFIG_DIR COPILOT_HOME CODEX_HOME AI_INSTANCE")
	contains(t, s.cli("env", "claude", "--shell", "sh").ok(t).out, "unset CLAUDE_CONFIG_DIR AI_INSTANCE")

	contains(t, s.cli("env", "claude-work", "--shell", "powershell").ok(t).out,
		"$env:CLAUDE_CONFIG_DIR = '"+filepath.Join(s.idir, "claude-work")+"'; $env:AI_INSTANCE = 'claude-work'")
	contains(t, s.cli("env", "claude-work", "--shell", "cmd").ok(t).out,
		`set "CLAUDE_CONFIG_DIR=`+filepath.Join(s.idir, "claude-work")+`"& set "AI_INSTANCE=claude-work"`)
	contains(t, s.cli("env", "claude-work", "--shell", "fish").fails(t).err, "unknown shell")
	s.cli("env", "claude-nope").fails(t)

	// The default follows the system, and AI_INSTANCES_SHELL overrides it.
	if isWindows {
		contains(t, s.cli("env", "claude-work").ok(t).out, "$env:CLAUDE_CONFIG_DIR")
	} else {
		contains(t, s.cli("env", "claude-work").ok(t).out, "export CLAUDE_CONFIG_DIR")
	}
	s.env["AI_INSTANCES_SHELL"] = "cmd"
	contains(t, s.cli("env", "claude-work").ok(t).out, `set "CLAUDE_CONFIG_DIR=`)
}

// ---- rename / rm / prune -----------------------------------------------------------------

func TestRename(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.write(filepath.Join(s.idir, "claude-work", "CLAUDE.md"), "keep me")
	contains(t, s.cli("mv", "claude-work", "claude-job").ok(t).out, "Renamed 'claude-work' to 'claude-job'")
	mustNotExist(t, s.launcher("claude-work"))
	mustNotExist(t, filepath.Join(s.idir, "claude-work"))
	if s.read(filepath.Join(s.idir, "claude-job", "CLAUDE.md")) != "keep me" {
		t.Fatal("config was not moved")
	}
	settings := s.read(filepath.Join(s.idir, "claude-job", "settings.json"))
	contains(t, settings, `"echo claude-job"`)
	contains(t, settings, `"Claude Code instance: claude-job"`)
	contains(t, s.launch("claude-job").ok(t).out, "AI_INSTANCE=claude-job")
}

func TestRenameToExisting(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-a").ok(t)
	s.cli("create", "claude-b").ok(t)
	contains(t, s.cli("rename", "claude-a", "claude-b").fails(t).err, "already exists")
	mustExist(t, s.launcher("claude-a"))
	contains(t, s.cli("rename", "claude-a").fails(t).err, "usage: ai-instances rename <old> <new>")
}

func TestRmKeepsConfig(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	out := s.cli("remove", "claude-work").ok(t).out
	contains(t, out, "Removed command 'claude-work'")
	contains(t, out, "Kept config folder")
	mustNotExist(t, s.launcher("claude-work"))
	mustExist(t, filepath.Join(s.idir, "claude-work"))
	// Restoring is creating it again: the config folder is still there.
	s.cli("create", "claude-work").ok(t)
	mustExist(t, s.launcher("claude-work"))
}

func TestRmPurge(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-a").ok(t)
	s.cli("create", "claude-b").ok(t)
	s.cli("rm", "claude-a", "claude-b", "--purge", "--yes").ok(t)
	mustNotExist(t, filepath.Join(s.idir, "claude-a"))
	mustNotExist(t, filepath.Join(s.idir, "claude-b"))
}

func TestRmPurgeAsks(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-a").ok(t)
	s.cli("create", "claude-b").ok(t)
	out := s.cliInput("nope\nclaude-b\n", "rm", "claude-a", "claude-b", "--purge").ok(t).out
	contains(t, out, "Type 'claude-a' to confirm")
	contains(t, out, "Kept config folder "+filepath.Join(s.idir, "claude-a"))
	contains(t, out, "Deleted "+filepath.Join(s.idir, "claude-b"))
	mustExist(t, filepath.Join(s.idir, "claude-a", ".ai-instance"))
	mustNotExist(t, filepath.Join(s.idir, "claude-b"))
}

func TestRmChecksAllNamesFirst(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-a").ok(t)
	s.cli("rm", "claude-a", "claude-nope", "-y").fails(t)
	mustExist(t, s.launcher("claude-a"))
	contains(t, s.cli("rm").fails(t).err, "missing instance name")
}

func TestPrune(t *testing.T) {
	s := newSandbox(t)
	contains(t, s.cli("prune").ok(t).out, "Nothing to prune.")
	s.cli("create", "claude-work").ok(t)
	s.cli("rm", "claude-work").ok(t)
	r := s.cliInput("no\n", "prune").fails(t)
	contains(t, r.out, filepath.Join(s.idir, "claude-work"))
	contains(t, r.err, "aborted, nothing deleted")
	mustExist(t, filepath.Join(s.idir, "claude-work"))
	s.cliInput("yes\n", "prune").ok(t)
	mustNotExist(t, filepath.Join(s.idir, "claude-work"))
}

// ---- self install ------------------------------------------------------------------------

func TestSelfInstall(t *testing.T) {
	s := newSandbox(t)
	target := filepath.Join(s.bin, exe("ai-instances"))

	var st struct {
		Installed *struct{ Path string } `json:"installed"`
		Outdated  bool                   `json:"outdated"`
	}
	if err := json.Unmarshal([]byte(s.cli("self", "status", "--json").ok(t).out), &st); err != nil || st.Installed != nil {
		t.Fatalf("status before install: %+v %v", st, err)
	}

	contains(t, s.cli("self", "install").ok(t).out, "Installed ai-instances")
	mustExist(t, target)
	mustExist(t, filepath.Join(s.bin, "ai-instance"))
	contains(t, s.runProgram("", target, "version").ok(t).out, "ai-instances ")

	// The same version again: nothing to do.
	contains(t, s.cli("self", "install").ok(t).out, "already installed")
	// The installed one knows it is installed.
	contains(t, s.runProgram("", target, "self", "install").ok(t).out, "already installed")

	var res struct{ Action string }
	if err := json.Unmarshal([]byte(s.cli("self", "install", "--force", "--json").ok(t).out), &res); err != nil || res.Action != "updated" {
		t.Fatalf("install --force: %+v %v", res, err)
	}

	// Instances are not part of the command: uninstall keeps them.
	s.cli("create", "claude-work").ok(t)
	s.cli("self", "uninstall").ok(t)
	mustNotExist(t, target)
	mustNotExist(t, filepath.Join(s.bin, "ai-instance"))
	mustExist(t, s.launcher("claude-work"))
}

// The Windows installer of the desktop app looks for these words in the output
// (desktop-client/build/installer.nsh).
func TestSelfInstallWarnsWhenNotOnPath(t *testing.T) {
	const warning = "not on your PATH"
	s := newSandbox(t)
	if r := s.cli("self", "install").ok(t); strings.Contains(r.out, warning) {
		t.Fatalf("unexpected warning in:\n%s", r.out)
	}
	s.bin = filepath.Join(s.home, "elsewhere")
	s.env["AI_INSTANCE_BIN"] = s.bin
	contains(t, s.cli("self", "install").ok(t).out, warning)
	mustExist(t, filepath.Join(s.bin, exe("ai-instances")))
}

// ---- doctor ------------------------------------------------------------------------------

type doctorReport struct {
	OK     bool          `json:"ok"`
	Checks []doctorCheck `json:"checks"`
}

type doctorCheck struct {
	Status  string   `json:"status"`
	ID      string   `json:"id"`
	Title   string   `json:"title"`
	Fix     string   `json:"fix"`
	FixArgs []string `json:"fixArgs"`
}

func (s *sandbox) doctor() doctorReport {
	s.t.Helper()
	r := s.cli("doctor", "--json")
	var rep doctorReport
	if err := json.Unmarshal([]byte(r.out), &rep); err != nil {
		s.t.Fatalf("doctor --json: %v\n%s\n%s", err, r.out, r.err)
	}
	if rep.OK != (r.code == 0) {
		s.t.Fatalf("doctor: ok=%v but exit code %d", rep.OK, r.code)
	}
	for _, c := range rep.Checks {
		if c.ID == "" {
			s.t.Fatalf("doctor: check without an id: %+v", c)
		}
	}
	return rep
}

// byID returns the first check with id, or fails.
func (r doctorReport) byID(t *testing.T, id string) doctorCheck {
	t.Helper()
	for _, c := range r.Checks {
		if c.ID == id {
			return c
		}
	}
	t.Fatalf("no check %q in %+v", id, r.Checks)
	return doctorCheck{}
}

// find returns the first check of a status whose title contains text, or fails.
func (r doctorReport) find(t *testing.T, status, text string) string {
	t.Helper()
	for _, c := range r.Checks {
		if c.Status == status && strings.Contains(c.Title, text) {
			return c.Title + "\n" + c.Fix
		}
	}
	t.Fatalf("no %s check containing %q in %+v", status, text, r.Checks)
	return ""
}

func (r doctorReport) count(status string) int {
	n := 0
	for _, c := range r.Checks {
		if c.Status == status {
			n++
		}
	}
	return n
}

func TestDoctorHealthy(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	rep := s.doctor()
	if !rep.OK || rep.count("warn") != 0 || rep.count("fail") != 0 {
		t.Fatalf("doctor on a fresh setup: %+v", rep.Checks)
	}
	rep.find(t, "ok", "1 instance(s)")
	contains(t, s.cli("doctor").ok(t).out, "Everything looks good.")
}

func TestDoctorWithoutAnyAI(t *testing.T) {
	s := newSandbox(t)
	s.path = s.path[1:] // drop the fake AIs
	rep := s.doctor()
	if rep.OK {
		t.Fatal("doctor passed without any AI on PATH")
	}
	rep.find(t, "fail", "No supported AI")
	contains(t, s.cli("doctor").fails(t).out, "FAIL")
}

func TestDoctorSameAccount(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "claude-personal").ok(t)
	s.write(filepath.Join(s.idir, "claude-work", ".claude.json"), `{"oauthAccount":{"emailAddress":"me@example.com"}}`)
	s.write(filepath.Join(s.idir, "claude-personal", ".claude.json"), `{"oauthAccount":{"emailAddress":"Me@Example.com"}}`)
	rep := s.doctor()
	if !rep.OK {
		t.Fatal("a shared account is a warning, not a failure")
	}
	got := rep.find(t, "warn", "same account")
	contains(t, got, "claude-personal and claude-work")
	if got := rep.byID(t, "same-account").FixArgs; strings.Join(got, " ") != "run claude-work" {
		t.Fatalf("fixArgs = %q", got)
	}
}

func TestDoctorMisdirectedLauncher(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.env["AI_INSTANCES_DIR"] = filepath.Join(s.home, "elsewhere")
	rep := s.doctor()
	contains(t, rep.find(t, "warn", "does not use the config folder"), "create claude-work --force")
	rep.find(t, "warn", "config folder of 'claude-work' is missing")
	for _, id := range []string{"launcher", "config-missing"} {
		if got := rep.byID(t, id).FixArgs; strings.Join(got, " ") != "create claude-work --force" {
			t.Fatalf("%s: fixArgs = %q", id, got)
		}
	}

	s.cli("create", "claude-work", "--force").ok(t)
	if rep := s.doctor(); rep.count("warn") != 0 {
		t.Fatalf("still warns after create --force: %+v", rep.Checks)
	}
}

func TestDoctorShellAndRemoved(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "claude-old").ok(t)
	s.cli("rm", "claude-old").ok(t)
	s.env["CLAUDE_CONFIG_DIR"] = filepath.Join(s.idir, "claude-work")
	s.env["AI_INSTANCE"] = "claude-work"
	rep := s.doctor()
	rep.find(t, "info", "plain 'claude' uses instance 'claude-work'")
	contains(t, rep.find(t, "info", "kept by 'rm': claude-old"), "prune")
	if got := rep.byID(t, "removed").FixArgs; strings.Join(got, " ") != "prune --yes" {
		t.Fatalf("fixArgs = %q", got)
	}
	if got := rep.byID(t, "shell").FixArgs; got != nil {
		t.Fatalf("shell: fixArgs = %q", got)
	}
}

// ---- completion ----------------------------------------------------------------------------

func completions(t *testing.T, s *sandbox, args ...string) []string {
	t.Helper()
	out := s.cli(append([]string{"__complete"}, args...)...).ok(t).out
	var names []string
	for _, line := range strings.Split(strings.TrimSpace(out), "\n") {
		if line == "" || strings.HasPrefix(line, ":") {
			continue
		}
		name, _, _ := strings.Cut(line, "\t")
		names = append(names, name)
	}
	return names
}

func TestCompletion(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "claude-personal").ok(t)
	s.cli("create", "claude-gone").ok(t)
	s.cli("rm", "claude-gone").ok(t)

	if got := strings.Join(completions(t, s, "run", ""), " "); got != "claude copilot codex claude-personal claude-work" {
		t.Fatalf("run completes %q", got)
	}
	if got := strings.Join(completions(t, s, "rm", "claude-work", ""), " "); got != "claude-personal" {
		t.Fatalf("rm work <tab> completes %q", got)
	}
	if got := strings.Join(completions(t, s, "inspect", ""), " "); got != "claude copilot codex claude-personal claude-work claude-gone" {
		t.Fatalf("inspect completes %q", got)
	}
	if got := completions(t, s, "rename", "claude-work", ""); len(got) != 0 {
		t.Fatalf("the new name of rename should not complete: %q", got)
	}
	if got := strings.Join(completions(t, s, "create", "claude-x", "--from", ""), " "); got != "claude copilot codex claude-personal claude-work" {
		t.Fatalf("create --from completes %q", got)
	}
	for _, sh := range []string{"bash", "zsh", "fish", "powershell"} {
		contains(t, s.cli("completion", sh).ok(t).out, "ai-instances")
	}
}

// ---- other AIs ----------------------------------------------------------------------------

func TestEachAIUsesItsOwnVariable(t *testing.T) {
	for _, tt := range []struct{ name, program, env string }{
		{"claude-work", "claude", "CLAUDE_CONFIG_DIR"},
		{"copilot-work", "copilot", "COPILOT_HOME"},
		{"codex-work", "codex", "CODEX_HOME"},
	} {
		t.Run(tt.program, func(t *testing.T) {
			s := newSandbox(t)
			s.cli("create", tt.name).ok(t)
			mustExist(t, filepath.Join(s.idir, tt.name)) // Codex refuses to start when it is missing.
			for _, out := range []string{
				s.launch(tt.name, "--continue").ok(t).out,
				s.cli("run", tt.name, "--continue").ok(t).out,
			} {
				contains(t, out, "PROGRAM="+tt.program+"\n")
				contains(t, out, tt.env+"="+filepath.Join(s.idir, tt.name))
				contains(t, out, "AI_INSTANCE="+tt.name)
				contains(t, out, "ARGS=--continue")
				if n := strings.Count(out, "=<unset>"); n != 2 {
					t.Fatalf("want only %s set:\n%s", tt.env, out)
				}
			}

			s.env[tt.env] = "/somewhere"
			contains(t, s.cli("run", tt.program).ok(t).out, tt.env+"=<unset>")
			contains(t, s.cli("env", tt.name, "--shell", "sh").ok(t).out, "export "+tt.env+"='")
			contains(t, s.cli("env", tt.program, "--shell", "sh").ok(t).out, "unset "+tt.env+" AI_INSTANCE\n")
			contains(t, s.cli("env", "-u", tt.name, "--shell", "cmd").ok(t).out, "set "+tt.env+"=& set AI_INSTANCE=\n")
		})
	}
}

func TestSameLabelForTwoAIs(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "copilot-work").ok(t)
	s.cli("rm", "claude-work", "--purge", "-y").ok(t)
	mustNotExist(t, filepath.Join(s.idir, "claude-work"))
	mustExist(t, filepath.Join(s.idir, "copilot-work"))
	if got := strings.TrimSpace(s.cli("ls", "-q").ok(t).out); got != "copilot-work" {
		t.Fatalf("ls -q = %q", got)
	}
}

func TestNameWithoutAI(t *testing.T) {
	s := newSandbox(t)
	contains(t, s.cli("create", "work").fails(t).err, "use claude-work, copilot-work or codex-work")
	contains(t, s.cli("run", "work").fails(t).err, "does not say which AI")
}

func TestDoesNotMixAIs(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	contains(t, s.cli("clone", "claude-work", "copilot-work").fails(t).err, "within the same AI")
	contains(t, s.cli("create", "codex-x", "--from", "claude").fails(t).err, "within the same AI")
	contains(t, s.cli("rename", "claude-work", "codex-work").fails(t).err, "within the same AI")
	mustNotExist(t, s.launcher("copilot-work"))
	mustExist(t, s.launcher("claude-work"))
}

// claude-instances, the tool for Claude Code only, can be installed too.
func TestLeavesClaudeInstancesAlone(t *testing.T) {
	s := newSandbox(t)
	text := "#!/bin/sh\n# claude-instance-managed\nexec claude \"$@\"\n"
	if isWindows {
		text = "@echo off\r\nrem claude-instance-managed\r\nclaude %*\r\n"
	}
	s.write(s.launcher("claude-work"), text)
	s.cli("create", "claude-work").fails(t)
	s.cli("rm", "claude-work", "-y").fails(t)
	if got := s.cli("ls", "-q").ok(t).out; got != "" {
		t.Fatalf("ls -q = %q", got)
	}
	if s.read(s.launcher("claude-work")) != text {
		t.Fatal("its launcher was changed")
	}
}

func TestCopyConfigPerAI(t *testing.T) {
	s := newSandbox(t)
	cop, cdx := filepath.Join(s.home, ".copilot"), filepath.Join(s.home, ".codex")
	s.write(filepath.Join(cop, "copilot-instructions.md"), "hi")
	s.write(filepath.Join(cop, "settings.json"), `{"model":"x"}`)
	s.write(filepath.Join(cop, "agents", "a.agent.md"), "agent")
	for _, secret := range []string{"config.json", "mcp-config.json", "providers.json", "session-store.db"} {
		s.write(filepath.Join(cop, secret), "secret")
	}
	s.write(filepath.Join(cdx, "AGENTS.md"), "hi")
	s.write(filepath.Join(cdx, "config.toml"), "model = \"x\"\n")
	s.write(filepath.Join(cdx, "auth.json"), "secret")
	s.write(filepath.Join(cdx, "history.jsonl"), "history")

	s.cli("create", "copilot-work", "--copy-config").ok(t)
	w := filepath.Join(s.idir, "copilot-work")
	mustExist(t, filepath.Join(w, "copilot-instructions.md"))
	mustExist(t, filepath.Join(w, "agents", "a.agent.md"))
	for _, secret := range []string{"config.json", "mcp-config.json", "providers.json", "session-store.db"} {
		mustNotExist(t, filepath.Join(w, secret))
	}
	settings := s.read(filepath.Join(w, "settings.json"))
	contains(t, settings, `"model":"x"`)
	contains(t, settings, `"echo copilot-work"`)
	contains(t, settings, `"GitHub Copilot CLI instance: copilot-work"`)

	s.cli("create", "codex-work", "--copy-config").ok(t)
	w = filepath.Join(s.idir, "codex-work")
	mustExist(t, filepath.Join(w, "AGENTS.md"))
	mustExist(t, filepath.Join(w, "config.toml"))
	mustNotExist(t, filepath.Join(w, "auth.json"))
	mustNotExist(t, filepath.Join(w, "history.jsonl"))
	mustNotExist(t, filepath.Join(w, "settings.json")) // Codex has no name badge.
}

func TestCopilotAccount(t *testing.T) {
	s := newSandbox(t)
	contains(t, s.cli("create", "copilot-work").ok(t).out, "Until you run /login in it")
	s.cli("create", "copilot-home").ok(t)
	config := func(name, host, login string) {
		s.write(filepath.Join(s.idir, name, "config.json"), "// This file is managed automatically.\n"+
			`{"loggedInUsers":[{"host":"https://github.com","login":"other"}],"lastLoggedInUser":{"host":"`+host+`","login":"`+login+`"},`+
			`"copilotTokens":{"https://github.com:octocat":"gho_secret"}}`)
	}
	rep := s.doctor()
	contains(t, rep.find(t, "info", "No login of its own yet: copilot-home, copilot-work"), "/login")

	config("copilot-work", "https://github.com", "octocat")
	config("copilot-home", "https://github.com", "Octocat")
	r := s.cli("ls").ok(t)
	contains(t, r.out, "octocat")
	notContains(t, r.out+s.cli("inspect", "copilot-work", "--json").ok(t).out, "gho_secret")
	contains(t, s.doctor().find(t, "warn", "same account (octocat)"), "copilot-home and copilot-work")

	// The same user name on another GitHub host is another account.
	config("copilot-home", "https://acme.ghe.com", "octocat")
	if rep := s.doctor(); rep.count("warn") != 0 {
		t.Fatalf("warnings: %+v", rep.Checks)
	}
	contains(t, s.cli("inspect", "copilot-home").ok(t).out, "octocat (acme.ghe.com)")
}

func TestCodexAccount(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "codex-work").ok(t)
	contains(t, s.cli("inspect", "codex-work").ok(t).out, "not logged in")
	s.write(filepath.Join(s.idir, "codex-work", "auth.json"), `{"tokens":{"id_token":"secret"}}`)
	s.write(filepath.Join(s.idir, "codex-work", "history.jsonl"), "{}\n")
	out := s.cli("ls").ok(t).out
	contains(t, out, "(logged in)")
	contains(t, out, time.Now().Format("2006-01-02"))
	contains(t, s.cli("inspect", "codex-work", "--json").ok(t).out, `"loggedIn": true`)
}

func TestDoctorLoginVariables(t *testing.T) {
	s := newSandbox(t)
	s.env["GH_TOKEN"] = "gho_secret"
	if rep := s.doctor(); rep.count("warn") != 0 {
		t.Fatalf("GH_TOKEN matters only with Copilot instances: %+v", rep.Checks)
	}
	s.cli("create", "copilot-work").ok(t)
	s.doctor().find(t, "warn", "GH_TOKEN is set")
	notContains(t, s.cli("doctor").ok(t).out, "gho_secret")
}

func TestDoctorOneAIMissing(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "copilot-work").ok(t)
	only := filepath.Join(s.home, "only")
	if err := os.MkdirAll(only, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Link(filepath.Join(fakeBin, exe("claude")), filepath.Join(only, exe("claude"))); err != nil {
		t.Skip("no hard links here")
	}
	s.path[0] = only
	rep := s.doctor()
	if rep.OK {
		t.Fatal("copilot-work cannot start, but doctor passed")
	}
	rep.find(t, "fail", "GitHub Copilot CLI ('copilot') is not on PATH")
	rep.find(t, "info", "OpenAI Codex CLI ('codex') is not installed") // No instance needs it.
	contains(t, s.cli("run", "copilot-work").fails(t).err, "copilot is not on PATH")
	// An AI that is neither installed nor used is not listed.
	notContains(t, s.cli("ls").ok(t).out, "codex")
}

// ---- sessions ---------------------------------------------------------------------

const (
	sessionA = "aaaa1111-0000-4000-8000-000000000001"
	sessionB = "aaaa2222-0000-4000-8000-000000000002"
)

// writeSession writes a transcript, as Claude Code would, into configDir for a
// session that ran in cwd.
func (s *sandbox) writeSession(configDir, id, cwd, prompt, reply, title string) string {
	s.t.Helper()
	q := func(v string) string { b, _ := json.Marshal(v); return string(b) }
	lines := []string{
		`{"type":"user","isSidechain":false,"message":{"role":"user","content":` + q(prompt) + `},"timestamp":"2026-12-15T10:00:00.000Z","cwd":` + q(cwd) + `,"sessionId":"` + id + `"}`,
		`{"type":"assistant","isSidechain":false,"message":{"id":"m1","role":"assistant","content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"ls"}}]},"timestamp":"2026-12-15T10:00:01.000Z"}`,
		`{"type":"user","isSidechain":false,"message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t1","content":"file.txt"}]},"timestamp":"2026-12-15T10:00:02.000Z"}`,
		`{"type":"assistant","isSidechain":false,"message":{"id":"m2","role":"assistant","content":[{"type":"text","text":` + q(reply) + `}]},"timestamp":"2026-12-15T10:00:03.000Z"}`,
	}
	if title != "" {
		lines = append(lines, `{"type":"ai-title","aiTitle":`+q(title)+`,"sessionId":"`+id+`"}`)
	}
	p := filepath.Join(configDir, "projects", "folder-"+id[:8], id+".jsonl")
	s.write(p, strings.Join(lines, "\n")+"\n")
	return p
}

func TestSessionsList(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	project := filepath.Join(s.home, "project")
	s.write(filepath.Join(project, "README"), "x")
	s.writeSession(filepath.Join(s.idir, "claude-work"), sessionA, project, "Set up docker", "Docker is ready.", "Docker setup")
	s.writeSession(filepath.Join(s.home, ".claude"), sessionB, s.home, "Plan the trip", "Here is a plan.", "")

	out := s.cli("sessions").ok(t).out
	contains(t, out, "aaaa1111")
	contains(t, out, "Docker setup")
	contains(t, out, "aaaa2222")
	contains(t, out, "Plan the trip") // no title: the first prompt
	contains(t, out, "~"+string(filepath.Separator)+"project")

	out = s.cli("sessions", "ls", "claude-work").ok(t).out
	contains(t, out, "Docker setup")
	notContains(t, out, "Plan the trip")

	out = s.cli("sessions", "-s", "DOCKER").ok(t).out
	contains(t, out, "Docker setup")
	contains(t, out, "2 matches")
	notContains(t, out, "Plan the trip")
	contains(t, s.cli("sessions", "-s", "file.txt").ok(t).out, "No sessions found") // tool output is not searched

	contains(t, s.cli("sessions", "--project", project).ok(t).out, "Docker setup")
	notContains(t, s.cli("sessions", "--project", project).ok(t).out, "Plan the trip")

	var list []map[string]any
	if err := json.Unmarshal([]byte(s.cli("sessions", "--json", "-n", "1").ok(t).out), &list); err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 {
		t.Fatalf("sessions --json -n 1 = %v", list)
	}
	if err := json.Unmarshal([]byte(s.cli("sessions", "claude-work", "--json").ok(t).out), &list); err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0]["id"] != sessionA || list[0]["instance"] != "claude-work" || list[0]["tool"] != "claude" || list[0]["cwd"] != project || list[0]["live"] != false {
		t.Fatalf("sessions work --json = %v", list)
	}

	s.cli("sessions", "nope").fails(t)
	contains(t, s.cli("sessions", "--json").ok(t).out, sessionB)
}

func TestSessionsOfRemovedInstance(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-old").ok(t)
	s.writeSession(filepath.Join(s.idir, "claude-old"), sessionA, s.home, "Old work", "Done.", "")
	s.cli("rm", "claude-old").ok(t)
	notContains(t, s.cli("sessions").ok(t).out, "Old work")
	contains(t, s.cli("sessions", "-a").ok(t).out, "Old work")
	contains(t, s.cli("sessions", "claude-old").ok(t).out, "Old work")
	contains(t, s.cli("sessions", "resume", "claude-old", "aaaa1111").fails(t).err, "was removed")
}

func TestSessionsShow(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.writeSession(filepath.Join(s.idir, "claude-work"), sessionA, s.home, "Set up docker", "Docker is ready.", "Docker setup")
	s.writeSession(filepath.Join(s.idir, "claude-work"), sessionB, s.home, "Other", "Other reply.", "")

	out := s.cli("sessions", "show", "claude-work", "aaaa1111").ok(t).out
	contains(t, out, "Session:   "+sessionA)
	contains(t, out, "Title:     Docker setup")
	contains(t, out, "Set up docker")
	contains(t, out, "Docker is ready.")
	notContains(t, out, "> Bash")
	contains(t, s.cli("sessions", "show", "claude-work", sessionA, "--tools").ok(t).out, "> Bash: ls")

	var j struct {
		Session map[string]any `json:"session"`
		Entries []struct {
			Kind string `json:"kind"`
			Text string `json:"text"`
			Tool string `json:"tool"`
		} `json:"entries"`
	}
	if err := json.Unmarshal([]byte(s.cli("sessions", "show", "claude-work", "AAAA1111", "--json").ok(t).out), &j); err != nil {
		t.Fatal(err)
	}
	if j.Session["id"] != sessionA || len(j.Entries) != 4 || j.Entries[0].Kind != "prompt" || j.Entries[1].Tool != "Bash" || j.Entries[3].Kind != "reply" {
		t.Fatalf("show --json = %+v", j)
	}

	contains(t, s.cli("sessions", "show", "claude-work", "aaaa").fails(t).err, "matches 2 sessions")
	contains(t, s.cli("sessions", "show", "claude-work", "bbbb").fails(t).err, "no session 'bbbb'")
	contains(t, s.cli("sessions", "show", "claude-work", "../x").fails(t).err, "invalid session id")
	s.cli("sessions", "show", "claude-work").fails(t)
}

func TestSessionsResume(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	project := filepath.Join(s.home, "project")
	s.write(filepath.Join(project, "README"), "x")
	s.writeSession(filepath.Join(s.idir, "claude-work"), sessionA, project, "Set up docker", "Ready.", "")

	out := s.cli("sessions", "resume", "claude-work", "aaaa1111").ok(t).out
	contains(t, out, "CLAUDE_CONFIG_DIR="+filepath.Join(s.idir, "claude-work"))
	contains(t, out, "AI_INSTANCE=claude-work")
	contains(t, out, "ARGS=--resume "+sessionA+"\n")
	contains(t, out, "PWD="+project)

	out = s.cli("sessions", "resume", "claude-work", "aaaa1111", "--fork", "--", "--model", "opus").ok(t).out
	contains(t, out, "ARGS=--resume "+sessionA+" --fork-session --model opus")

	s.writeSession(filepath.Join(s.home, ".claude"), sessionB, project, "Main work", "Ok.", "")
	out = s.cli("sessions", "resume", "claude", "aaaa2222").ok(t).out
	contains(t, out, "CLAUDE_CONFIG_DIR=<unset>")
	contains(t, out, "ARGS=--resume "+sessionB)

	s.env["FAKE_AI_EXIT"] = "4"
	if r := s.cli("sessions", "resume", "claude-work", "aaaa1111"); r.code != 4 {
		t.Fatalf("exit code %d, want 4", r.code)
	}
	delete(s.env, "FAKE_AI_EXIT")

	if err := os.RemoveAll(project); err != nil {
		t.Fatal(err)
	}
	contains(t, s.cli("sessions", "resume", "claude-work", "aaaa1111").fails(t).err, "no longer exists")
}

func TestSessionsRemove(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	cfg := filepath.Join(s.idir, "claude-work")
	a := s.writeSession(cfg, sessionA, s.home, "First", "Ok.", "")
	b := s.writeSession(cfg, sessionB, s.home, "Second", "Ok.", "")
	history := filepath.Join(cfg, "file-history", sessionA, "x@v1")
	s.write(history, "x")

	r := s.cliInput("no\n", "sessions", "rm", "claude-work", "aaaa1111")
	r.fails(t)
	contains(t, r.out, "Type yes to confirm")
	mustExist(t, a)

	out := s.cliInput("yes\n", "sessions", "rm", "claude-work", "aaaa1111").ok(t).out
	contains(t, out, "Deleted session aaaa1111")
	mustNotExist(t, a)
	mustNotExist(t, filepath.Dir(history))
	mustExist(t, b)

	contains(t, s.cli("sessions", "rm", "claude-work", sessionB, "-y").ok(t).out, "Deleted session aaaa2222")
	mustNotExist(t, b)
	s.cli("sessions", "rm", "claude-work").fails(t)
}

func TestSessionsRemoveRefusesOpenSession(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	cfg := filepath.Join(s.idir, "claude-work")
	a := s.writeSession(cfg, sessionA, s.home, "First", "Ok.", "")
	// This test process stands in for the Claude Code that has it open.
	s.write(filepath.Join(cfg, "sessions", "1.json"), fmt.Sprintf(`{"pid":%d,"sessionId":"%s"}`, os.Getpid(), sessionA))
	contains(t, s.cli("sessions", "claude-work").ok(t).out, "(open)")
	contains(t, s.cli("sessions", "rm", "claude-work", "aaaa1111", "-y").fails(t).err, "open in a running Claude Code")
	mustExist(t, a)
}

func TestSessionsOfCopilotAndCodex(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "copilot-work").ok(t)
	s.cli("create", "codex-work").ok(t)
	project := filepath.Join(s.home, "project")
	s.write(filepath.Join(project, "README"), "x")
	q := func(v string) string { b, _ := json.Marshal(v); return string(b) }

	cop := filepath.Join(s.idir, "copilot-work", "session-state", sessionA)
	s.write(filepath.Join(cop, "events.jsonl"),
		`{"type":"user.message","data":{"content":"Add an RSS feed"},"timestamp":"2026-09-23T14:35:14.000Z"}`+"\n"+
			`{"type":"assistant.message","data":{"content":"Done."},"timestamp":"2026-09-23T14:35:19.000Z"}`+"\n")
	s.write(filepath.Join(cop, "workspace.yaml"), "id: "+sessionA+"\ncwd: "+q(project)+"\nname: RSS feed\n")

	codexFile := filepath.Join(s.idir, "codex-work", "sessions", "2026", "10", "01", "rollout-2026-10-01T10-00-00-"+sessionB+".jsonl")
	s.write(codexFile,
		`{"timestamp":"2026-10-01T10:00:00Z","type":"session_meta","payload":{"id":"`+sessionB+`","cwd":`+q(project)+`}}`+"\n"+
			`{"timestamp":"2026-10-01T10:00:01Z","type":"event_msg","payload":{"type":"user_message","message":"Fix the tests"}}`+"\n"+
			`{"timestamp":"2026-10-01T10:00:02Z","type":"event_msg","payload":{"type":"agent_message","message":"Fixed."}}`+"\n")

	out := s.cli("sessions").ok(t).out
	contains(t, out, "copilot-work")
	contains(t, out, "RSS feed")
	contains(t, out, "codex-work")
	contains(t, out, "Fix the tests")
	contains(t, s.cli("sessions", "show", "copilot-work", "aaaa1111").ok(t).out, "Done.")
	contains(t, s.cli("sessions", "show", "codex-work", "aaaa2222").ok(t).out, "Fixed.")
	contains(t, s.cli("sessions", "-s", "rss").ok(t).out, "1 match")

	out = s.cli("sessions", "resume", "copilot-work", "aaaa1111").ok(t).out
	contains(t, out, "PROGRAM=copilot")
	contains(t, out, "COPILOT_HOME="+filepath.Join(s.idir, "copilot-work"))
	contains(t, out, "ARGS=--resume="+sessionA)
	contains(t, out, "PWD="+project)
	contains(t, s.cli("sessions", "resume", "copilot-work", "aaaa1111", "--fork").fails(t).err, "cannot fork")

	out = s.cli("sessions", "resume", "codex-work", "aaaa2222").ok(t).out
	contains(t, out, "PROGRAM=codex")
	contains(t, out, "ARGS=resume "+sessionB)

	s.cli("sessions", "rm", "copilot-work", "aaaa1111", "-y").ok(t)
	mustNotExist(t, cop)
	s.cli("sessions", "rm", "codex-work", "aaaa2222", "-y").ok(t)
	mustNotExist(t, codexFile)
}

// ---- hi -------------------------------------------------------------------------

func TestHi(t *testing.T) {
	const plan = `{"loggedIn": true, "authMethod": "claude.ai"}`
	usage := func(limit string) string {
		return `{"type":"assistant","usage_report":{"rate_limits":{"limits":[` + limit + `]}}}`
	}
	tomorrow := time.Now().Add(24 * time.Hour).Format(time.RFC3339)
	running := usage(`{"kind":"session","percent":40,"resets_at":"` + tomorrow + `"}`)
	idle := usage(`{"kind":"session","percent":0,"resets_at":null}`)
	weekOnly := usage(`{"kind":"weekly_all","percent":0,"resets_at":null}`)

	for name, c := range map[string]struct {
		login, usage, exit string
		args               []string
		want               string
		sent               string
		code               int
	}{
		"idle":            {login: plan, usage: idle, want: "started", sent: "hi"},
		"over":            {login: plan, usage: usage(`{"kind":"session","percent":90,"resets_at":"2020-01-01T00:00:00Z"}`), want: "started", sent: "hi"},
		"own message":     {login: plan, usage: idle, args: []string{"-m", "good & %PATH%  day"}, want: "started", sent: "good & %PATH% day"},
		"running":         {login: plan, usage: running, want: "already running, resets at"},
		"running, forced": {login: plan, usage: running, args: []string{"--force"}, want: "already running"},
		"unknown":         {login: plan, usage: weekOnly, want: "not sent", code: 1},
		"no answer":       {login: plan, usage: "Error: offline", want: "not sent", code: 1},
		"unknown, forced": {login: plan, usage: weekOnly, args: []string{"--force"}, want: "started", sent: "hi"},
		"API key":         {login: `{"loggedIn": true, "authMethod": "api_key"}`, usage: idle, args: []string{"--force"}, want: "skipped: uses another login (api_key)", code: 1},
		"logged out":      {login: `{"loggedIn": false}`, usage: idle, want: "skipped: not logged in", code: 1},
		"refused":         {login: plan, usage: idle, exit: "1", want: "failed: the answer", sent: "hi", code: 1},
	} {
		t.Run(name, func(t *testing.T) {
			s := newSandbox(t)
			s.cli("create", "claude-work").ok(t)
			s.write(filepath.Join(s.idir, "claude-work", ".claude.json"), "{}")
			log := filepath.Join(s.home, "hi.log")
			s.env["FAKE_HI_LOG"], s.env["FAKE_LOGIN"], s.env["FAKE_USAGE"], s.env["FAKE_HI_EXIT"] = log, c.login, c.usage, c.exit

			r := s.cli(append([]string{"hi", "claude-work"}, c.args...)...)
			if r.code != c.code {
				t.Fatalf("exit code %d, want %d\n%s%s", r.code, c.code, r.out, r.err)
			}
			contains(t, r.out, c.want)
			calls := s.read(log)
			contains(t, calls, filepath.Join(s.idir, "claude-work")+"|auth status --json|")
			if c.sent == "" {
				notContains(t, calls, "haiku")
			} else {
				// Through stdin only, so no shell or cmd.exe can change it.
				contains(t, calls, "--model haiku --effort low")
				contains(t, calls, "|"+c.sent+"\n")
			}
		})
	}
}

func TestHiNames(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "codex-work").ok(t)
	s.env["FAKE_HI_LOG"] = filepath.Join(s.home, "hi.log")
	s.env["FAKE_LOGIN"] = `{"loggedIn": true, "authMethod": "claude.ai"}`
	s.env["FAKE_USAGE"] = `{"usage_report":{"rate_limits":{"limits":[{"kind":"session","percent":0}]}}}`

	// Never used: claude is not even run, so the instance does not look used.
	out := s.cli("hi", "--all").ok(t).out
	contains(t, out, "skipped: never used")
	mustNotExist(t, s.env["FAKE_HI_LOG"])

	s.write(filepath.Join(s.home, ".claude.json"), "{}")
	out = s.cli("hi", "--all").ok(t).out
	contains(t, out, "started")
	contains(t, out, "skipped: never used")
	notContains(t, out, "codex")
	contains(t, s.cli("hi", "codex-work").fails(t).err, "only Claude plans")
	contains(t, s.cli("hi", "copilot").fails(t).err, "only Claude plans")
	contains(t, s.cli("hi").fails(t).err, "missing instance name")
	contains(t, s.cli("hi", "claude-work", "--all").fails(t).err, "not both")
	contains(t, s.cli("hi", "claude-nope").fails(t).err, "no instance named")
	contains(t, s.cli("hi", "claude", "-m", "/usage").fails(t).err, "cannot start with '/'")
	contains(t, s.cli("hi", "claude", "-m", " ").fails(t).err, "empty")
}

// ---- sync ------------------------------------------------------------------------------------

type syncReport struct {
	From  string `json:"from"`
	To    string `json:"to"`
	Items []struct {
		Path  string `json:"path"`
		State string `json:"state"`
	} `json:"items"`
}

func (s *sandbox) syncPlan(from, to string) map[string]string {
	s.t.Helper()
	r := s.cli("sync", from, to, "--json").ok(s.t)
	var rep syncReport
	if err := json.Unmarshal([]byte(r.out), &rep); err != nil {
		s.t.Fatalf("sync --json: %v\n%s", err, r.out)
	}
	out := map[string]string{}
	for _, i := range rep.Items {
		out[i.Path] = i.State
	}
	return out
}

func TestSyncComparesAndCopies(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work", "--no-share").ok(t)
	s.cli("create", "claude-home", "--no-share").ok(t)
	w, h := filepath.Join(s.idir, "claude-work"), filepath.Join(s.idir, "claude-home")
	s.write(filepath.Join(w, "skills", "review", "SKILL.md"), "review")
	s.write(filepath.Join(w, "agents", "a.md"), "agent a")
	s.write(filepath.Join(h, "agents", "a.md"), "agent a, older")
	s.write(filepath.Join(h, "agents", "mine.md"), "only at home")
	s.write(filepath.Join(w, ".credentials.json"), "secret")
	s.write(filepath.Join(w, "history.jsonl"), "history")

	// Each has its own badge: their settings are still the same.
	got := s.syncPlan("claude-work", "claude-home")
	want := map[string]string{"settings.json": "same", "skills/review": "missing", "agents/a.md": "different", "agents/mine.md": "extra"}
	if len(got) != len(want) {
		t.Fatalf("plan = %v, want %v", got, want)
	}
	for k, v := range want {
		if got[k] != v {
			t.Fatalf("plan = %v, want %v", got, want)
		}
	}
	out := s.cli("sync", "claude-work", "claude-home").ok(t).out
	contains(t, out, "missing    skills/review")
	contains(t, out, "ai-instances sync claude-work claude-home agents/a.md skills/review")

	contains(t, s.cli("sync", "claude-work", "claude-home", "skills/review").ok(t).out, "Copied from claude-work to claude-home: skills/review")
	if s.read(filepath.Join(h, "skills", "review", "SKILL.md")) != "review" {
		t.Fatal("skill not copied")
	}
	if s.read(filepath.Join(h, "agents", "a.md")) != "agent a, older" {
		t.Fatal("copied what was not asked for")
	}

	s.cli("sync", "claude-work", "claude-home", "--all").ok(t)
	if s.read(filepath.Join(h, "agents", "a.md")) != "agent a" {
		t.Fatal("--all did not copy agents/a.md")
	}
	mustExist(t, filepath.Join(h, "agents", "mine.md")) // extra: left alone
	mustNotExist(t, filepath.Join(h, ".credentials.json"))
	mustNotExist(t, filepath.Join(h, "history.jsonl"))
	contains(t, s.cli("sync", "claude-work", "claude-home", "--all").ok(t).out, "Nothing to copy")

	// A copied folder replaces the old one, it does not merge into it.
	s.write(filepath.Join(h, "skills", "review", "old.md"), "old")
	s.write(filepath.Join(w, "skills", "review", "SKILL.md"), "review v2")
	s.cli("sync", "claude-work", "claude-home", "skills/review").ok(t)
	mustNotExist(t, filepath.Join(h, "skills", "review", "old.md"))
}

func TestSyncKeepsBadgeAndShare(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "claude-home", "--no-share").ok(t)
	w, h := filepath.Join(s.idir, "claude-work"), filepath.Join(s.idir, "claude-home")
	s.write(filepath.Join(w, "settings.json"), "{\n  \"statusLine\": { \"type\": \"command\", \"command\": \"echo claude-work\" },\n  \"model\": \"opus\"\n}\n")
	s.write(filepath.Join(w, "CLAUDE.md"), "@~/.claude/CLAUDE.md\n\n# Rules\n")

	s.cli("sync", "claude-work", "claude-home", "--all").ok(t)
	settings := s.read(filepath.Join(h, "settings.json"))
	contains(t, settings, `"model": "opus"`)
	contains(t, settings, `"echo claude-home"`)
	notContains(t, settings, `"echo claude-work"`)
	// claude-home did not load the original's instructions, and still does not.
	if got := s.read(filepath.Join(h, "CLAUDE.md")); got != "# Rules\n" {
		t.Fatalf("CLAUDE.md = %q", got)
	}
	if got := s.syncPlan("claude-work", "claude-home"); got["CLAUDE.md"] != "same" || got["settings.json"] != "same" {
		t.Fatalf("plan after sync = %v", got)
	}

	// From the original, into an instance that loads it: CLAUDE.md is left out.
	s.write(filepath.Join(s.home, ".claude", "CLAUDE.md"), "be brief")
	if _, ok := s.syncPlan("claude", "claude-work")["CLAUDE.md"]; ok {
		t.Fatal("offers to copy the CLAUDE.md that claude-work loads already")
	}
	contains(t, s.syncPlan("claude", "claude-home")["CLAUDE.md"], "different")
}

func TestSyncRefuses(t *testing.T) {
	s := newSandbox(t)
	s.write(filepath.Join(s.home, ".claude", "CLAUDE.md"), "be brief")
	s.cli("create", "claude-work").ok(t)
	s.cli("create", "copilot-work").ok(t)
	contains(t, s.cli("sync", "claude-work", "claude").fails(t).err, "your original")
	contains(t, s.cli("sync", "claude-work", "copilot-work").fails(t).err, "same AI")
	contains(t, s.cli("sync", "claude-work", "claude-work").fails(t).err, "both the source and the target")
	contains(t, s.cli("sync", "claude-work", "claude-nope").fails(t).err, "no instance named")
	contains(t, s.cli("sync", "claude", "claude-work", ".credentials.json").fails(t).err, "not something sync can copy")
	contains(t, s.cli("sync", "claude", "claude-work", "../x").fails(t).err, "not something sync can copy")
	contains(t, s.cli("sync", "claude", "claude-work", "skills/a", "--all").fails(t).err, "not both")
	s.cli("sync", "claude-work").fails(t)
}

func TestSyncDoesNotWriteThroughLinks(t *testing.T) {
	s := newSandbox(t)
	s.cli("create", "claude-work").ok(t)
	shared := filepath.Join(s.home, ".claude", "skills")
	s.write(filepath.Join(shared, "kept", "SKILL.md"), "the original's")
	if err := os.Symlink(shared, filepath.Join(s.idir, "claude-work", "skills")); err != nil {
		t.Skip("no symlinks here:", err)
	}
	s.cli("create", "claude-src").ok(t)
	s.write(filepath.Join(s.idir, "claude-src", "skills", "kept", "SKILL.md"), "other")
	contains(t, s.cli("sync", "claude-src", "claude-work", "skills/kept").fails(t).err, "sync does not write there")
	if s.read(filepath.Join(shared, "kept", "SKILL.md")) != "the original's" {
		t.Fatal("sync wrote into the original's skills")
	}
}
