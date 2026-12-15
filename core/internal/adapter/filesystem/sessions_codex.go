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

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// codexFormat reads OpenAI Codex CLI's sessions: rollout files under
// sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl. Each line is
// {"timestamp", "type", "payload"}: session_meta first, then the model's
// items (response_item) and what the interface showed (event_msg).
type codexFormat struct{}

// codexLine is one line of a rollout, with only the fields read here.
type codexLine struct {
	Timestamp string `json:"timestamp"`
	Type      string `json:"type"`
	Payload   struct {
		Type string `json:"type"`
		// session_meta
		ID        string `json:"id"`
		Cwd       string `json:"cwd"`
		Timestamp string `json:"timestamp"`
		Git       *struct {
			Branch string `json:"branch"`
		} `json:"git"`
		// event_msg: user_message, agent_message, agent_reasoning
		Message string `json:"message"`
		Text    string `json:"text"`
		// response_item: message, function_call, custom_tool_call, *_output
		Role    string          `json:"role"`
		Content json.RawMessage `json:"content"`
		Name    string          `json:"name"`
		Args    json.RawMessage `json:"arguments"`
		Input   json.RawMessage `json:"input"`
		CallID  string          `json:"call_id"`
		Output  json.RawMessage `json:"output"`
	} `json:"payload"`
}

func codexType(l *codexLine) string { return l.Type }

// codexFile matches a rollout's name and holds the session id.
var codexFile = regexp.MustCompile(`^rollout-.*-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$`)

// ---- list --------------------------------------------------------------------

func (codexFormat) list(configDir string) ([]domain.Session, error) {
	root := filepath.Join(configDir, "sessions")
	var out []domain.Session
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			if errors.Is(err, fs.ErrNotExist) {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			return nil
		}
		m := codexFile.FindStringSubmatch(d.Name())
		if m == nil {
			return nil
		}
		s, err := codexSummary(path, m[1])
		if err == nil && (s.FirstPrompt != "" || s.Title != "") {
			out = append(out, s)
		}
		return nil
	})
	if errors.Is(err, fs.ErrNotExist) {
		err = nil
	}
	return out, err
}

var codexListTypes = map[string]bool{"session_meta": true, "event_msg": true, "response_item": true}

func codexSummary(path, id string) (domain.Session, error) {
	s := domain.Session{ID: id, File: path}
	fallback := ""
	head := func(r io.Reader) error {
		return eachRecord(r, codexListTypes, codexType, func(l *codexLine) bool {
			p := &l.Payload
			switch {
			case l.Type == "session_meta":
				s.Cwd = firstNonEmpty(s.Cwd, p.Cwd)
				if p.Git != nil {
					s.GitBranch = firstNonEmpty(s.GitBranch, p.Git.Branch)
				}
				if s.Started.IsZero() {
					s.Started = parseTime(firstNonEmpty(p.Timestamp, l.Timestamp))
				}
			case l.Type == "event_msg" && p.Type == "user_message":
				if s.FirstPrompt == "" {
					s.FirstPrompt = oneLine(p.Message)
				}
			case l.Type == "response_item" && p.Type == "message" && p.Role == "user":
				if fallback == "" {
					fallback = codexUserText(p.Content)
				}
			}
			return s.FirstPrompt == ""
		})
	}
	tail := func(r io.Reader) error {
		return eachRecord(r, map[string]bool{"event_msg": true}, codexType, func(l *codexLine) bool {
			if l.Payload.Type == "user_message" {
				s.LastPrompt = firstNonEmpty(oneLine(l.Payload.Message), s.LastPrompt)
			}
			return true
		})
	}
	st, err := headAndTail(path, head, tail)
	if st != nil {
		s.SizeBytes, s.Updated = st.Size(), st.ModTime()
	}
	s.FirstPrompt = firstNonEmpty(s.FirstPrompt, oneLine(fallback))
	s.Title = clip(s.FirstPrompt, 100)
	return s, err
}

// codexUserText is the text of a user message the model got, or "" for what
// Codex adds itself (instructions, the environment).
func codexUserText(content json.RawMessage) string {
	text := codexText(content)
	t := strings.TrimSpace(text)
	if strings.HasPrefix(t, "<") || strings.HasPrefix(t, "# AGENTS.md") {
		return ""
	}
	return text
}

// codexText joins the text parts of a response item's content.
func codexText(content json.RawMessage) string {
	var parts []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if json.Unmarshal(content, &parts) != nil {
		return ""
	}
	var out []string
	for _, p := range parts {
		if p.Text != "" {
			out = append(out, p.Text)
		}
	}
	return strings.Join(out, "\n")
}

// ---- transcript ----------------------------------------------------------------

