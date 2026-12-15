package filesystem

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

func writeTestFile(t *testing.T, path, text string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func kinds(entries []domain.Entry) string {
	var out []string
	for _, e := range entries {
		out = append(out, string(e.Kind)+":"+e.Text)
	}
	return strings.Join(out, "\n")
}

// ---- Copilot -----------------------------------------------------------------------

// copilotEventsFile is a small session in the format Copilot CLI writes.
var copilotEventsFile = strings.Join([]string{
	`{"type":"session.start","data":{"sessionId":"` + testID + `","startTime":"2026-09-23T14:35:09.220Z","context":{"cwd":"/work/site","branch":"main"}},"timestamp":"2026-09-23T14:35:09.300Z"}`,
	`{"type":"hook.start","data":{"input":{"prompt":"` + strings.Repeat("x", 300000) + `"}},"timestamp":"2026-09-23T14:35:10.000Z"}`,
	`{"type":"user.message","data":{"content":"Add an RSS feed","transformedContent":"<current_datetime>now</current_datetime> Add an RSS feed"},"timestamp":"2026-09-23T14:35:14.000Z"}`,
	`{"type":"assistant.message","data":{"messageId":"m1","content":"","reasoningText":"Look at the icons.","toolRequests":[{"toolCallId":"c1","name":"view","arguments":{"path":"/work/site/index.php"}}]},"timestamp":"2026-09-23T14:35:15.000Z"}`,
	`{"type":"tool.execution_complete","data":{"toolCallId":"c1","success":true,"result":{"content":"<?php echo 1;"}},"timestamp":"2026-09-23T14:35:16.000Z"}`,
	`{"type":"assistant.message","data":{"messageId":"m2","content":"","toolRequests":[{"toolCallId":"c2","name":"view","arguments":{"path":"/nope"}}]},"timestamp":"2026-09-23T14:35:17.000Z"}`,
	`{"type":"tool.execution_complete","data":{"toolCallId":"c2","success":false,"error":{"message":"not found"}},"timestamp":"2026-09-23T14:35:18.000Z"}`,
	`{"type":"assistant.message","data":{"messageId":"m3","content":"Added the RSS icon."},"timestamp":"2026-09-23T14:35:19.000Z"}`,
	`{"type":"user.message","data":{"content":"/model"},"timestamp":"2026-09-23T14:36:00.000Z"}`,
	`{"type":"abort","data":{"reason":"user_initiated"},"timestamp":"2026-09-23T14:36:01.000Z"}`,
	`{"type":"user.message","data":{"content":"Thanks"},"timestamp":"2026-09-23T14:37:00.000Z"}`,
}, "\n") + "\n"

const copilotWorkspace = "id: " + testID + "\ncwd: /work/site\nbranch: main\nname: 'Add an RSS feed, it''s quick'\nuser_named: false\ncreated_at: 2026-09-23T14:35:09.393Z\n"

func TestCopilotSessions(t *testing.T) {
	dir := t.TempDir()
	sdir := filepath.Join(dir, "session-state", testID)
	writeTestFile(t, filepath.Join(sdir, "events.jsonl"), copilotEventsFile)
	writeTestFile(t, filepath.Join(sdir, "workspace.yaml"), copilotWorkspace)
	writeTestFile(t, filepath.Join(sdir, "checkpoints", "1"), "x")
	// A session that never got a prompt has no events: it is not listed.
	writeTestFile(t, filepath.Join(dir, "session-state", "11111111-2222-3333-4444-555555555555", "workspace.yaml"), "id: x\n")

	list, err := Sessions{}.List(copilot, dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 {
		t.Fatalf("list = %+v", list)
	}
	s := list[0]
	if s.ID != testID || s.Cwd != "/work/site" || s.GitBranch != "main" || s.Title != "Add an RSS feed, it's quick" ||
		s.FirstPrompt != "Add an RSS feed" || s.LastPrompt != "Thanks" || s.Started.IsZero() || s.Live {
		t.Fatalf("session = %+v", s)
	}

	entries, err := Sessions{}.Read(copilot, s.File, 0)
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Join([]string{
		"prompt:Add an RSS feed",
		"thinking:Look at the icons.",
		"tool-call:/work/site/index.php",
		"tool-result:<?php echo 1;",
		"tool-call:/nope",
		"tool-result:not found",
		"reply:Added the RSS icon.",
		"command:/model",
		"notice:Interrupted",
		"prompt:Thanks",
	}, "\n")
	if got := kinds(entries); got != want {
		t.Fatalf("entries:\n%s\nwant:\n%s", got, want)
	}
	if entries[3].Tool != "view" || entries[3].IsError || !entries[5].IsError {
		t.Fatalf("tool results = %+v / %+v", entries[3], entries[5])
	}

	if hit, _ := (Sessions{}).Search(copilot, s.File, "rss"); hit.Matches != 2 {
		t.Fatalf("search = %+v", hit)
	}

	deleted, err := Sessions{}.Delete(copilot, dir, s)
	if err != nil || len(deleted) != 1 || deleted[0] != sdir {
		t.Fatalf("delete = %v, %v", deleted, err)
	}
	if _, err := os.Stat(sdir); err == nil {
		t.Fatal("session folder still there")
	}
	if _, err := (Sessions{}).Delete(copilot, dir, domain.Session{ID: testID, File: filepath.Join(dir, "events.jsonl")}); err == nil {
		t.Fatal("deleted outside session-state")
	}
}

func TestCopilotLive(t *testing.T) {
	dir := t.TempDir()
	writeTestFile(t, filepath.Join(dir, "inuse.999999999.lock"), "")
	if copilotLive(dir) {
		t.Fatal("a lock of a process that is gone counts as open")
	}
	writeTestFile(t, filepath.Join(dir, "inuse."+strconv.Itoa(os.Getpid())+".lock"), "")
	if !copilotLive(dir) {
		t.Fatal("a lock of a running process does not count as open")
	}
}

func TestYAMLScalar(t *testing.T) {
	for in, want := range map[string]string{`plain`: "plain", `'it''s'`: "it's", `"a \"b\""`: `a "b"`, `''`: ""} {
		if got := yamlScalar(in); got != want {
			t.Errorf("yamlScalar(%q) = %q, want %q", in, got, want)
		}
	}
}

// ---- Codex -------------------------------------------------------------------------

const codexID = "0199a213-81c0-7800-8aa1-bbab2a035a53"

var codexRollout = strings.Join([]string{
	`{"timestamp":"2026-10-01T10:00:00.000Z","type":"session_meta","payload":{"id":"` + codexID + `","timestamp":"2026-10-01T10:00:00.000Z","cwd":"/work/api","git":{"branch":"dev"}}}`,
	`{"timestamp":"2026-10-01T10:00:00.100Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"<environment_context>cwd</environment_context>"}]}}`,
	`{"timestamp":"2026-10-01T10:00:01.000Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Fix the tests"}]}}`,
	`{"timestamp":"2026-10-01T10:00:01.000Z","type":"event_msg","payload":{"type":"user_message","message":"Fix the tests"}}`,
	`{"timestamp":"2026-10-01T10:00:02.000Z","type":"event_msg","payload":{"type":"agent_reasoning","text":"Run them first."}}`,
	`{"timestamp":"2026-10-01T10:00:03.000Z","type":"response_item","payload":{"type":"function_call","name":"shell","arguments":"{\"command\":[\"bash\",\"-lc\",\"go test ./...\"]}","call_id":"call_1"}}`,
	`{"timestamp":"2026-10-01T10:00:04.000Z","type":"response_item","payload":{"type":"function_call_output","call_id":"call_1","output":"{\"output\":\"ok\",\"metadata\":{\"exit_code\":0}}"}}`,
	`{"timestamp":"2026-10-01T10:00:05.000Z","type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"The tests pass."}]}}`,
	`{"timestamp":"2026-10-01T10:00:05.000Z","type":"event_msg","payload":{"type":"agent_message","message":"The tests pass."}}`,
	`{"timestamp":"2026-10-01T10:00:06.000Z","type":"event_msg","payload":{"type":"token_count","info":null}}`,
	`{"timestamp":"2026-10-01T10:01:00.000Z","type":"event_msg","payload":{"type":"user_message","message":"Commit it"}}`,
}, "\n") + "\n"

func TestCodexSessions(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "sessions", "2026", "10", "01", "rollout-2026-10-01T10-00-00-"+codexID+".jsonl")
	writeTestFile(t, file, codexRollout)
	writeTestFile(t, filepath.Join(dir, "sessions", "2026", "10", "01", "notes.jsonl"), codexRollout)

	list, err := Sessions{}.List(codex, dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 {
		t.Fatalf("list = %+v", list)
	}
	s := list[0]
	if s.ID != codexID || s.File != file || s.Cwd != "/work/api" || s.GitBranch != "dev" || s.Title != "Fix the tests" ||
		s.LastPrompt != "Commit it" || s.Started.IsZero() {
		t.Fatalf("session = %+v", s)
	}

	entries, err := Sessions{}.Read(codex, file, 0)
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Join([]string{
		"prompt:Fix the tests",
		"thinking:Run them first.",
		"tool-call:bash -lc go test ./...",
		"tool-result:ok",
		"reply:The tests pass.",
		"prompt:Commit it",
	}, "\n")
	if got := kinds(entries); got != want {
		t.Fatalf("entries:\n%s\nwant:\n%s", got, want)
	}
	if entries[3].Tool != "shell" {
		t.Fatalf("tool result = %+v", entries[3])
	}

	if empty, err := (Sessions{}).List(codex, filepath.Join(dir, "missing")); err != nil || len(empty) != 0 {
		t.Fatalf("missing folder: %v %v", empty, err)
	}

	deleted, err := Sessions{}.Delete(codex, dir, s)
	if err != nil || len(deleted) != 1 || deleted[0] != file {
		t.Fatalf("delete = %v, %v", deleted, err)
	}
}

// Rollouts from before Codex kept what the interface showed hold only the
// model's messages.
func TestCodexOldRollout(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "sessions", "rollout-x-"+codexID+".jsonl")
	writeTestFile(t, file, strings.Join([]string{
		`{"timestamp":"2025-05-01T10:00:00Z","type":"session_meta","payload":{"id":"` + codexID + `","cwd":"/a"}}`,
		`{"timestamp":"2025-05-01T10:00:01Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"# AGENTS.md instructions"}]}}`,
		`{"timestamp":"2025-05-01T10:00:02Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Hello"}]}}`,
		`{"timestamp":"2025-05-01T10:00:03Z","type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Hi"}]}}`,
	}, "\n")+"\n")
	list, _ := Sessions{}.List(codex, dir)
	if len(list) != 1 || list[0].Title != "Hello" {
		t.Fatalf("list = %+v", list)
	}
	entries, _ := Sessions{}.Read(codex, file, 0)
	if got := kinds(entries); got != "prompt:Hello\nreply:Hi" {
		t.Fatalf("entries = %s", got)
	}
}

func TestResumeArgs(t *testing.T) {
	if got, ok := claude.ResumeArgs("x", true); !ok || strings.Join(got, " ") != "--resume x --fork-session" {
		t.Fatalf("claude = %v", got)
	}
	if got, ok := copilot.ResumeArgs("x", false); !ok || strings.Join(got, " ") != "--resume=x" {
		t.Fatalf("copilot = %v", got)
	}
	if _, ok := copilot.ResumeArgs("x", true); ok {
		t.Fatal("copilot cannot fork")
	}
	if got, ok := codex.ResumeArgs("x", false); !ok || strings.Join(got, " ") != "resume x" {
		t.Fatalf("codex = %v", got)
	}
}
