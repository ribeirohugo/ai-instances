package domain

import (
	"errors"
	"fmt"
	"time"
)

// Instance is one instance of an AI: its original, a managed one with a
// command, or the config folder a removed one left behind.
type Instance struct {
	Name Name
	// Main is true for the AI's original.
	Main bool
	// Removed is true when only the config folder is left (no command).
	Removed bool
	// ConfigDir is the folder the AI reads.
	ConfigDir string
	// Launchers are the files that start the instance.
	Launchers []string
	Account   Account
	// LastUsed is zero when the instance was never used.
	LastUsed time.Time
	// SizeBytes is the size of the config folder; only filled by inspect.
	SizeBytes int64
	// Shares is true when the instance loads its AI's SharePath. Always
	// false for originals and AIs without Share.
	Shares bool
}

// CanShare reports whether the instance can load its original's instructions.
func (i Instance) CanShare() bool { return !i.Main && i.Name.Tool().Share != "" }

// Command is the command that starts the instance, or "" when removed.
func (i Instance) Command() string {
	if i.Removed {
		return ""
	}
	return string(i.Name)
}

// Account is the login of an instance, as far as its config folder shows it
// without opening a file that only holds credentials.
type Account struct {
	// LoggedIn is true when the folder has a login.
	LoggedIn bool
	// User is an email (Claude Code) or a GitHub user name (Copilot). It can
	// be empty with LoggedIn true: Codex keeps it in its credentials file.
	User string
	// Org is the organization, or the GitHub host when it is not github.com.
	Org string
}

var (
	// ErrNotFound means there is no instance with that name.
	ErrNotFound = errors.New("not found")
	// ErrExists means the instance, or a file in its place, already exists.
	ErrExists = errors.New("already exists")
	// ErrMainProtected means the action would change an original.
	ErrMainProtected = errors.New("the original is protected")
	// ErrOtherTool means the action would mix two AIs.
	ErrOtherTool = errors.New("not the same AI")
	// ErrToolMissing means the AI's command is not on PATH.
	ErrToolMissing = errors.New("the AI is not on PATH")
	// ErrUnsupported means the AI cannot do what was asked.
	ErrUnsupported = errors.New("not supported by the AI")
	// ErrAborted means the user did not confirm.
	ErrAborted = errors.New("aborted, nothing deleted")
)

// Error is an error with a message for the user and a kind to test with
// errors.Is.
type Error struct {
	Kind error
	Msg  string
}

func (e *Error) Error() string { return e.Msg }
func (e *Error) Unwrap() error { return e.Kind }

// Errorf builds an Error of the given kind.
func Errorf(kind error, format string, args ...any) error {
	return &Error{Kind: kind, Msg: fmt.Sprintf(format, args...)}
}
