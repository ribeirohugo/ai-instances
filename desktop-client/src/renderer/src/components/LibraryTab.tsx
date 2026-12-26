import AddRounded from '@mui/icons-material/AddRounded'
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Link,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography
} from '@mui/material'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { LIBRARY_FOLDERS, LIBRARY_KINDS, libraryNameProblem, statesFor, type LibraryKind, type LibraryState } from '../../../shared/library'
import type { Library, LibraryItem } from '../../../shared/types'
import { api } from '../api'
import { forgetDraft } from '../drafts'
import { cleanError, tildePath } from '../format'
import { dateLocale, msg, t, tm, tn } from '../i18n'
import { useStore } from '../store'
import { BackIcon, ChoiceDialog, Mono } from './common'
import { ConfigEditor } from './ConfigEditor'

const TITLES: Record<LibraryKind, string> = { skill: msg('Skills'), agent: msg('Agents'), command: msg('Commands') }
const NEW: Record<LibraryKind, string> = { skill: msg('New skill'), agent: msg('New agent'), command: msg('New command') }
const STATES: Record<LibraryState, string> = {
  on: msg('On'),
  'name-only': msg('Name only'),
  'user-invocable-only': msg('Only when you type it'),
  off: msg('Off')
}
const HINT = msg('The description at the top says when to use it, and is in the context of every session. The text below it is loaded only when it is used.')

function tokens(n: number): string {
  return tn(n, '~{n} token', '~{n} tokens', { n: n.toLocaleString(dateLocale()) })
}

const total = (items: LibraryItem[]): number => items.reduce((sum, i) => sum + i.tokens, 0)

