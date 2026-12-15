// Command fakeai stands in for the AIs in tests: it prints the name and the
// environment it was started with, its arguments and its folder, and exits
// with the code in FAKE_AI_EXIT.
package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

func main() {
	for _, key := range []string{"CLAUDE_CONFIG_DIR", "COPILOT_HOME", "CODEX_HOME", "AI_INSTANCE"} {
		v, ok := os.LookupEnv(key)
		if !ok {
			v = "<unset>"
		}
		fmt.Printf("%s=%s\n", key, v)
	}
	fmt.Printf("PROGRAM=%s\n", strings.TrimSuffix(filepath.Base(os.Args[0]), ".exe"))
	fmt.Printf("ARGS=%s\n", strings.Join(os.Args[1:], " "))
	if wd, err := os.Getwd(); err == nil {
		fmt.Printf("PWD=%s\n", wd)
	}
	code, _ := strconv.Atoi(os.Getenv("FAKE_AI_EXIT"))
	os.Exit(code)
}
