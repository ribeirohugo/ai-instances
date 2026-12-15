package filesystem

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode/utf8"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

// Sessions reads the conversations the AIs keep in their config folders. Each
// AI has its own format (see sessions_claude.go, sessions_copilot.go and
// sessions_codex.go). The formats are the AIs' own and change between
// versions, so every field is optional and unknown records are skipped.
type Sessions struct{}

// sessionFormat is how one AI keeps its sessions.
type sessionFormat interface {
	// list returns the sessions in configDir, in any order, Instance unset.
	list(configDir string) ([]domain.Session, error)
	// read calls fn with the entries of the transcript at file, in order.
	read(file string, maxText int, fn func(domain.Entry)) error
	// remove returns the paths deleting s takes away: the transcript and
	// the files the AI keeps about the session.
	remove(configDir string, s domain.Session) ([]string, error)
}

func formatOf(tool *domain.Tool) (sessionFormat, error) {
	switch tool.ID {
	case "claude":
		return claudeFormat{}, nil
	case "copilot":
		return copilotFormat{}, nil
	case "codex":
		return codexFormat{}, nil
	}
	return nil, fmt.Errorf("sessions of %s cannot be read", tool.Label)
}

const (
	// headBytes and tailBytes bound how much of a transcript a list reads.
	// Transcripts can be hundreds of megabytes; what a list needs (the folder,
	// the first prompt and the title) sits at the start and at the end.
	headBytes = 4 << 20
	tailBytes = 512 << 10
	// readBuffer is the line reader's buffer; longer lines are put together
	// from several reads.
	readBuffer = 256 << 10
)

// List returns the sessions of tool in configDir, newest first.
func (Sessions) List(tool *domain.Tool, configDir string) ([]domain.Session, error) {
	f, err := formatOf(tool)
	if err != nil {
		return nil, err
	}
	out, err := f.list(configDir)
	sort.SliceStable(out, func(i, j int) bool { return out[i].Updated.After(out[j].Updated) })
	return out, err
}

// Read returns the entries of a transcript, in order. Tool inputs and results
// longer than maxText characters are cut (0: never).
func (Sessions) Read(tool *domain.Tool, file string, maxText int) ([]domain.Entry, error) {
	f, err := formatOf(tool)
	if err != nil {
		return nil, err
	}
	var out []domain.Entry
	err = f.read(file, maxText, func(e domain.Entry) { out = append(out, e) })
	return out, err
}

// Search counts the prompts, replies and commands of a transcript that
// contain query (case ignored) and returns a snippet around the first match.
func (Sessions) Search(tool *domain.Tool, file, query string) (usecase.SearchHit, error) {
	f, err := formatOf(tool)
	if err != nil {
		return usecase.SearchHit{}, err
	}
	q := strings.ToLower(query)
	var hit usecase.SearchHit
	err = f.read(file, 1, func(e domain.Entry) {
		if !e.IsMessage() && e.Kind != domain.EntryCommand {
			return
		}
		lower := strings.ToLower(e.Text)
		n := strings.Count(lower, q)
		if n == 0 {
			return
		}
		if hit.Matches == 0 {
			hit.Snippet = snippet(e.Text, lower, q)
		}
		hit.Matches += n
	})
	return hit, err
}

// Delete removes a session and what the AI keeps about it in configDir. It
// returns what it deleted.
func (Sessions) Delete(tool *domain.Tool, configDir string, s domain.Session) ([]string, error) {
	f, err := formatOf(tool)
	if err != nil {
		return nil, err
	}
	if !domain.IsSessionID(s.ID) {
		return nil, fmt.Errorf("invalid session id '%s'", s.ID)
	}
	targets, err := f.remove(configDir, s)
	if err != nil {
		return nil, err
	}
	var deleted []string
	for _, p := range targets {
		if _, err := os.Lstat(p); err != nil {
			continue
		}
		if err := os.RemoveAll(p); err != nil {
			return deleted, err
		}
		deleted = append(deleted, p)
	}
	return deleted, nil
}

// within checks that path is inside dir, so a delete never leaves the
// config folder.
func within(dir, path string) error {
	rel, err := filepath.Rel(dir, path)
	if err != nil || rel == "." || strings.HasPrefix(rel, "..") || filepath.IsAbs(rel) {
		return fmt.Errorf("%s is not a session in %s", path, dir)
	}
	return nil
}

// ---- reading lines ------------------------------------------------------------

var typePrefix = []byte(`{"type":"`)

// recordType reads the type of a record that starts with it, as most records
// of Claude Code and Copilot do; "" when the line starts with something else.
func recordType(start []byte) string {
	if !bytes.HasPrefix(start, typePrefix) {
		return ""
	}
	rest := start[len(typePrefix):]
	if end := bytes.IndexByte(rest, '"'); end > 0 {
		return string(rest[:end])
	}
	return ""
}

