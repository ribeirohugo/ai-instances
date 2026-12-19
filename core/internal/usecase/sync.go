package usecase

import (
	"cmp"
	"fmt"
	"slices"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// ---- sync ---------------------------------------------------------------------------
// Copies parts of a setup from one instance (or the original) into another
// after they were created: the files create --copy-config copies, and each
// skill, agent or command on its own. Never logins, history or sessions,
// and never into an original.

// SyncState says how an item of the source compares with the target.
type SyncState string

// States of a sync item, in the order they are listed.
const (
	// SyncDifferent: both have it, and they differ.
	SyncDifferent SyncState = "different"
	// SyncMissing: only the source has it; copying adds it to the target.
	SyncMissing SyncState = "missing"
	// SyncExtra: only the target has it; sync leaves it alone.
	SyncExtra SyncState = "extra"
	// SyncSame: both have the same.
	SyncSame SyncState = "same"
)

var syncOrder = []SyncState{SyncDifferent, SyncMissing, SyncExtra, SyncSame}

// Copyable reports whether sync can copy an item in this state.
func (st SyncState) Copyable() bool { return st == SyncDifferent || st == SyncMissing }

// SyncItem is a file of the AI's CopyItems, or one entry of its folders
// (skills/review), as a slash-separated path in the config folder.
type SyncItem struct {
	Path  string
	State SyncState
}

// SyncPlan compares what sync can copy from From to To.
type SyncPlan struct {
	From, To       domain.Name
	FromDir, ToDir string
	Items          []SyncItem
}

// Copyable are the items that differ or that only the source has.
func (p *SyncPlan) Copyable() []string {
	var out []string
	for _, i := range p.Items {
		if i.State.Copyable() {
			out = append(out, i.Path)
		}
	}
	return out
}

func (s *Instances) syncPair(fromRaw, toRaw string) (from, to domain.Name, fromDir string, err error) {
	if from, err = domain.ParseTarget(fromRaw); err != nil {
		return "", "", "", err
	}
	if to, err = domain.ParseTarget(toRaw); err != nil {
		return "", "", "", err
	}
	if to.IsMain() {
		return "", "", "", errMain(to.Tool(), "copy into")
	}
	if to, err = s.instance(toRaw); err != nil {
		return "", "", "", err
	}
	if err := sameTool(from, to, "synced"); err != nil {
		return "", "", "", err
	}
	if from == to {
		return "", "", "", domain.Errorf(domain.ErrExists, "'%s' is both the source and the target", from)
	}
	fromDir = s.configDir(from)
	if !s.Configs.DirExists(fromDir) {
		return "", "", "", domain.Errorf(domain.ErrNotFound, "source config folder not found: %s", fromDir)
	}
	return from, to, fromDir, nil
}

// SyncPlan compares what sync can copy from one instance, or an original,
// into another instance of the same AI. It changes nothing.
func (s *Instances) SyncPlan(fromRaw, toRaw string) (*SyncPlan, error) {
	from, to, fromDir, err := s.syncPair(fromRaw, toRaw)
	if err != nil {
		return nil, err
	}
	tool := to.Tool()
	items := tool.CopyItems
	if tool.Share != "" && from.IsMain() && s.Configs.Shares(to) {
		// The target loads the original's file already: a copy would say everything twice.
		items = slices.DeleteFunc(slices.Clone(items), func(i string) bool { return i == tool.Share })
	}
	plan := &SyncPlan{From: from, To: to, FromDir: fromDir, ToDir: s.Configs.Dir(to)}
	inFrom, err := s.Configs.Entries(fromDir, items)
	if err != nil {
		return nil, err
	}
	inTo, err := s.Configs.Entries(plan.ToDir, items)
	if err != nil {
		return nil, err
	}
	for _, p := range inFrom {
		state := SyncMissing
		if slices.Contains(inTo, p) {
			same, err := s.Configs.SameItem(from, fromDir, to, p)
			if err != nil {
				return nil, err
			}
			state = SyncDifferent
			if same {
				state = SyncSame
			}
		}
		plan.Items = append(plan.Items, SyncItem{Path: p, State: state})
	}
	for _, p := range inTo {
		if !slices.Contains(inFrom, p) {
			plan.Items = append(plan.Items, SyncItem{Path: p, State: SyncExtra})
		}
	}
	slices.SortFunc(plan.Items, func(a, b SyncItem) int {
		return cmp.Or(cmp.Compare(slices.Index(syncOrder, a.State), slices.Index(syncOrder, b.State)), cmp.Compare(a.Path, b.Path))
	})
	return plan, nil
}

// Sync copies items (paths of SyncPlan), or with all every item that
// differs or is missing, from one instance or original into another
// instance. Each replaces what the target had. The target keeps its own name
// badge and whether it loads the original's instructions. It returns the
// items it copied; those that are the same already are skipped.
func (s *Instances) Sync(fromRaw, toRaw string, items []string, all bool) ([]string, error) {
	if all == (len(items) > 0) {
		return nil, fmt.Errorf("give what to copy, or --all, not both (see what differs: ai-instances sync %s %s)", fromRaw, toRaw)
	}
	plan, err := s.SyncPlan(fromRaw, toRaw)
	if err != nil {
		return nil, err
	}
	todo := plan.Copyable()
	if !all {
		todo = nil
		for _, want := range items {
			i := slices.IndexFunc(plan.Items, func(i SyncItem) bool { return i.Path == want })
			switch {
			case i < 0 || plan.Items[i].State == SyncExtra:
				return nil, domain.Errorf(domain.ErrNotFound, "'%s' is not something sync can copy from '%s' (see: ai-instances sync %s %s)",
					want, plan.From, plan.From, plan.To)
			case plan.Items[i].State.Copyable() && !slices.Contains(todo, want):
				todo = append(todo, want)
			}
		}
	}

	from, to, tool := plan.From, plan.To, plan.To.Tool()
	hadBadge := tool.Badge && s.Configs.HasBadge(to)
	shared := tool.Share != "" && s.Configs.Shares(to)
	var copied []string
	for _, item := range todo {
		if err := s.Configs.Replace(plan.FromDir, to, item); err != nil {
			return copied, err
		}
		copied = append(copied, item)
	}
	if tool.Badge && slices.Contains(copied, "settings.json") {
		if !from.IsMain() {
			if err := s.Configs.MoveBadge(from, to); err != nil {
				return copied, err
			}
		}
		if hadBadge {
			if _, _, err := s.Configs.AddBadge(to); err != nil {
				return copied, err
			}
		}
	}
	if tool.Share != "" && slices.Contains(copied, tool.Share) {
		if shared {
			_, _, err = s.Configs.AddShare(to)
		} else {
			_, _, err = s.Configs.RemoveShare(to)
		}
		if err != nil {
			return copied, err
		}
	}
	return copied, nil
}
