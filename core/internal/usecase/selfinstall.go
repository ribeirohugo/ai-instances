package usecase

import (
	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// Installation is a ai-instances command found in the bin folder.
type Installation struct {
	Path string
	// Version is "" when it could not be read.
	Version string
}

// Installer puts the ai-instances command in the bin folder.
type Installer interface {
	// Find returns the ai-instances installed in the bin folder, if any.
	Find() (Installation, bool)
	// Install copies the program at src into the bin folder as
	// ai-instances, with the ai-instance alias. It returns the installed path.
	Install(src string) (string, error)
	// Uninstall removes ai-instances and its aliases from the bin folder
	// and returns what it removed. Instances are left alone.
	Uninstall() ([]string, error)
	// SameFile reports whether two paths are the same file.
	SameFile(a, b string) bool
}

// SelfInstall installs this program as the ai-instances command. The
// desktop app runs the copy it ships with through it, so the command is only
// installed or updated when needed and never downgraded.
type SelfInstall struct {
	Installer Installer
	// Executable is the path of the running program.
	Executable string
	// Version is the version of the running program.
	Version      string
	BinDirOnPath func() bool
}

// InstallStatus describes the installed command next to the running one.
type InstallStatus struct {
	// Installed is false when the bin folder has no ai-instances.
	Installed bool
	Installation
	// Current is the version of the running program.
	Current string
	// Self is true when the running program is the installed one.
	Self bool
	// Outdated is true when the installed one is older than the running one.
	Outdated     bool
	BinDirOnPath bool
}

// Status reports what is installed.
func (s *SelfInstall) Status() InstallStatus {
	st := InstallStatus{Current: s.Version, BinDirOnPath: s.onPath()}
	inst, ok := s.Installer.Find()
	if !ok {
		return st
	}
	st.Installed, st.Installation = true, inst
	st.Self = s.Installer.SameFile(inst.Path, s.Executable)
	st.Outdated = !st.Self && domain.CompareVersions(inst.Version, s.Version) < 0
	return st
}

// InstallAction says what Install did.
type InstallAction string

// Install actions.
const (
	Installed InstallAction = "installed"
	Updated   InstallAction = "updated"
	// Skipped means the installed command is this one, or the same version
	// or newer: nothing was changed.
	Skipped InstallAction = "skipped"
)

// InstallResult says what Install did.
type InstallResult struct {
	Action InstallAction
	Path   string
	// Previous is what was installed before, if anything.
	Previous     *Installation
	BinDirOnPath bool
}

// Install installs the running program unless the same or a newer version is
// installed already; force reinstalls anyway (but never over itself).
func (s *SelfInstall) Install(force bool) (InstallResult, error) {
	st := s.Status()
	res := InstallResult{Action: Installed, BinDirOnPath: st.BinDirOnPath}
	if st.Installed {
		prev := st.Installation
		res.Previous, res.Path = &prev, prev.Path
		if st.Self || (!force && !st.Outdated) {
			res.Action = Skipped
			return res, nil
		}
		res.Action = Updated
	}
	path, err := s.Installer.Install(s.Executable)
	if err != nil {
		return res, err
	}
	res.Path = path
	return res, nil
}

// Uninstall removes the ai-instances command.
func (s *SelfInstall) Uninstall() ([]string, error) {
	return s.Installer.Uninstall()
}

func (s *SelfInstall) onPath() bool { return s.BinDirOnPath == nil || s.BinDirOnPath() }
