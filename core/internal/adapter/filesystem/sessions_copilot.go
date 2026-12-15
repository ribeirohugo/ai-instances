package filesystem

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// copilotFormat reads GitHub Copilot CLI's sessions: one folder per session,
// session-state/<id>/, with the events in events.jsonl and the session's
// name and folder in workspace.yaml.
type copilotFormat struct{}

// copilotEvent is one line of events.jsonl, with only the fields read here.
type copilotEvent struct {
	Type      string `json:"type"`
	Timestamp string `json:"timestamp"`
	Data      struct {
		Content       string `json:"content"`
		MessageID     string `json:"messageId"`
		ReasoningText string `json:"reasoningText"`
		ToolRequests  []struct {
			ToolCallID string          `json:"toolCallId"`
			Name       string          `json:"name"`
			Arguments  json.RawMessage `json:"arguments"`
		} `json:"toolRequests"`
		ToolCallID string `json:"toolCallId"`
		Success    *bool  `json:"success"`
		Result     *struct {
			Content string `json:"content"`
		} `json:"result"`
		Error *struct {
			Message string `json:"message"`
		} `json:"error"`
		Reason  string `json:"reason"`
		Context *struct {
			Cwd    string `json:"cwd"`
			Branch string `json:"branch"`
		} `json:"context"`
	} `json:"data"`
}

func copilotType(e *copilotEvent) string { return e.Type }

const copilotEvents = "events.jsonl"

// ---- list --------------------------------------------------------------------

func (copilotFormat) list(configDir string) ([]domain.Session, error) {
	root := filepath.Join(configDir, "session-state")
	dirs, err := os.ReadDir(root)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var out []domain.Session
	for _, d := range dirs {
		if !d.IsDir() || !domain.IsSessionID(d.Name()) {
			continue
		}
		dir := filepath.Join(root, d.Name())
		s, err := copilotSummary(dir, d.Name())
		if err != nil || (s.FirstPrompt == "" && s.Title == "") {
			// No events: Copilot started and closed without a prompt.
			continue
		}
		s.Live = copilotLive(dir)
		out = append(out, s)
	}
	return out, nil
}

var copilotListTypes = map[string]bool{"session.start": true, "user.message": true}

func copilotSummary(dir, id string) (domain.Session, error) {
	file := filepath.Join(dir, copilotEvents)
	s := domain.Session{ID: id, File: file}
	ws := readWorkspace(filepath.Join(dir, "workspace.yaml"))
	s.Cwd, s.GitBranch = ws["cwd"], ws["branch"]
	s.Started = parseTime(ws["created_at"])

	head := func(r io.Reader) error {
		return eachRecord(r, copilotListTypes, copilotType, func(e *copilotEvent) bool {
			switch e.Type {
			case "session.start":
				if c := e.Data.Context; c != nil {
					s.Cwd = firstNonEmpty(s.Cwd, c.Cwd)
					s.GitBranch = firstNonEmpty(s.GitBranch, c.Branch)
				}
				if s.Started.IsZero() {
					s.Started = parseTime(e.Timestamp)
				}
			case "user.message":
				if s.FirstPrompt == "" {
					s.FirstPrompt = oneLine(e.Data.Content)
				}
			}
			return s.FirstPrompt == ""
		})
	}
	tail := func(r io.Reader) error {
		return eachRecord(r, map[string]bool{"user.message": true}, copilotType, func(e *copilotEvent) bool {
			s.LastPrompt = firstNonEmpty(oneLine(e.Data.Content), s.LastPrompt)
			return true
		})
	}
	st, err := headAndTail(file, head, tail)
	if st != nil {
		s.SizeBytes, s.Updated = st.Size(), st.ModTime()
	}
	s.Title = firstNonEmpty(ws["name"], clip(s.FirstPrompt, 100))
	return s, err
}

// readWorkspace reads the "key: value" lines of Copilot's workspace.yaml.
// Values may be quoted the YAML way; nested values are not read.
func readWorkspace(path string) map[string]string {
	out := map[string]string{}
	f, err := os.Open(path) //nolint:gosec // Copilot's own file.
	if err != nil {
		return out
	}
	defer func() { _ = f.Close() }()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for sc.Scan() {
		line := sc.Text()
		if line == "" || line[0] == ' ' || line[0] == '#' {
			continue
		}
		key, value, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		out[strings.TrimSpace(key)] = yamlScalar(strings.TrimSpace(value))
	}
	return out
}

// yamlScalar unquotes a single-line YAML scalar.
func yamlScalar(v string) string {
	switch {
	case len(v) >= 2 && v[0] == '\'' && v[len(v)-1] == '\'':
		return strings.ReplaceAll(v[1:len(v)-1], "''", "'")
	case len(v) >= 2 && v[0] == '"' && v[len(v)-1] == '"':
		if s, err := strconv.Unquote(v); err == nil {
			return s
		}
		return v[1 : len(v)-1]
	}
	return v
}

// copilotLive reports whether a running Copilot has the session open: it
// holds inuse.<pid>.lock in the session's folder while it does.
func copilotLive(dir string) bool {
	locks, _ := filepath.Glob(filepath.Join(dir, "inuse.*.lock"))
	for _, l := range locks {
		pid, err := strconv.Atoi(strings.TrimSuffix(strings.TrimPrefix(filepath.Base(l), "inuse."), ".lock"))
		if err == nil && pid > 0 && processAlive(pid, "") {
			return true
		}
	}
	return false
}

// ---- transcript ----------------------------------------------------------------

var copilotTranscriptTypes = map[string]bool{
	"user.message": true, "assistant.message": true, "tool.execution_complete": true, "abort": true,
}

func (copilotFormat) read(path string, maxText int, fn func(domain.Entry)) error {
	f, err := os.Open(path) //nolint:gosec // a transcript in a config folder.
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	toolNames := map[string]string{}
	return eachRecord(f, copilotTranscriptTypes, copilotType, func(e *copilotEvent) bool {
		at := parseTime(e.Timestamp)
		d := &e.Data
		switch e.Type {
		case "user.message":
			if strings.TrimSpace(d.Content) == "" {
				break
			}
			kind := domain.EntryPrompt
			if strings.HasPrefix(d.Content, "/") && !strings.Contains(d.Content, "\n") {
				kind = domain.EntryCommand
			}
			fn(domain.Entry{Kind: kind, Time: at, Text: d.Content})
		case "assistant.message":
			if strings.TrimSpace(d.ReasoningText) != "" {
				fn(domain.Entry{Kind: domain.EntryThinking, Time: at, Text: d.ReasoningText})
			}
			if strings.TrimSpace(d.Content) != "" {
				fn(domain.Entry{Kind: domain.EntryReply, Time: at, Text: d.Content})
			}
			for _, t := range d.ToolRequests {
				toolNames[t.ToolCallID] = t.Name
				text, cut := truncate(toolInput(t.Arguments), maxText)
				fn(domain.Entry{Kind: domain.EntryToolCall, Time: at, Tool: t.Name, Text: text, Truncated: cut})
			}
		case "tool.execution_complete":
			failed := d.Success != nil && !*d.Success
			text := ""
			if d.Result != nil {
				text = d.Result.Content
			}
			if failed && d.Error != nil {
				text = firstNonEmpty(d.Error.Message, text)
			}
			text, cut := truncate(text, maxText)
			fn(domain.Entry{Kind: domain.EntryToolResult, Time: at, Tool: toolNames[d.ToolCallID], Text: text, IsError: failed, Truncated: cut})
		case "abort":
			fn(domain.Entry{Kind: domain.EntryNotice, Time: at, Text: "Interrupted"})
		}
		return true
	})
}

// ---- delete --------------------------------------------------------------------

// remove: the session's whole folder (events, checkpoints, file snapshots).
func (copilotFormat) remove(configDir string, s domain.Session) ([]string, error) {
	dir := filepath.Dir(s.File)
	root := filepath.Join(configDir, "session-state")
	if err := within(root, dir); err != nil || filepath.Base(dir) != s.ID || filepath.Dir(dir) != root {
		return nil, errors.New(dir + " is not a session folder in " + root)
	}
	return []string{dir}, nil
}
