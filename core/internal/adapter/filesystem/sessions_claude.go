package filesystem

import (
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// claudeFormat reads Claude Code's sessions: projects/<folder>/<id>.jsonl,
// one record per line.
type claudeFormat struct{}

// claudeRecord is one line of a Claude Code transcript, with only the fields
// read here.
type claudeRecord struct {
	Type             string `json:"type"`
	Subtype          string `json:"subtype"`
	Timestamp        string `json:"timestamp"`
	Cwd              string `json:"cwd"`
	GitBranch        string `json:"gitBranch"`
	IsSidechain      bool   `json:"isSidechain"`
	IsMeta           bool   `json:"isMeta"`
	IsCompactSummary bool   `json:"isCompactSummary"`
	Message          *struct {
		ID      string          `json:"id"`
		Content json.RawMessage `json:"content"`
	} `json:"message"`
	AITitle     string `json:"aiTitle"`
	CustomTitle string `json:"customTitle"`
	LastPrompt  string `json:"lastPrompt"`
	Summary     string `json:"summary"`
}

func claudeType(r *claudeRecord) string { return r.Type }

// claudeBlock is one part of a message's content.
type claudeBlock struct {
	Type      string          `json:"type"`
	Text      string          `json:"text"`
	Thinking  string          `json:"thinking"`
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Input     json.RawMessage `json:"input"`
	ToolUseID string          `json:"tool_use_id"`
	Content   json.RawMessage `json:"content"`
	IsError   bool            `json:"is_error"`
}

func parseTime(s string) time.Time {
	t, _ := time.Parse(time.RFC3339Nano, s)
	return t
}

// ---- list --------------------------------------------------------------------

func (claudeFormat) list(configDir string) ([]domain.Session, error) {
	root := filepath.Join(configDir, "projects")
	folders, err := os.ReadDir(root)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	live := claudeLive(configDir)
	var out []domain.Session
	for _, folder := range folders {
		if !folder.IsDir() {
			continue
		}
		files, err := os.ReadDir(filepath.Join(root, folder.Name()))
		if err != nil {
			continue
		}
		for _, f := range files {
			id, ok := strings.CutSuffix(f.Name(), ".jsonl")
			if !ok || !domain.IsSessionID(id) || !f.Type().IsRegular() {
				continue
			}
			s, err := claudeSummary(filepath.Join(root, folder.Name(), f.Name()), id)
			if err != nil || (s.FirstPrompt == "" && s.Title == "") {
				// Unreadable, or nothing was ever said (the AI started and closed).
				continue
			}
			s.Live = live[id]
			out = append(out, s)
		}
	}
	return out, nil
}

var (
	claudeHeadTypes = map[string]bool{"user": true, "ai-title": true, "custom-title": true, "summary": true}
	claudeTailTypes = map[string]bool{"ai-title": true, "custom-title": true, "last-prompt": true, "summary": true}
)

// claudeSummary reads what a list shows about one transcript.
func claudeSummary(path, id string) (domain.Session, error) {
	s := domain.Session{ID: id, File: path}
	var aiTitle, customTitle, summary string
	titles := func(r *claudeRecord) {
		switch r.Type {
		case "ai-title":
			aiTitle = firstNonEmpty(r.AITitle, aiTitle)
		case "custom-title":
			customTitle = firstNonEmpty(r.CustomTitle, customTitle)
		case "summary":
			summary = firstNonEmpty(r.Summary, summary)
		case "last-prompt":
			s.LastPrompt = firstNonEmpty(oneLine(r.LastPrompt), s.LastPrompt)
		}
	}
	head := func(r io.Reader) error {
		return eachRecord(r, claudeHeadTypes, claudeType, func(r *claudeRecord) bool {
			titles(r)
			if r.Type == "user" && !r.IsSidechain {
				if s.Cwd == "" {
					s.Cwd, s.GitBranch = r.Cwd, r.GitBranch
				}
				if s.Started.IsZero() {
					s.Started = parseTime(r.Timestamp)
				}
				if s.FirstPrompt == "" && !r.IsMeta && !r.IsCompactSummary && r.Message != nil {
					s.FirstPrompt = claudePrompt(r.Message.Content)
				}
			}
			return s.FirstPrompt == "" || s.Cwd == ""
		})
	}
	tail := func(r io.Reader) error {
		return eachRecord(r, claudeTailTypes, claudeType, func(r *claudeRecord) bool {
			titles(r)
			return true
		})
	}
	st, err := headAndTail(path, head, tail)
	if st != nil {
		s.SizeBytes, s.Updated = st.Size(), st.ModTime()
	}
	s.Title = firstNonEmpty(customTitle, aiTitle, summary, clip(s.FirstPrompt, 100))
	return s, err
}

// claudePrompt is what the user typed in a user message, or "" when it is not
// a typed prompt (a tool result, a slash command's output, a note).
func claudePrompt(content json.RawMessage) string {
	if e, ok := classifyUserText(claudeText(content)); ok && e.Kind == domain.EntryPrompt {
		return oneLine(e.Text)
	}
	return ""
}

// claudeLive returns the IDs of the sessions a running Claude Code has open.
// Claude Code writes sessions/<pid>.json while it runs; files of processes
// that are gone are left behind, so the process is checked too, and on
// Windows its start time, in case its id was given to another process.
func claudeLive(configDir string) map[string]bool {
	out := map[string]bool{}
	files, _ := filepath.Glob(filepath.Join(configDir, "sessions", "*.json"))
	for _, f := range files {
		data, err := os.ReadFile(f) //nolint:gosec // Claude Code's own file.
		if err != nil {
			continue
		}
		var info struct {
			Pid       int    `json:"pid"`
			SessionID string `json:"sessionId"`
			ProcStart string `json:"procStart"`
		}
		if json.Unmarshal(data, &info) != nil || info.Pid <= 0 || info.SessionID == "" {
			continue
		}
		if processAlive(info.Pid, info.ProcStart) {
			out[info.SessionID] = true
		}
	}
	return out
}

// ---- transcript ----------------------------------------------------------------

var claudeTranscriptTypes = map[string]bool{"user": true, "assistant": true, "system": true}

func (claudeFormat) read(path string, maxText int, fn func(domain.Entry)) error {
	f, err := os.Open(path) //nolint:gosec // a transcript in a config folder.
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	toolNames := map[string]string{}
	// Claude Code writes each part of a reply as its own record; text parts of
	// one reply are shown as one, so a reply is held until the next entry.
	var pending *domain.Entry
	pendingID := ""
	flush := func() {
		if pending != nil {
			fn(*pending)
			pending = nil
		}
	}
	err = eachRecord(f, claudeTranscriptTypes, claudeType, func(r *claudeRecord) bool {
		if r.IsSidechain {
			return true
		}
		msgID := ""
		if r.Type == "assistant" && r.Message != nil {
			msgID = r.Message.ID
		}
		for _, e := range claudeEntries(r, toolNames, maxText) {
			if e.Kind == domain.EntryReply {
				if pending != nil && msgID != "" && msgID == pendingID {
					pending.Text += "\n\n" + e.Text
					continue
				}
				flush()
				pending, pendingID = &e, msgID
				continue
			}
			flush()
			fn(e)
		}
		return true
	})
	flush()
	return err
}

func claudeEntries(r *claudeRecord, toolNames map[string]string, maxText int) []domain.Entry {
	at := parseTime(r.Timestamp)
	switch r.Type {
	case "system":
		if r.Subtype == "compact_boundary" {
			return []domain.Entry{{Kind: domain.EntryNotice, Time: at, Text: "Conversation compacted"}}
		}
	case "assistant":
		if r.Message != nil {
			return claudeAssistant(r.Message.Content, at, toolNames, maxText)
		}
	case "user":
		if r.Message == nil || r.IsMeta {
			return nil
		}
		if r.IsCompactSummary {
			return []domain.Entry{{Kind: domain.EntrySummary, Time: at, Text: claudeText(r.Message.Content)}}
		}
		return claudeUser(r.Message.Content, at, toolNames, maxText)
	}
	return nil
}

func claudeAssistant(content json.RawMessage, at time.Time, toolNames map[string]string, maxText int) []domain.Entry {
	var blocks []claudeBlock
	if json.Unmarshal(content, &blocks) != nil {
		var text string
		if json.Unmarshal(content, &text) == nil && strings.TrimSpace(text) != "" {
			return []domain.Entry{{Kind: domain.EntryReply, Time: at, Text: text}}
		}
		return nil
	}
	var out []domain.Entry
	for _, b := range blocks {
		switch b.Type {
		case "text":
			if strings.TrimSpace(b.Text) != "" {
				out = append(out, domain.Entry{Kind: domain.EntryReply, Time: at, Text: b.Text})
			}
		case "thinking":
			if strings.TrimSpace(b.Thinking) != "" {
				out = append(out, domain.Entry{Kind: domain.EntryThinking, Time: at, Text: b.Thinking})
			}
		case "tool_use", "server_tool_use":
			if b.ID != "" {
				toolNames[b.ID] = b.Name
			}
			text, cut := truncate(toolInput(b.Input), maxText)
			out = append(out, domain.Entry{Kind: domain.EntryToolCall, Time: at, Tool: b.Name, Text: text, Truncated: cut})
		}
	}
	return out
}

func claudeUser(content json.RawMessage, at time.Time, toolNames map[string]string, maxText int) []domain.Entry {
	var text string
	if json.Unmarshal(content, &text) == nil {
		if e, ok := classifyUserText(text); ok {
			e.Time = at
			return []domain.Entry{e}
		}
		return nil
	}
	var blocks []claudeBlock
	if json.Unmarshal(content, &blocks) != nil {
		return nil
	}
	var out []domain.Entry
	var prompt []string
	for _, b := range blocks {
		switch b.Type {
		case "tool_result":
			t, cut := truncate(claudeResult(b.Content), maxText)
			out = append(out, domain.Entry{Kind: domain.EntryToolResult, Time: at, Tool: toolNames[b.ToolUseID], Text: t, IsError: b.IsError, Truncated: cut})
		case "text":
			prompt = append(prompt, b.Text)
		case "image":
			prompt = append(prompt, "[image]")
		case "document":
			prompt = append(prompt, "[document]")
		}
	}
	if len(prompt) > 0 {
		if e, ok := classifyUserText(strings.Join(prompt, "\n")); ok {
			e.Time = at
			out = append(out, e)
		}
	}
	return out
}

var (
	commandName   = regexp.MustCompile(`(?s)<command-name>(.*?)</command-name>`)
	commandArgs   = regexp.MustCompile(`(?s)<command-args>(.*?)</command-args>`)
	commandOutput = regexp.MustCompile(`(?s)^\s*<local-command-(?:stdout|stderr)>(.*?)</local-command-(?:stdout|stderr)>\s*$`)
	taskSummary   = regexp.MustCompile(`(?s)<summary>(.*?)</summary>`)
	pastedTags    = regexp.MustCompile(`</?pasted_content[^>]*>`)
	ansiCodes     = regexp.MustCompile(`\x1b\[[0-9;]*[A-Za-z]`)
)

// classifyUserText sorts what Claude Code recorded as a user message: a
// typed prompt, a slash command, its output, or a note. It is false for
// text that is not worth showing.
func classifyUserText(text string) (domain.Entry, bool) {
	t := strings.TrimSpace(text)
	switch {
	case t == "":
		return domain.Entry{}, false
	case strings.HasPrefix(t, "<local-command-caveat>"), strings.HasPrefix(t, "<system-reminder>"):
		return domain.Entry{}, false
	case strings.Contains(t, "<command-name>"):
		cmd := ""
		if m := commandName.FindStringSubmatch(t); m != nil {
			cmd = strings.TrimSpace(m[1])
		}
		if m := commandArgs.FindStringSubmatch(t); m != nil && strings.TrimSpace(m[1]) != "" {
			cmd += " " + strings.TrimSpace(m[1])
		}
		return domain.Entry{Kind: domain.EntryCommand, Text: cmd}, cmd != ""
	case commandOutput.MatchString(t):
		out := strings.TrimSpace(ansiCodes.ReplaceAllString(commandOutput.FindStringSubmatch(t)[1], ""))
		return domain.Entry{Kind: domain.EntryCommandOutput, Text: out}, out != ""
	case strings.HasPrefix(t, "<task-notification>"):
		note := "Background task finished"
		if m := taskSummary.FindStringSubmatch(t); m != nil {
			note = strings.TrimSpace(m[1])
		}
		return domain.Entry{Kind: domain.EntryNotice, Text: note}, true
	case strings.HasPrefix(t, "[Request interrupted"):
		return domain.Entry{Kind: domain.EntryNotice, Text: strings.Trim(t, "[]")}, true
	}
	return domain.Entry{Kind: domain.EntryPrompt, Text: strings.TrimSpace(pastedTags.ReplaceAllString(t, ""))}, true
}

// claudeText joins the text of a message's content.
func claudeText(content json.RawMessage) string {
	var text string
	if json.Unmarshal(content, &text) == nil {
		return text
	}
	var blocks []claudeBlock
	_ = json.Unmarshal(content, &blocks)
	var parts []string
	for _, b := range blocks {
		if b.Type == "text" {
			parts = append(parts, b.Text)
		}
	}
	return strings.Join(parts, "\n")
}

// claudeResult is the text of a tool result, which is a string or a list of blocks.
func claudeResult(content json.RawMessage) string {
	var text string
	if json.Unmarshal(content, &text) == nil {
		return text
	}
	var blocks []claudeBlock
	if json.Unmarshal(content, &blocks) != nil {
		return ""
	}
	var parts []string
	for _, b := range blocks {
		switch b.Type {
		case "text":
			parts = append(parts, b.Text)
		default:
			parts = append(parts, "["+b.Type+"]")
		}
	}
	return strings.Join(parts, "\n")
}

// ---- delete --------------------------------------------------------------------

// remove: the transcript, the folder next to it (subagent transcripts, large
// tool results) and what Claude Code keeps about the session elsewhere in the
// config folder (file checkpoints, environment, to-dos).
func (claudeFormat) remove(configDir string, s domain.Session) ([]string, error) {
	projects := filepath.Join(configDir, "projects")
	if err := within(projects, s.File); err != nil || filepath.Base(s.File) != s.ID+".jsonl" {
		return nil, errors.New(s.File + " is not a transcript in " + projects)
	}
	targets := []string{
		s.File,
		strings.TrimSuffix(s.File, ".jsonl"),
		filepath.Join(configDir, "file-history", s.ID),
		filepath.Join(configDir, "session-env", s.ID),
	}
	todos, _ := filepath.Glob(filepath.Join(configDir, "todos", s.ID+"-*.json"))
	return append(targets, todos...), nil
}
