// Package domain holds the core rules of ai-instances: which AIs there are,
// what an instance is and which names it may have. It depends on nothing
// else in the module.
package domain

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// Name is a validated instance name. It is also the command that starts the
// instance: the AI's command, a dash and a label of lowercase letters,
// digits and dashes, e.g. claude-work or copilot-work.
//
// An AI's command on its own (claude, copilot) names the original: what you
// had before making instances. Originals are listed and inspected like
// instances, but never created, renamed or removed.
type Name string

func (n Name) String() string { return string(n) }

// IsMain reports whether n is the original of an AI.
func (n Name) IsMain() bool { return ToolByID(string(n)) != nil }

// Tool is the AI n belongs to, or nil when n did not come from ParseName or
// ParseTarget.
func (n Name) Tool() *Tool {
	id, _, _ := strings.Cut(string(n), "-")
	return ToolByID(id)
}

// MainName is the name of t's original.
func (t *Tool) MainName() Name { return Name(t.ID) }

var namePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]*$`)

// reserved labels would clash with other commands: claude-code,
// claude-instances and claude-instance.
var reserved = map[string]bool{"instance": true, "instances": true, "code": true}

var (
	// ErrMissingName is returned for an empty name.
	ErrMissingName = errors.New("missing instance name (see: ai-instances help)")
	// ErrInvalidName is wrapped by errors for names that break the pattern.
	ErrInvalidName = errors.New("invalid name")
	// ErrReservedName is wrapped by errors for reserved names, originals included.
	ErrReservedName = errors.New("reserved name")
	// ErrNoTool is wrapped by errors for names that do not start with an AI.
	ErrNoTool = errors.New("name without an AI")
)

// ParseName validates s as the name of an instance that can be managed.
// Originals are refused: use ParseTarget where they are allowed.
func ParseName(s string) (Name, error) {
	if s == "" {
		return "", ErrMissingName
	}
	if t := ToolByID(s); t != nil {
		return "", &Error{Kind: ErrReservedName, Msg: fmt.Sprintf("'%s' is your original %s (~/%s), pick another name, e.g. %s-work", s, t.Label, t.MainDir, t.ID)}
	}
	if !namePattern.MatchString(s) {
		return "", &Error{Kind: ErrInvalidName, Msg: fmt.Sprintf("invalid name '%s': use lowercase letters, digits and dashes", s)}
	}
	id, label, _ := strings.Cut(s, "-")
	if ToolByID(id) == nil {
		return "", &Error{Kind: ErrNoTool, Msg: fmt.Sprintf("'%s' does not say which AI it is for: use %s",
			s, toolNames(func(t *Tool) string { return t.ID + "-" + s }))}
	}
	if !namePattern.MatchString(label) {
		return "", &Error{Kind: ErrInvalidName, Msg: fmt.Sprintf("invalid name '%s': after '%s-', use a letter or digit first", s, id)}
	}
	if reserved[label] {
		return "", &Error{Kind: ErrReservedName, Msg: fmt.Sprintf("'%s' is reserved, pick another name", s)}
	}
	return Name(s), nil
}

// ParseTarget is ParseName that also accepts originals, for commands that
// only read an instance or start it.
func ParseTarget(s string) (Name, error) {
	if ToolByID(s) != nil {
		return Name(s), nil
	}
	return ParseName(s)
}

// SortNames sorts names by AI, in the order of Tools, then by name.
func SortNames(names []Name) {
	slices.SortFunc(names, func(a, b Name) int {
		if d := slices.Index(Tools, a.Tool()) - slices.Index(Tools, b.Tool()); d != 0 {
			return d
		}
		return strings.Compare(string(a), string(b))
	})
}
