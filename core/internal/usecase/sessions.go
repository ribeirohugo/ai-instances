package usecase

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"

	"github.com/ribeirohugo/ai-instances/core/internal/domain"
)

// SessionQuery picks the sessions 'sessions ls' shows.
type SessionQuery struct {
	// Instance is an instance or an original; empty means all of them.
	Instance string
	// Removed also looks in the config folders of removed instances, when
	// Instance is empty.
	Removed bool
	// Project keeps the sessions that ran in this folder or below it.
	Project string
	// Search keeps the sessions whose prompts or replies contain it (case
	// ignored). It reads every transcript in full, so it is slower.
	Search string
	// Limit keeps the newest ones (0: all).
	Limit int
}

// SessionResult is one session in a list, with what a search found in it.
type SessionResult struct {
	domain.Session
	SearchHit
}

// searchWorkers is how many transcripts a search reads at once.
const searchWorkers = 8

// sessionOwner parses an instance name for reading its sessions: an
// original, an instance, or a removed one whose config folder is left.
func (s *Instances) sessionOwner(raw string) (domain.Name, error) {
	name, err := domain.ParseTarget(raw)
	if err != nil {
		return "", err
	}
	if !name.IsMain() && !s.managed(name) && !s.Configs.Exists(name) {
		return "", errNoInstance(raw, true)
	}
	return name, nil
}

// sessionsOf lists the sessions of one instance.
func (s *Instances) sessionsOf(name domain.Name) ([]domain.Session, error) {
	list, err := s.Sessions.List(name.Tool(), s.configDir(name))
	if err != nil {
		return nil, fmt.Errorf("could not read the sessions of %s: %w", name, err)
	}
	for i := range list {
		list[i].Instance = name
	}
	return list, nil
}

// ListSessions returns the sessions that match q, newest first.
func (s *Instances) ListSessions(q SessionQuery) ([]SessionResult, error) {
	var owners []domain.Name
	if q.Instance != "" {
		name, err := s.sessionOwner(q.Instance)
		if err != nil {
			return nil, err
		}
		owners = []domain.Name{name}
	} else {
		names, err := s.Names(q.Removed)
		if err != nil {
			return nil, err
		}
		for _, t := range s.toolsInUse(names) {
			owners = append(owners, t.MainName())
			for _, n := range names {
				if n.Tool() == t {
					owners = append(owners, n)
				}
			}
		}
	}

	var all []domain.Session
	for _, n := range owners {
		list, err := s.sessionsOf(n)
		if err != nil {
			return nil, err
		}
		for _, sess := range list {
			if q.Project == "" || inFolder(sess.Cwd, q.Project) {
				all = append(all, sess)
			}
		}
	}
	sort.SliceStable(all, func(i, j int) bool { return all[i].Updated.After(all[j].Updated) })

	out := make([]SessionResult, 0, len(all))
	if q.Search == "" {
		for _, sess := range all {
			out = append(out, SessionResult{Session: sess})
		}
	} else {
		hits := s.search(all, q.Search)
		for i, sess := range all {
			if hits[i].Matches > 0 {
				out = append(out, SessionResult{Session: sess, SearchHit: hits[i]})
			}
		}
	}
	if q.Limit > 0 && len(out) > q.Limit {
		out = out[:q.Limit]
	}
	return out, nil
}

// search reads the transcripts a few at a time. A transcript that cannot be
// read counts as no match.
func (s *Instances) search(list []domain.Session, query string) []SearchHit {
	hits := make([]SearchHit, len(list))
	jobs := make(chan int)
	var wg sync.WaitGroup
	for range min(searchWorkers, len(list)) {
		wg.Go(func() {
			for i := range jobs {
				hits[i], _ = s.Sessions.Search(list[i].Instance.Tool(), list[i].File, query)
			}
		})
	}
	for i := range list {
		jobs <- i
	}
	close(jobs)
	wg.Wait()
	return hits
}

// inFolder reports whether dir is root or a folder below it.
func inFolder(dir, root string) bool {
	if dir == "" {
		return false
	}
	dir, root = filepath.Clean(dir), filepath.Clean(root)
	if runtime.GOOS == "windows" {
		dir, root = strings.ToLower(dir), strings.ToLower(root)
	}
	if dir == root {
		return true
	}
	if !strings.HasSuffix(root, string(filepath.Separator)) {
		root += string(filepath.Separator)
	}
	return strings.HasPrefix(dir, root)
}

