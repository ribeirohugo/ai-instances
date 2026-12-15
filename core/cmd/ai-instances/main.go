// Command ai-instances creates and manages independent instances of
// Claude Code, GitHub Copilot CLI and OpenAI Codex CLI. This file only wires the layers together: the adapters
// implement the use case ports, and the CLI calls the use cases.
package main

import (
	"context"
	"fmt"
	"os"

	"github.com/ribeirohugo/ai-instances/core/internal/adapter/filesystem"
	"github.com/ribeirohugo/ai-instances/core/internal/adapter/runner"
	"github.com/ribeirohugo/ai-instances/core/internal/adapter/selfinstall"
	"github.com/ribeirohugo/ai-instances/core/internal/delivery/cli"
	"github.com/ribeirohugo/ai-instances/core/internal/platform"
	"github.com/ribeirohugo/ai-instances/core/internal/release"
	"github.com/ribeirohugo/ai-instances/core/internal/usecase"
)

func main() {
	os.Exit(run())
}

func run() int {
	paths, err := platform.Detect()
	if err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "ai-instances: cannot find your home folder: %v\n", err)
		return 1
	}
	exe, err := os.Executable()
	if err != nil {
		exe = os.Args[0]
	}
	binOnPath := func() bool { return paths.OnPath(paths.BinDir, os.Getenv("PATH")) }

	app := &cli.App{
		Instances: &usecase.Instances{
			Launchers:    filesystem.Launchers{Dirs: paths},
			Configs:      filesystem.Configs{Dirs: paths},
			State:        filesystem.State{},
			Runner:       runner.Runner{},
			Sessions:     filesystem.Sessions{},
			Home:         paths.Home,
			BinDir:       paths.BinDir,
			BinDirOnPath: binOnPath,
		},
		Self: &usecase.SelfInstall{
			Installer:    selfinstall.Installer{Dirs: paths},
			Executable:   exe,
			Version:      release.Version,
			BinDirOnPath: binOnPath,
		},
		Paths:   paths,
		Version: release.Version,
		Getenv:  os.Getenv,
	}

	// No signal handling here: Ctrl+C at a prompt ends the program at once,
	// and 'run' hands Ctrl+C to the AI (see the runner adapter).
	return app.Execute(context.Background(), os.Args[1:], os.Stdin, os.Stdout, os.Stderr)
}