var codexTranscriptTypes = map[string]bool{"event_msg": true, "response_item": true}

// read shows the prompts and replies the interface showed (event_msg), and
// the tools from the model's items. Rollouts written before Codex kept
// event_msg records show the model's messages instead.
func (codexFormat) read(path string, maxText int, fn func(domain.Entry)) error {
	events, err := codexHasEvents(path)
	if err != nil {
		return err
	}
	f, err := os.Open(path) //nolint:gosec // a transcript in a config folder.
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	toolNames := map[string]string{}
	return eachRecord(f, codexTranscriptTypes, codexType, func(l *codexLine) bool {
		at := parseTime(l.Timestamp)
		p := &l.Payload
		switch {
		case l.Type == "event_msg" && events:
			switch p.Type {
			case "user_message":
				if strings.TrimSpace(p.Message) != "" {
					fn(domain.Entry{Kind: domain.EntryPrompt, Time: at, Text: p.Message})
				}
			case "agent_message":
				if strings.TrimSpace(p.Message) != "" {
					fn(domain.Entry{Kind: domain.EntryReply, Time: at, Text: p.Message})
				}
			case "agent_reasoning":
				if strings.TrimSpace(p.Text) != "" {
					fn(domain.Entry{Kind: domain.EntryThinking, Time: at, Text: p.Text})
				}
			case "turn_aborted":
				fn(domain.Entry{Kind: domain.EntryNotice, Time: at, Text: "Interrupted"})
			}
		case l.Type == "response_item":
			switch p.Type {
			case "message":
				if events {
					break
				}
				switch p.Role {
				case "user":
					if t := codexUserText(p.Content); strings.TrimSpace(t) != "" {
						fn(domain.Entry{Kind: domain.EntryPrompt, Time: at, Text: t})
					}
				case "assistant":
					if t := codexText(p.Content); strings.TrimSpace(t) != "" {
						fn(domain.Entry{Kind: domain.EntryReply, Time: at, Text: t})
					}
				}
			case "function_call", "custom_tool_call", "local_shell_call":
				toolNames[p.CallID] = p.Name
				text, cut := truncate(codexArgs(p.Args, p.Input), maxText)
				fn(domain.Entry{Kind: domain.EntryToolCall, Time: at, Tool: p.Name, Text: text, Truncated: cut})
			case "function_call_output", "custom_tool_call_output":
				text, cut := truncate(codexOutput(p.Output), maxText)
				fn(domain.Entry{Kind: domain.EntryToolResult, Time: at, Tool: toolNames[p.CallID], Text: text, Truncated: cut})
			}
		}
		return true
	})
}

// codexHasEvents reports whether the rollout holds the prompts the interface
// showed.
func codexHasEvents(path string) (bool, error) {
	f, err := os.Open(path) //nolint:gosec // a transcript in a config folder.
	if err != nil {
		return false, err
	}
	defer func() { _ = f.Close() }()
	found := false
	err = eachRecord(f, map[string]bool{"event_msg": true}, codexType, func(l *codexLine) bool {
		found = l.Payload.Type == "user_message"
		return !found
	})
	return found, err
}

// codexArgs sums up a tool call's input. Function calls carry their arguments
// as a JSON string; custom tools carry plain text.
func codexArgs(args, input json.RawMessage) string {
	var s string
	if json.Unmarshal(args, &s) == nil {
		if json.Valid([]byte(s)) {
			return toolInput(json.RawMessage(s))
		}
		return s
	}
	if len(args) > 0 {
		return toolInput(args)
	}
	if json.Unmarshal(input, &s) == nil {
		return s
	}
	return string(input)
}

// codexOutput is a tool's output: a string, often JSON with an "output" field.
func codexOutput(raw json.RawMessage) string {
	var s string
	if json.Unmarshal(raw, &s) != nil {
		var o struct {
			Content string `json:"content"`
		}
		if json.Unmarshal(raw, &o) == nil && o.Content != "" {
			return o.Content
		}
		return string(raw)
	}
	var wrapped struct {
		Output *string `json:"output"`
	}
	if json.Unmarshal([]byte(s), &wrapped) == nil && wrapped.Output != nil {
		return *wrapped.Output
	}
	return s
}

// ---- delete --------------------------------------------------------------------

// remove: the rollout file.
func (codexFormat) remove(configDir string, s domain.Session) ([]string, error) {
	root := filepath.Join(configDir, "sessions")
	m := codexFile.FindStringSubmatch(filepath.Base(s.File))
	if err := within(root, s.File); err != nil || m == nil || m[1] != s.ID {
		return nil, errors.New(s.File + " is not a Codex session in " + root)
	}
	return []string{s.File}, nil
}
