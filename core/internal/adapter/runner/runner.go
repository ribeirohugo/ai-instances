// Package runner finds and starts the AIs.
package runner

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

// EnvInstance holds the name of the instance an AI runs as.
const EnvInstance = "AI_INSTANCE"

// Runner finds and runs the AIs' commands on PATH. Launchers call them by
// name too, so both keep working when an AI updates or moves.
type Runner struct{}

// Find returns the path of the tool's command on PATH.
func (Runner) Find(tool *domain.Tool) (string, bool) {
	path, err := exec.LookPath(tool.ID)
	return path, err == nil
}

// Environ returns env with the instance variables set for target, or removed
// when target is an original.
func Environ(env []string, target usecase.RunTarget) []string {
	out := make([]string, 0, len(env)+2)
	for _, kv := range env {
		key, _, _ := strings.Cut(kv, "=")
		if sameKey(key, target.Tool.ConfigEnv) || sameKey(key, EnvInstance) {
			continue
		}
		out = append(out, kv)
	}
	if target.ConfigDir != "" {
		out = append(out, target.Tool.ConfigEnv+"="+target.ConfigDir, EnvInstance+"="+target.Instance)
	}
	return out
}

func sameKey(a, b string) bool {
	if runtime.GOOS == "windows" {
		return strings.EqualFold(a, b)
	}
	return a == b
}

func environ(target usecase.RunTarget) []string { return Environ(os.Environ(), target) }

// Output runs the AI in the background and collects what it prints.
func (Runner) Output(ctx context.Context, target usecase.RunTarget, args []string, stdin string) (usecase.Output, error) {
	path, err := exec.LookPath(target.Tool.ID)
	if err != nil {
		return usecase.Output{}, err
	}
	var stdout, stderr bytes.Buffer
	cmd := exec.CommandContext(ctx, path, args...) //nolint:gosec // running the AI is the point.
	cmd.Stdin, cmd.Stdout, cmd.Stderr = strings.NewReader(stdin), &stdout, &stderr
	cmd.Env = environ(target)
	cmd.Dir = target.Dir
	// Do not wait for processes it left behind once it was stopped.
	cmd.WaitDelay = 5 * time.Second
	err = cmd.Run()
	if ctx.Err() != nil {
		return usecase.Output{}, fmt.Errorf("%s took too long to answer", target.Tool.ID)
	}
	out := usecase.Output{Stdout: stdout.String(), Stderr: stderr.String()}
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		out.Code = exit.ExitCode()
		return out, nil
	}
	return out, err
}