/** Asks for the name and the description of a new one. The editor then opens for the rest. */
function NewDialog({ instance, kind, onClose, onCreated }: { instance: string; kind: LibraryKind; onClose: () => void; onCreated: (file: string) => void }): ReactNode {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const problem = name ? libraryNameProblem(name) : null
  const ready = !!name && !problem && !!description.trim() && !busy

  const create = async (): Promise<void> => {
    setBusy(true)
    try {
      onCreated(await api.createLibraryItem(instance, kind, name, description))
    } catch (err) {
      setError(cleanError(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) void create()
        }}
      >
        <DialogTitle sx={{ fontWeight: 600 }}>{t(NEW[kind])}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              autoFocus
              size="small"
              label={t('Name')}
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              error={!!problem}
              helperText={problem && tm(problem)}
              slotProps={{ htmlInput: { dir: 'ltr', spellCheck: false } }}
            />
            <TextField
              size="small"
              multiline
              minRows={2}
              label={t('Description')}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              helperText={t('Says when to use it. Keep it short: it is in the context of every session.')}
            />
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button type="submit" variant="contained" disabled={!ready}>
            {t('Create')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}

/** The skills, agents and commands of an instance, what they add to every session, and an editor for each. */
export function LibraryTab({ name }: { name: string }): ReactNode {
  const { system, notify } = useStore()
  const [library, setLibrary] = useState<Library | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [creating, setCreating] = useState<LibraryKind | null>(null)
  const [deleting, setDeleting] = useState<LibraryItem | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      api.getLibrary(name).then(
        (l) => {
          setLibrary(l)
          setError(null)
        },
        (err: unknown) => setError(cleanError(err))
      ),
    [name]
  )

  // Again when the editor closes, and when the window is back: they can change outside the app.
  useEffect(() => {
    if (open) return
    void load()
    const onFocus = (): void => void load()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [load, open])

  const change = async (work: () => Promise<Library>): Promise<boolean> => {
    setBusy(true)
    try {
      setLibrary(await work())
      return true
    } catch (err) {
      notify(cleanError(err), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  const remove = async (item: LibraryItem): Promise<void> => {
    setDeleting(null)
    if (!(await change(() => api.deleteLibraryItem(name, item.file)))) return
    forgetDraft(name, item.file)
    notify(t('Deleted {names}', { names: item.name }), 'success')
  }

  if (open) {
    return (
      <Stack spacing={1.5} sx={{ alignItems: 'stretch' }}>
        <Box>
          <Button size="small" startIcon={<BackIcon />} onClick={() => setOpen(null)}>
            {t('Skills & agents')}
          </Button>
        </Box>
        {/* Claude Code notices a change in these files on its own, so running is no concern. */}
        <ConfigEditor key={open} name={name} info={{ file: open, kind: 'text', hint: HINT, placeholder: '' }} running={false} />
      </Stack>
    )
  }
  if (error) return <Alert severity="error">{error}</Alert>
  if (!library) return <Skeleton variant="rounded" height={200} />

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="subtitle2">{t('{tokens} in every session', { tokens: tokens(total(library.items)) })}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {t(
            'Claude Code lists these with their descriptions in the context of every session, and loads the rest of each only when it is used. The numbers are estimates, and do not count plugins, projects or what is built in.'
          )}
        </Typography>
      </Box>

      {LIBRARY_KINDS.map((kind) => {
        const items = library.items.filter((i) => i.kind === kind)
        const link = library.links[kind]
        return (
          <Paper key={kind} sx={{ border: 1, borderColor: 'divider' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 2, py: 1 }}>
              <Typography variant="subtitle2" sx={{ flex: 1 }}>
                {t(TITLES[kind])}
                {items.length > 0 && (
                  <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>
                    {' '}
                    · {items.length} · {tokens(total(items))}
                  </Typography>
                )}
              </Typography>
              <Button size="small" startIcon={<AddRounded />} disabled={!!link || busy} onClick={() => setCreating(kind)}>
                {t(NEW[kind])}
              </Button>
            </Stack>
            {link && (
              <Alert severity="info" sx={{ mx: 2, mb: 1 }}>
                {tm(`${LIBRARY_FOLDERS[kind]} is a link to ${tildePath(link, system?.home)}. Change it there`)}
              </Alert>
            )}
            {items.map((item) => (
              <Stack key={item.file} direction="row" spacing={1.5} sx={{ alignItems: 'center', px: 2, py: 1, borderTop: 1, borderColor: 'divider' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Link component="button" underline="hover" onClick={() => setOpen(item.file)} sx={{ textAlign: 'start', minWidth: 0 }}>
                      <Mono sx={{ wordBreak: 'break-all' }}>{item.name}</Mono>
                    </Link>
                    {item.manual && item.state === 'on' && <Chip size="small" variant="outlined" label={t(STATES['user-invocable-only'])} />}
                  </Stack>
                  <Typography
                    variant="caption"
                    title={item.description}
                    sx={{ color: 'text.secondary', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}
                  >
                    <bdi>{item.description}</bdi>
                  </Typography>
                  {item.ignored && (
                    <Typography variant="caption" component="div" sx={{ color: 'warning.main' }}>
                      {t('Claude Code ignores it: an agent needs a name and a description at the top of its file.')}
                    </Typography>
                  )}
                </Box>
                <Typography variant="caption" sx={{ color: item.tokens ? 'text.secondary' : 'text.disabled', whiteSpace: 'nowrap' }}>
                  {item.tokens ? tokens(item.tokens) : '—'}
                </Typography>
                <Select
                  size="small"
                  value={item.state}
                  disabled={busy || item.ignored}
                  onChange={(e) => void change(() => api.setLibraryState(name, item.file, e.target.value))}
                  sx={{ width: 190, fontSize: 13 }}
                  slotProps={{ input: { 'aria-label': item.name } }}
                >
                  {statesFor(kind).map((s) => (
                    <MenuItem key={s} value={s}>
                      {t(STATES[s])}
                    </MenuItem>
                  ))}
                </Select>
                <Tooltip title={t('Delete')}>
                  <span>
                    <IconButton size="small" disabled={busy || !!link} aria-label={t('Delete {name}', { name: item.name })} onClick={() => setDeleting(item)}>
                      <DeleteOutlineRounded fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>
            ))}
          </Paper>
        )
      })}

      {creating && (
        <NewDialog
          instance={name}
          kind={creating}
          onClose={() => setCreating(null)}
          onCreated={(file) => {
            setCreating(null)
            setOpen(file)
          }}
        />
      )}
      {deleting && (
        <ChoiceDialog
          title={t('Delete {name}', { name: deleting.name })}
          onClose={() => setDeleting(null)}
          choices={[{ label: t('Delete'), main: true, danger: true, onClick: () => void remove(deleting) }]}
        >
          <Typography variant="body2">
            {deleting.link
              ? t('It is a link to another place. Only the link is deleted.')
              : deleting.kind === 'skill'
                ? t('Its folder, with every file in it, moves to the trash of your computer.')
                : t('Its file moves to the trash of your computer.')}
          </Typography>
        </ChoiceDialog>
      )}
    </Stack>
  )
}
