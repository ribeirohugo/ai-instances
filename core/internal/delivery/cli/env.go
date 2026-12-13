package cli

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

type shellKind int

const (
	shellSh shellKind = iota
	shellPowerShell
	shellCmd
)

func parseShell(s string) (shellKind, error) {
	switch strings.ToLower(s) {
	case "sh", "bash", "zsh":
		return shellSh, nil
	case "powershell", "pwsh", "ps":
		return shellPowerShell, nil
	case "cmd":
		return shellCmd, nil
	}
	return 0, fmt.Errorf("unknown shell '%s' (use sh, powershell or cmd)", s)
}

// envInstance is set next to an AI's own variable, as launchers do.
const envInstance = "AI_INSTANCE"

// envLines are the lines 'env' prints for a shell to run.
func envLines(sh shellKind, t usecase.EnvTarget) string {
	if len(t.Unset) > 0 {
		return unsetLines(sh, t.Unset)
	}
	configEnv := t.Name.Tool().ConfigEnv
	switch sh {
	case shellPowerShell:
		return fmt.Sprintf("$env:%s = %s; $env:%s = %s\n# Run: ai-instances env %s | Invoke-Expression\n",
			configEnv, psQuote(t.ConfigDir), envInstance, psQuote(string(t.Name)), t.Name)
	case shellCmd:
		return fmt.Sprintf("set \"%s=%s\"& set \"%s=%s\"\n", configEnv, t.ConfigDir, envInstance, t.Name)
	default:
		return fmt.Sprintf("export %s=%s %s=%s\n# Run: eval \"$(ai-instances env %s)\"\n",
			configEnv, shQuote(filepath.ToSlash(t.ConfigDir)), envInstance, shQuote(string(t.Name)), t.Name)
	}
}

func unsetLines(sh shellKind, tools []*domain.Tool) string {
	names := make([]string, 0, len(tools)+1)
	for _, t := range tools {
		names = append(names, t.ConfigEnv)
	}
	names = append(names, envInstance)
	switch sh {
	case shellPowerShell:
		return "Remove-Item Env:\\" + strings.Join(names, ", Env:\\") + " -ErrorAction SilentlyContinue\n"
	case shellCmd:
		return "set " + strings.Join(names, "=& set ") + "=\n"
	default:
		return "unset " + strings.Join(names, " ") + "\n"
	}
}

func shQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'" }

func psQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }
