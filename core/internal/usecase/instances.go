package usecase

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"slices"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// Instances runs the instance commands.
type Instances struct {
	Launchers Launchers
	Configs   Configs
	State     State
	Runner    Runner
	// Sessions reads the conversations in config folders.
	Sessions SessionStore
	// Home is the user's home folder, where the originals keep their config.
	Home string
	// BinDir is where launchers go; BinDirOnPath reports whether it is on PATH.
	BinDir       string
	BinDirOnPath func() bool
}

func errNoInstance(name string, all bool) error {
	hint := "ai-instances ls"
	if all {
		hint += " -a"
	}
	return domain.Errorf(domain.ErrNotFound, "no instance named '%s' (see: %s)", name, hint)
}

func errMain(t *domain.Tool, action string) error {
	return domain.Errorf(domain.ErrMainProtected,
		"'%s' is your original %s (~/%s); ai-instances does not %s it", t.ID, t.Label, t.MainDir, action)
}

// sameTool refuses to mix AIs: their config files are not the same.
func sameTool(a, b domain.Name, action string) error {
	if a.Tool() == b.Tool() {
		return nil
	}
	return domain.Errorf(domain.ErrOtherTool, "'%s' is for %s and '%s' for %s: an instance can only be %s within the same AI",
		a, a.Tool().Label, b, b.Tool().Label, action)
}

// managed reports whether name has a launcher made by ai-instances.
func (s *Instances) managed(name domain.Name) bool {
	for _, p := range s.Launchers.Existing(name) {
		if s.Launchers.IsManaged(p) {
			return true
		}
	}
	return false
}

// instance parses name and checks it is a managed instance.
func (s *Instances) instance(raw string) (domain.Name, error) {
	name, err := domain.ParseName(raw)
	if err != nil {
		return "", err
	}
	if !s.managed(name) {
		return "", errNoInstance(raw, false)
	}
	return name, nil
}

func (s *Instances) configDir(name domain.Name) string {
	if name.IsMain() {
		return filepath.Join(s.Home, name.Tool().MainDir)
	}
	return s.Configs.Dir(name)
}

func (s *Instances) available(t *domain.Tool) bool {
	_, ok := s.Runner.Find(t)
	return ok
}

// toolsInUse are the AIs that are installed, have been used, or have one of
// names as an instance. The others are left out of lists.
func (s *Instances) toolsInUse(names []domain.Name) []*domain.Tool {
	var out []*domain.Tool
	for _, t := range domain.Tools {
		has := slices.ContainsFunc(names, func(n domain.Name) bool { return n.Tool() == t })
		if has || s.available(t) || s.Configs.DirExists(s.configDir(t.MainName())) {
			out = append(out, t)
		}
	}
	return out
}

// ---- create -----------------------------------------------------------------

// CreateInput are the options of create and clone.
type CreateInput struct {
	Name string
	// CopyFrom is an instance or an original of the same AI; empty copies nothing.
	CopyFrom string
	// CopyMain copies from the original of the instance's AI.
	CopyMain bool
	Force    bool
	NoBadge  bool
	// NoShare keeps a new instance from loading the original's instructions
	// (for AIs with Share).
	NoShare bool
}

// CreateResult says what create did.
type CreateResult struct {
	Name      domain.Name
	ConfigDir string
	// CopiedFrom is the folder config was copied from, or "".
	CopiedFrom string
	Copied     []string
	// SettingsFile and Badge are set unless the badge was turned off or the
	// AI has none.
	SettingsFile string
	Badge        *BadgeResult
	// ShareFile is set when the instance loads the original's instructions
	// through an import line in this file.
	ShareFile    string
	BinDir       string
	BinDirOnPath bool
}

