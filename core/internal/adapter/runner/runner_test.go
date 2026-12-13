package runner

import (
	"slices"
	"testing"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

func TestEnviron(t *testing.T) {
	// Only the AI being started is changed: the others keep their variables.
	tool := domain.ToolByID("copilot")
	base := []string{"PATH=/bin", "CLAUDE_CONFIG_DIR=/other", "COPILOT_HOME=/old", "AI_INSTANCE=old"}

	got := Environ(base, usecase.RunTarget{Tool: tool, ConfigDir: "/cfg/work", Instance: "work"})
	want := []string{"PATH=/bin", "CLAUDE_CONFIG_DIR=/other", "COPILOT_HOME=/cfg/work", "AI_INSTANCE=work"}
	if !slices.Equal(got, want) {
		t.Fatalf("instance: %v, want %v", got, want)
	}

	// An original runs with the variables unset.
	if got := Environ(base, usecase.RunTarget{Tool: tool}); !slices.Equal(got, []string{"PATH=/bin", "CLAUDE_CONFIG_DIR=/other"}) {
		t.Fatalf("original: %v", got)
	}
}
