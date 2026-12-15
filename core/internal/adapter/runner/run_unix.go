//go:build !windows

package runner

import (
	"context"
	"os"
	"os/exec"
	"syscall"

	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

// Run replaces this process with the AI, as the sh launchers do with exec:
// it gets the terminal, signals and exit code directly. It only returns
// when the AI cannot be started.
func (Runner) Run(_ context.Context, target usecase.RunTarget, args []string) (int, error) {
	path, err := exec.LookPath(target.Tool.ID)
	if err != nil {
		return 127, err
	}
	if target.Dir != "" {
		if err := os.Chdir(target.Dir); err != nil {
			return 1, err
		}
	}
	argv := append([]string{target.Tool.ID}, args...)
	return 126, syscall.Exec(path, argv, environ(target)) //nolint:gosec // running the AI is the point.
}