// Create makes a new instance: its launchers and its tagged config folder.
func (s *Instances) Create(in CreateInput) (*CreateResult, error) {
	name, err := domain.ParseName(in.Name)
	if err != nil {
		return nil, err
	}
	tool := name.Tool()
	if !s.available(tool) {
		return nil, domain.Errorf(domain.ErrToolMissing, "%s is not on PATH. Install %s first: %s", tool.ID, tool.Label, tool.InstallURL)
	}
	if existing := s.Launchers.Existing(name); len(existing) > 0 && !in.Force {
		if s.Launchers.IsManaged(existing[0]) {
			return nil, domain.Errorf(domain.ErrExists, "instance '%s' already exists (use --force to rewrite its launcher)", name)
		}
		return nil, domain.Errorf(domain.ErrExists, "%s already exists and was not created by ai-instances (use --force to replace it)", existing[0])
	}

	if in.CopyMain && in.CopyFrom == "" {
		in.CopyFrom = tool.ID
	}
	var src domain.Name
	srcDir := ""
	if in.CopyFrom != "" {
		if src, err = domain.ParseTarget(in.CopyFrom); err != nil {
			return nil, err
		}
		if err := sameTool(src, name, "copied"); err != nil {
			return nil, err
		}
		srcDir = s.configDir(src)
		if !s.Configs.DirExists(srcDir) {
			return nil, domain.Errorf(domain.ErrNotFound, "source config folder not found: %s", srcDir)
		}
	}

	// Only a new config folder is set to share: a kept one stays as it was.
	share := tool.Share != "" && !s.Configs.Exists(name)
	items := tool.CopyItems
	if share && !in.NoShare && src.IsMain() {
		// It loads the original's file, so a copy would say everything twice.
		items = slices.DeleteFunc(slices.Clone(items), func(i string) bool { return i == tool.Share })
	}

	res := &CreateResult{Name: name, ConfigDir: s.Configs.Dir(name), CopiedFrom: srcDir, BinDir: s.BinDir}
	if err := s.Launchers.Write(name, res.ConfigDir); err != nil {
		return nil, err
	}
	if err := s.Configs.Tag(name); err != nil {
		return nil, err
	}
	if srcDir != "" {
		if res.Copied, err = s.Configs.Copy(srcDir, name, items); err != nil {
			return res, err
		}
		if tool.Badge && !src.IsMain() {
			if err := s.Configs.MoveBadge(src, name); err != nil {
				return res, err
			}
		}
	}
	if tool.Badge && !in.NoBadge {
		file, badge, err := s.Configs.AddBadge(name)
		if err != nil {
			return res, err
		}
		res.SettingsFile, res.Badge = file, &badge
	}
	if share {
		if in.NoShare {
			// The line may have come with a copied file.
			_, _, err = s.Configs.RemoveShare(name)
		} else {
			res.ShareFile, _, err = s.Configs.AddShare(name)
		}
		if err != nil {
			return res, err
		}
	}
	res.BinDirOnPath = s.BinDirOnPath == nil || s.BinDirOnPath()
	return res, nil
}

// ---- list / inspect -------------------------------------------------------------

// List returns, AI by AI, the original and then every instance, and after
// them (with all) the config folders left behind by rm. With sizes, the size
// of each config folder is computed too, which reads every file in them.
func (s *Instances) List(all, sizes bool) ([]domain.Instance, error) {
	names, err := s.Launchers.List()
	if err != nil {
		return nil, err
	}
	var out []domain.Instance
	for _, t := range s.toolsInUse(names) {
		out = append(out, s.info(t.MainName()))
		for _, n := range names {
			if n.Tool() == t {
				out = append(out, s.info(n))
			}
		}
	}
	if all {
		orphans, err := s.Orphans()
		if err != nil {
			return nil, err
		}
		for _, n := range orphans {
			out = append(out, s.info(n))
		}
	}
	if sizes {
		for i := range out {
			out[i].SizeBytes = s.Configs.Size(out[i].ConfigDir)
		}
	}
	return out, nil
}

// Names returns the instance names (and with all, the removed ones), without
// the originals.
func (s *Instances) Names(all bool) ([]domain.Name, error) {
	names, err := s.Launchers.List()
	if err != nil || !all {
		return names, err
	}
	orphans, err := s.Orphans()
	return append(names, orphans...), err
}

// Orphans are tagged config folders whose launchers are gone.
func (s *Instances) Orphans() ([]domain.Name, error) {
	tagged, err := s.Configs.Tagged()
	if err != nil {
		return nil, err
	}
	var out []domain.Name
	for _, n := range tagged {
		if len(s.Launchers.Existing(n)) == 0 {
			out = append(out, n)
		}
	}
	return out, nil
}

func (s *Instances) info(name domain.Name) domain.Instance {
	i := domain.Instance{Name: name, Main: name.IsMain(), ConfigDir: s.configDir(name)}
	if !i.Main {
		i.Launchers = s.Launchers.Existing(name)
		i.Removed = !s.managed(name)
	}
	i.Account, i.LastUsed = s.State.Read(name, i.ConfigDir)
	i.Shares = i.CanShare() && s.Configs.Shares(name)
	return i
}

// Inspect returns the details of one instance, an original or a removed one
// included.
func (s *Instances) Inspect(raw string) (domain.Instance, error) {
	name, err := domain.ParseTarget(raw)
	if err != nil {
		return domain.Instance{}, err
	}
	i := s.info(name)
	if i.Removed && !s.Configs.Exists(name) {
		return domain.Instance{}, errNoInstance(raw, true)
	}
	if i.Removed {
		i.Launchers = nil
	}
	i.SizeBytes = s.Configs.Size(i.ConfigDir)
	return i, nil
}

// ---- rename ---------------------------------------------------------------------

