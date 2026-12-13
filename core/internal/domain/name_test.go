package domain

import (
	"errors"
	"slices"
	"testing"
)

func TestParseName(t *testing.T) {
	valid := []string{"claude-work", "copilot-personal", "codex-client-a", "claude-a", "claude-0", "copilot-a1-b2", "claude-main"}
	for _, s := range valid {
		if _, err := ParseName(s); err != nil {
			t.Errorf("ParseName(%q) = %v, want ok", s, err)
		}
	}

	tests := []struct {
		in   string
		want error
	}{
		{"", ErrMissingName},
		{"claude", ErrReservedName},
		{"copilot", ErrReservedName},
		{"codex", ErrReservedName},
		{"claude-code", ErrReservedName},
		{"claude-instance", ErrReservedName},
		{"claude-instances", ErrReservedName},
		{"work", ErrNoTool},
		{"gemini-work", ErrNoTool},
		{"claudework", ErrNoTool},
		{"claude-", ErrInvalidName},
		{"claude--work", ErrInvalidName},
		{"copilot-../evil", ErrInvalidName},
		{"../evil", ErrInvalidName},
		{"a/b", ErrInvalidName},
		{`a\b`, ErrInvalidName},
		{"Work", ErrInvalidName},
		{"a b", ErrInvalidName},
		{"a;touch x", ErrInvalidName},
		{"$(id)", ErrInvalidName},
		{".hidden", ErrInvalidName},
		{"-rf", ErrInvalidName},
		{"claude-work.cmd", ErrInvalidName},
		{"wörk", ErrInvalidName},
	}
	for _, tt := range tests {
		if _, err := ParseName(tt.in); !errors.Is(err, tt.want) {
			t.Errorf("ParseName(%q) = %v, want %v", tt.in, err, tt.want)
		}
	}
}

func TestParseTargetAllowsOriginals(t *testing.T) {
	for _, tool := range Tools {
		n, err := ParseTarget(tool.ID)
		if err != nil || !n.IsMain() || n.Tool() != tool {
			t.Fatalf("ParseTarget(%s) = %q, %v", tool.ID, n, err)
		}
	}
	if _, err := ParseTarget("claude-code"); err == nil {
		t.Fatal("ParseTarget(claude-code) should fail")
	}
}

func TestNameTool(t *testing.T) {
	n := Name("copilot-work")
	if n.IsMain() || n.Tool() != ToolByID("copilot") {
		t.Fatalf("%s: main %v, tool %v", n, n.IsMain(), n.Tool())
	}
}

func TestSortNames(t *testing.T) {
	names := []Name{"codex-a", "copilot-b", "claude-z", "copilot-a"}
	SortNames(names)
	if want := []Name{"claude-z", "copilot-a", "copilot-b", "codex-a"}; !slices.Equal(names, want) {
		t.Fatalf("got %v, want %v", names, want)
	}
}

func TestCommand(t *testing.T) {
	if got := (Instance{Name: "claude-work"}).Command(); got != "claude-work" {
		t.Errorf("Command() = %q", got)
	}
	if got := (Instance{Name: "claude-work", Removed: true}).Command(); got != "" {
		t.Errorf("removed Command() = %q", got)
	}
}

// Nothing that can hold a login may ever be in a copy list.
func TestCopyItemsHaveNoLogins(t *testing.T) {
	for _, tool := range Tools {
		for _, secret := range []string{".credentials.json", ".claude.json", "auth.json", "config.json", "mcp-config.json", "providers.json"} {
			if slices.Contains(tool.CopyItems, secret) {
				t.Errorf("%s copies %s", tool.ID, secret)
			}
		}
	}
}