// eachLine calls fn with every non-empty line of r. Lines that start with a
// record type that want does not hold are skipped without being kept in
// memory (the large ones, such as API request copies, do); want nil keeps
// every line. fn returns false to stop.
func eachLine(r io.Reader, want map[string]bool, fn func(line []byte) bool) error {
	br := bufio.NewReaderSize(r, readBuffer)
	var line []byte
	for {
		chunk, err := br.ReadSlice('\n')
		skip := false
		if want != nil {
			if t := recordType(chunk); t != "" && !want[t] {
				skip = true
			}
		}
		if skip {
			for errors.Is(err, bufio.ErrBufferFull) {
				_, err = br.ReadSlice('\n')
			}
		} else {
			line = append(line[:0], chunk...)
			for errors.Is(err, bufio.ErrBufferFull) {
				chunk, err = br.ReadSlice('\n')
				line = append(line, chunk...)
			}
			if len(bytes.TrimSpace(line)) > 0 && !fn(line) {
				return nil
			}
		}
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
	}
}

// eachRecord decodes every line of r whose type is in want into a new T.
// Lines that are not JSON are skipped. fn returns false to stop.
func eachRecord[T any](r io.Reader, want map[string]bool, typeOf func(*T) string, fn func(*T) bool) error {
	return eachLine(r, want, func(line []byte) bool {
		var rec T
		if json.Unmarshal(line, &rec) != nil || (want != nil && !want[typeOf(&rec)]) {
			return true
		}
		return fn(&rec)
	})
}

// headAndTail reads the start of the file at path with head, then (for a
// large file) its end with tail. The first line read from the middle of a
// file is cut short; it is not JSON, so it is skipped.
func headAndTail(path string, head, tail func(r io.Reader) error) (os.FileInfo, error) {
	f, err := os.Open(path) //nolint:gosec // a transcript in a config folder.
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	st, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if err := head(io.LimitReader(f, headBytes)); err != nil {
		return st, err
	}
	start := int64(0)
	if st.Size() > headBytes {
		start = max(st.Size()-tailBytes, headBytes)
	}
	if _, err := f.Seek(start, io.SeekStart); err != nil {
		return st, err
	}
	return st, tail(f)
}

// ---- text ------------------------------------------------------------------------

// firstNonEmpty returns the first argument that is not empty. Callers pass the
// newest value first, so later records win.
func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if v = strings.TrimSpace(v); v != "" {
			return v
		}
	}
	return ""
}

// toolInputKeys are the inputs that say best what a tool call did.
var toolInputKeys = []string{"command", "cmd", "file_path", "notebook_path", "path", "pattern", "url", "query", "skill", "description", "prompt"}

// toolInput sums up a tool's input: its most telling field, else the JSON.
// A list of strings (a command and its arguments) is joined with spaces.
func toolInput(input json.RawMessage) string {
	var fields map[string]json.RawMessage
	if json.Unmarshal(input, &fields) == nil {
		for _, k := range toolInputKeys {
			var v string
			if json.Unmarshal(fields[k], &v) == nil && strings.TrimSpace(v) != "" {
				return v
			}
			var parts []string
			if json.Unmarshal(fields[k], &parts) == nil && len(parts) > 0 {
				return strings.Join(parts, " ")
			}
		}
	}
	var compact bytes.Buffer
	if json.Compact(&compact, input) == nil {
		return compact.String()
	}
	return string(input)
}

// truncate cuts text to max characters (0: no limit).
func truncate(text string, maxChars int) (string, bool) {
	if maxChars <= 0 || utf8.RuneCountInString(text) <= maxChars {
		return text, false
	}
	r := []rune(text)
	return string(r[:maxChars]), true
}

// oneLine joins the lines of text with spaces.
func oneLine(text string) string { return strings.Join(strings.Fields(text), " ") }

// clip shortens text to n characters, with an ellipsis.
func clip(text string, n int) string {
	if utf8.RuneCountInString(text) <= n {
		return text
	}
	return string([]rune(text)[:n-1]) + "…"
}

// snippet is the text around the first match, on one line.
func snippet(text, lower, q string) string {
	const around = 60
	i := strings.Index(lower, q)
	if i < 0 || len(lower) != len(text) {
		// Lowercasing changed the byte length; fall back to the start.
		return clip(oneLine(text), 2*around)
	}
	start, end := i-around, i+len(q)+around
	prefix, suffix := "…", "…"
	if start <= 0 {
		start, prefix = 0, ""
	}
	if end >= len(text) {
		end, suffix = len(text), ""
	}
	for start > 0 && !utf8.RuneStart(text[start]) {
		start--
	}
	for end < len(text) && !utf8.RuneStart(text[end]) {
		end++
	}
	return prefix + oneLine(text[start:end]) + suffix
}