// Rename moves an instance to a new name, config folder included.
func (s *Instances) Rename(oldRaw, newRaw string) (domain.Name, string, error) {
	if t := domain.ToolByID(oldRaw); t != nil {
		return "", "", errMain(t, "rename")
	}
	old, err := s.instance(oldRaw)
	if err != nil {
		return "", "", err
	}
	name, err := domain.ParseName(newRaw)
	if err != nil {
		return "", "", err
	}
	if err := sameTool(old, name, "renamed"); err != nil {
		return "", "", err
	}
	if existing := s.Launchers.Existing(name); len(existing) > 0 {
		return "", "", domain.Errorf(domain.ErrExists, "%s already exists", existing[0])
	}
	if s.Configs.Exists(name) {
		return "", "", domain.Errorf(domain.ErrExists, "%s already exists", s.Configs.Dir(name))
	}
	if s.Configs.Exists(old) {
		if err := s.Configs.Move(old, name); err != nil {
			return "", "", fmt.Errorf("could not move %s (is %s still running?): %w", s.Configs.Dir(old), old, err)
		}
	}
	if err := s.Launchers.Write(name, s.Configs.Dir(name)); err != nil {
		return "", "", err
	}
	if err := s.Configs.Tag(name); err != nil {
		return "", "", err
	}
	if name.Tool().Badge {
		if err := s.Configs.MoveBadge(old, name); err != nil {
			return "", "", err
		}
	}
	if err := s.Launchers.Remove(old); err != nil {
		return "", "", err
	}
	return name, s.Configs.Dir(name), nil
}

// ---- share / unshare -------------------------------------------------------------

// ShareOutcome says what share or unshare did with one instance.
type ShareOutcome struct {
	Name domain.Name
	// File is the instance's instructions file.
	File string
	// Changed is false when the instance already was as asked.
	Changed bool
}

// Share makes instances load the instructions of their original (on), or
// stop loading them. With all, it does so for every instance of an AI that
// can.
func (s *Instances) Share(raws []string, all, on bool) ([]ShareOutcome, error) {
	var names []domain.Name
	switch {
	case all && len(raws) > 0:
		return nil, errors.New("give instance names or --all, not both")
	case all:
		list, err := s.Launchers.List()
		if err != nil {
			return nil, err
		}
		for _, n := range list {
			if n.Tool().Share != "" {
				names = append(names, n)
			}
		}
	case len(raws) == 0:
		return nil, domain.ErrMissingName
	}
	for _, raw := range raws {
		if t := domain.ToolByID(raw); t != nil {
			return nil, errMain(t, "change")
		}
		n, err := s.instance(raw)
		if err != nil {
			return nil, err
		}
		if t := n.Tool(); t.Share == "" {
			return nil, domain.Errorf(domain.ErrUnsupported,
				"%s cannot load another file from its instructions, so '%s' cannot share those of ~/%s (copy them instead: ai-instances create <name> --copy-config)",
				t.Label, n, t.MainDir)
		}
		names = append(names, n)
	}

	var out []ShareOutcome
	for _, n := range names {
		o := ShareOutcome{Name: n}
		var err error
		if on {
			o.File, o.Changed, err = s.Configs.AddShare(n)
		} else {
			o.File, o.Changed, err = s.Configs.RemoveShare(n)
		}
		if err != nil {
			return out, err
		}
		out = append(out, o)
	}
	return out, nil
}

// ---- rm / prune -----------------------------------------------------------------

// RemoveOutcome says what rm did with one instance.
type RemoveOutcome struct {
	Name      domain.Name
	ConfigDir string
	// HadCommand is false when only the config folder was left.
	HadCommand bool
	// ConfigFound is false when the instance had no config folder.
	ConfigFound bool
	// Deleted is true when the config folder was deleted (--purge).
	Deleted bool
	// Declined is true when --purge was asked for but not confirmed.
	Declined bool
}

// Remove deletes the launchers of instances. Config folders are kept (and
// tagged, for prune) unless purge is set and confirm agrees; confirm is nil
// with --yes.
func (s *Instances) Remove(raws []string, purge bool, confirm Confirm) ([]RemoveOutcome, error) {
	if len(raws) == 0 {
		return nil, domain.ErrMissingName
	}
	names := make([]domain.Name, 0, len(raws))
	for _, raw := range raws {
		if t := domain.ToolByID(raw); t != nil {
			return nil, errMain(t, "remove")
		}
		n, err := s.instance(raw)
		if err != nil {
			return nil, err
		}
		names = append(names, n)
	}

	var out []RemoveOutcome
	for _, name := range names {
		o, err := s.remove(name, purge, confirm)
		if err != nil {
			return out, err
		}
		out = append(out, o)
	}
	return out, nil
}

