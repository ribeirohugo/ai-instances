// Package runner finds and starts the AIs.
package runner

import (
	"os"
	"os/exec"
	"runtime"
	"strings"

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