// FindSession returns the session of an instance whose ID is id or starts with it.
func (s *Instances) FindSession(raw, id string) (domain.Session, error) {
	name, err := s.sessionOwner(raw)
	if err != nil {
		return domain.Session{}, err
	}
	prefix, err := domain.ParseSessionPrefix(id)
	if err != nil {
		return domain.Session{}, err
	}
	list, err := s.sessionsOf(name)
	if err != nil {
		return domain.Session{}, err
	}
	var found []domain.Session
	for _, sess := range list {
		if sess.ID == prefix {
			return sess, nil
		}
		if strings.HasPrefix(sess.ID, prefix) {
			found = append(found, sess)
		}
	}
	switch len(found) {
	case 0:
		return domain.Session{}, domain.Errorf(domain.ErrNotFound,
			"%s has no session '%s' (see: ai-instances sessions %s)", name, id, name)
	case 1:
		return found[0], nil
	}
	return domain.Session{}, domain.Errorf(domain.ErrInvalidSession,
		"'%s' matches %d sessions of %s; give more of the id", id, len(found), name)
}

// Transcript returns a session with its entries. Tool inputs and results are
// cut to maxText characters (0: never).
func (s *Instances) Transcript(raw, id string, maxText int) (domain.Transcript, error) {
	sess, err := s.FindSession(raw, id)
	if err != nil {
		return domain.Transcript{}, err
	}
	entries, err := s.Sessions.Read(sess.Instance.Tool(), sess.File, maxText)
	if err != nil {
		return domain.Transcript{}, fmt.Errorf("could not read %s: %w", sess.File, err)
	}
	return domain.Transcript{Session: sess, Entries: entries}, nil
}

// ResumeInput are the options of 'sessions resume'.
type ResumeInput struct {
	Instance string
	ID       string
	// Fork continues in a new session, leaving this one as it is.
	Fork bool
	// Args are more arguments for the AI.
	Args []string
}

// ResumeSession starts the instance in the folder the session ran in,
// continuing it. It returns the AI's exit code.
func (s *Instances) ResumeSession(ctx context.Context, in ResumeInput) (int, error) {
	target := RunTarget{Tool: domain.ToolByID(in.Instance)}
	if target.Tool == nil {
		name, err := s.instance(in.Instance)
		if err != nil {
			if errors.Is(err, domain.ErrNotFound) && s.Configs.Exists(domain.Name(in.Instance)) {
				return 1, fmt.Errorf("'%s' was removed; restore it first (ai-instances create %s)", in.Instance, in.Instance)
			}
			return 1, err
		}
		target = RunTarget{Tool: name.Tool(), ConfigDir: s.Configs.Dir(name), Instance: string(name)}
	}
	if _, ok := target.Tool.ResumeArgs("", in.Fork); !ok {
		return 1, fmt.Errorf("%s cannot fork a session; resume it without --fork", target.Tool.Label)
	}
	if !s.available(target.Tool) {
		return 127, domain.Errorf(domain.ErrToolMissing, "%s is not on PATH. Install %s first: %s",
			target.Tool.ID, target.Tool.Label, target.Tool.InstallURL)
	}
	sess, err := s.FindSession(in.Instance, in.ID)
	if err != nil {
		return 1, err
	}
	if sess.Cwd == "" || !s.Configs.DirExists(sess.Cwd) {
		return 1, domain.Errorf(domain.ErrNotFound,
			"the folder session %s ran in no longer exists: %s", sess.ShortID(), sess.Cwd)
	}
	target.Dir = sess.Cwd
	args, _ := target.Tool.ResumeArgs(sess.ID, in.Fork)
	return s.Runner.Run(ctx, target, append(args, in.Args...))
}

// DeleteSessions deletes sessions of an instance, an original included: the
// AI owns them, not ai-instances, so this is only done on request. Sessions
// open in a running AI are refused. show is called with the sessions
// first; confirm (nil with --yes) asks once for all of them. It returns the
// deleted sessions.
func (s *Instances) DeleteSessions(raw string, ids []string, show func([]domain.Session), confirm Confirm) ([]domain.Session, error) {
	if len(ids) == 0 {
		return nil, errors.New("usage: ai-instances sessions rm <name> <id> [<id> ...]")
	}
	name, err := s.sessionOwner(raw)
	if err != nil {
		return nil, err
	}
	var list []domain.Session
	seen := map[string]bool{}
	for _, id := range ids {
		sess, err := s.FindSession(raw, id)
		if err != nil {
			return nil, err
		}
		if sess.Live {
			return nil, domain.Errorf(domain.ErrSessionLive,
				"session %s is open in a running %s; close it first", sess.ShortID(), name.Tool().Label)
		}
		if !seen[sess.ID] {
			seen[sess.ID] = true
			list = append(list, sess)
		}
	}
	if show != nil {
		show(list)
	}
	if confirm != nil {
		what := "this session"
		if len(list) > 1 {
			what = fmt.Sprintf("these %d sessions", len(list))
		}
		if !confirm(fmt.Sprintf("Delete %s of %s for good? Type yes to confirm:", what, name), "yes") {
			return nil, domain.ErrAborted
		}
	}
	var deleted []domain.Session
	for _, sess := range list {
		if _, err := s.Sessions.Delete(name.Tool(), s.configDir(name), sess); err != nil {
			return deleted, fmt.Errorf("could not delete session %s: %w", sess.ShortID(), err)
		}
		deleted = append(deleted, sess)
	}
	return deleted, nil
}