// remove deletes the launchers of one instance, and its config folder too when
// purge is set and confirm agrees.
func (s *Instances) remove(name domain.Name, purge bool, confirm Confirm) (RemoveOutcome, error) {
	o := RemoveOutcome{
		Name:        name,
		ConfigDir:   s.Configs.Dir(name),
		HadCommand:  s.managed(name),
		ConfigFound: s.Configs.Exists(name),
	}
	if err := s.Launchers.Remove(name); err != nil {
		return o, err
	}
	if !o.ConfigFound {
		return o, nil
	}
	if purge && (confirm == nil ||
		confirm(fmt.Sprintf("Delete %s (login, history, settings)? Type '%s' to confirm:", o.ConfigDir, name), string(name))) {
		if err := s.Configs.Delete(name); err != nil {
			// The tag may be gone already: put it back, so that what is left
			// can still be listed and pruned.
			_ = s.Configs.Tag(name)
			return o, fmt.Errorf("could not delete %s (is %s still running?): %w", o.ConfigDir, name, err)
		}
		o.Deleted = true
		return o, nil
	}
	o.Declined = purge
	return o, s.Configs.Tag(name)
}

// RemoveAll removes every instance; the originals are not instances. With
// purge, the config folders are deleted too, those of instances removed
// earlier included: show is called with the names first, and confirm (nil with
// --yes) asks once for all of them. It goes on when one fails, and returns the
// errors together.
func (s *Instances) RemoveAll(purge bool, show func(names []domain.Name), confirm Confirm) ([]RemoveOutcome, error) {
	names, err := s.Names(purge)
	if err != nil || len(names) == 0 {
		return nil, err
	}
	if show != nil {
		show(names)
	}
	if purge && confirm != nil &&
		!confirm("Delete these instances (logins, history, settings)? Type yes to confirm:", "yes") {
		return nil, domain.ErrAborted
	}
	var out []RemoveOutcome
	var errs []error
	for _, name := range names {
		o, err := s.remove(name, purge, nil)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		out = append(out, o)
	}
	return out, errors.Join(errs...)
}

// Prune deletes the config folders of removed instances. show is called with
// the folders first; confirm is nil with --yes. It returns the deleted folders.
func (s *Instances) Prune(show func(dirs []string), confirm Confirm) ([]string, error) {
	orphans, err := s.Orphans()
	if err != nil || len(orphans) == 0 {
		return nil, err
	}
	dirs := make([]string, len(orphans))
	for i, n := range orphans {
		dirs[i] = s.Configs.Dir(n)
	}
	if show != nil {
		show(dirs)
	}
	if confirm != nil && !confirm("Delete these folders (logins, history, settings)? Type yes to confirm:", "yes") {
		return nil, domain.ErrAborted
	}
	var deleted []string
	for i, n := range orphans {
		if err := s.Configs.Delete(n); err != nil {
			return deleted, err
		}
		deleted = append(deleted, dirs[i])
	}
	return deleted, nil
}

// ---- env / run ------------------------------------------------------------------

// EnvTarget is what a shell should point the plain command of an AI at.
type EnvTarget struct {
	// Unset lists the AIs to point back at their original. Empty for an
	// instance.
	Unset []*domain.Tool
	// Name and ConfigDir are the instance to use.
	Name      domain.Name
	ConfigDir string
}

// Env resolves what 'env' prints a shell line for: an instance, or with an
// original's name or unset, going back to the original. Unset without a name
// means every AI.
func (s *Instances) Env(raw string, unset bool) (EnvTarget, error) {
	if unset && raw == "" {
		return EnvTarget{Unset: domain.Tools}, nil
	}
	if t := domain.ToolByID(raw); t != nil {
		return EnvTarget{Unset: []*domain.Tool{t}}, nil
	}
	name, err := s.instance(raw)
	if err != nil {
		return EnvTarget{}, err
	}
	if unset {
		return EnvTarget{Unset: []*domain.Tool{name.Tool()}}, nil
	}
	return EnvTarget{Name: name, ConfigDir: s.Configs.Dir(name)}, nil
}

// Run starts an instance and returns the AI's exit code. An original runs
// with its config variable unset, as if it was typed in a fresh shell.
func (s *Instances) Run(ctx context.Context, raw string, args []string) (int, error) {
	if raw == "" {
		return 1, errors.New("usage: ai-instances run <name> [args...]")
	}
	target := RunTarget{Tool: domain.ToolByID(raw)}
	if target.Tool == nil {
		name, err := s.instance(raw)
		if err != nil {
			return 1, err
		}
		target = RunTarget{Tool: name.Tool(), ConfigDir: s.Configs.Dir(name), Instance: string(name)}
	}
	if !s.available(target.Tool) {
		return 127, domain.Errorf(domain.ErrToolMissing, "%s is not on PATH. Install %s first: %s",
			target.Tool.ID, target.Tool.Label, target.Tool.InstallURL)
	}
	return s.Runner.Run(ctx, target, args)
}
