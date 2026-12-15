//go:build windows

package runner

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"os/signal"

	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

// Run starts the AI in this console and waits for it. Ctrl+C goes to the AI
// (the whole console gets it), so it is ignored here instead of ending the
// wait early.
func (Runner) Run(ctx context.Context, target usecase.RunTarget, args []string) (int, error) {
	path, err := exec.LookPath(target.Tool.ID)
	if err != nil {
		return 127, err
	}
	signal.Ignore(os.Interrupt)
	defer signal.Reset(os.Interrupt)

	cmd := exec.CommandContext(ctx, path, args...) //nolint:gosec // running the AI is the point.
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	cmd.Env = environ(target)
	cmd.Dir = target.Dir
	err = cmd.Run()
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		return exit.ExitCode(), nil
	}
	if err != nil {
		return 1, err
	}
	return 0, nil
}
