//go:build !windows

package filesystem

import (
	"errors"
	"syscall"
)

// processAlive reports whether the process with this id is running. The
// start time an AI records is not checked here.
func processAlive(pid int, _ string) bool {
	err := syscall.Kill(pid, 0)
	return err == nil || errors.Is(err, syscall.EPERM)
}
