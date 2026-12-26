import FolderOpenOutlined from '@mui/icons-material/FolderOpenOutlined'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  createFilterOptions,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  InputAdornment,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from '@mui/material'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { actionCommand, getAction, type ActionId } from '../../../shared/actions'
import {
  EFFORTS,
  isWorktreeName,
  isModelName,
  launchArgs,
  MAX_TASK,
  modelArgs,
  MODELS,
  NO_LAUNCH_OPTIONS,
  PERMISSION_MODES,
  promptArgs,
  SKIP_PERMISSIONS,
  taskPrompt,
  TOOL_EFFORTS,
  type LaunchOptions,
  type PermissionMode
} from '../../../shared/launch'
import { labelOf, labelProblem, toolFor } from '../../../shared/names'
import { startSessionCommand } from '../../../shared/planSession'
import { otherInstanceFor, ruleFor } from '../../../shared/projects'
import { nextStart, type ScheduleWhen } from '../../../shared/schedule'
import { TOOLS, type ToolId } from '../../../shared/tools'
import type { CreateSource, ProjectInfo, StartOptions } from '../../../shared/types'
import { api, SEP } from '../api'
import { commandLine, dateTimeInput, dayTime, formatSize, shellArg, tildePath, untilTime } from '../format'
import { msg, rich, t, tm, tn } from '../i18n'
import { useStore } from '../store'
import { ChoiceDialog, EquivalentCommand, Mono } from './common'
import { WHEN_LABELS } from './ProjectSchedules'

function useSubmit(): [boolean, (work: () => Promise<boolean>) => Promise<void>] {
  const { closeDialog } = useStore()
  const [busy, setBusy] = useState(false)
  const run = async (work: () => Promise<boolean>): Promise<void> => {
    setBusy(true)
    try {
      if (await work()) closeDialog()
    } finally {
      setBusy(false)
    }
  }
  return [busy, run]
}

function Frame({
  title,
  children,
  onSubmit,
  submitLabel,
  busy,
  disabled,
  danger
}: {
  title: string
  children: ReactNode
  onSubmit: () => void
  submitLabel: string
  busy: boolean
  disabled?: boolean
  danger?: boolean
}): ReactNode {
  const { closeDialog } = useStore()
  return (
    <Dialog
      open
      onClose={() => !busy && closeDialog()}
      fullWidth
      maxWidth="sm"
      slotProps={{
        paper: {
          component: 'form',
          onSubmit: (e: FormEvent) => {
            e.preventDefault()
            if (!busy && !disabled) onSubmit()
          }
        }
      }}
    >
      <DialogTitle sx={{ fontWeight: 600 }}>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 0.5 }}>
          {children}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={closeDialog} disabled={busy}>
          {t('Cancel')}
        </Button>
        <Button type="submit" variant="contained" color={danger ? 'error' : 'primary'} disabled={busy || disabled}>
          {busy ? t('Working…') : submitLabel}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

/** Edits the part of a name after the AI, which is fixed. */
function NameField({
  tool,
  value,
  onChange,
  problem,
  label = t('Name')
}: {
  tool: ToolId
  value: string
  onChange: (v: string) => void
  problem: string | null
  label?: string
}): ReactNode {
  const touched = value.length > 0
  return (
    <TextField
      autoFocus
      fullWidth
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
      error={touched && !!problem}
      helperText={
        touched && problem ? (
          tm(problem)
        ) : value ? (
          <>
            {t('Command')} <Mono>{`${tool}-${value}`}</Mono> · {t('Config folder')} <Mono>{`~${SEP}.ai-instances${SEP}${tool}-${value}`}</Mono>
          </>
        ) : (
          t('Lowercase letters, digits and dashes, e.g. work, personal, client-a')
        )
      }
      slotProps={{
        input: { startAdornment: <InputAdornment position="start">{tool}-</InputAdornment> },
        htmlInput: { spellCheck: false, autoComplete: 'off' }
      }}
    />
  )
}

function CreateDialog({ from }: { from?: string }): ReactNode {
  const { active, managed: allManaged, removed, create, system } = useStore()
  const [toolId, setToolId] = useState<ToolId>(from ? toolFor(from).id : 'claude')
  const [label, setLabel] = useState('')
  const [kind, setKind] = useState<CreateSource['kind']>(from ? 'instance' : 'empty')
  const [chosen, setSource] = useState(from ?? '')
  // The list may still be loading when the dialog opens.
  const tool = toolFor(toolId)
  const managed = allManaged.filter((i) => i.tool === toolId)
  const source = managed.some((i) => i.name === chosen) ? chosen : (managed[0]?.name ?? '')
  const name = label ? `${toolId}-${label}` : ''
  const [badge, setBadge] = useState(true)
  const [share, setShare] = useState(true)
  const [startAfter, setStartAfter] = useState(true)
  const [busy, submit] = useSubmit()

  const problem = labelProblem(toolId, label, active.map((i) => i.name))
  const kept = removed.some((i) => i.name === name)
  const src: CreateSource = kind === 'instance' ? { kind, name: source } : { kind }
  const args = ['create', name || `${toolId}-<name>`]
  if (kind === 'original') args.push('--copy-config')
  if (kind === 'instance') args.push('--from', source)
  if (tool.badge && !badge) args.push('--no-badge')
  if (tool.share && !share) args.push('--no-share')
  const sharePath = `~/${tool.mainDir}/${tool.share}`

  return (
    <Frame
      title={t('Create instance')}
      submitLabel={startAfter ? t('Create and open') : t('Create')}
      busy={busy}
      disabled={!!problem || (kind === 'instance' && !source)}
      onSubmit={() => void submit(() => create({ name, source: src, badge: badge || !tool.badge, share: share || !tool.share }, startAfter))}
    >
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {t('A new instance with its own command, login, settings and history. Log in the first time you start it.')}
      </Typography>
      <ToggleButtonGroup
        exclusive
        fullWidth
        size="small"
        value={toolId}
        onChange={(_e, v: ToolId | null) => {
          if (!v) return
          setToolId(v)
          if (kind === 'instance') setKind('empty')
        }}
        aria-label={t('AI')}
      >
        {TOOLS.map((ai) => (
          <ToggleButton key={ai.id} value={ai.id}>
            {ai.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {system && !system.tools[toolId] && (
        <Alert severity="warning">
          {rich('{ai} ({command}) was not found on this computer. Install it first.', { ai: tool.label, command: <Mono>{toolId}</Mono> })}
        </Alert>
      )}
      {tool.loginNote && <Alert severity="info">{t(tool.loginNote)}</Alert>}
      <NameField tool={toolId} value={label} onChange={setLabel} problem={problem} />
      {kept && !problem && (
        <Alert severity="info">
          {rich('A config folder kept from a removed {name} instance exists. It will be reused, with its login and history.', { name: <Mono>{name}</Mono> })}
        </Alert>
      )}

      <Box>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
          {t('Start from')}
        </Typography>
        <RadioGroup value={kind} onChange={(e) => setKind(e.target.value as CreateSource['kind'])}>
          <FormControlLabel value="empty" control={<Radio size="small" />} label={<Typography variant="body2">{t('An empty configuration')}</Typography>} />
          <FormControlLabel
            value="original"
            control={<Radio size="small" />}
            label={
              <Typography variant="body2">
                {rich('A copy of my original {folder} setup', { folder: <Mono>~/{tool.mainDir}</Mono> })}
              </Typography>
            }
          />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <FormControlLabel
              value="instance"
              disabled={managed.length === 0}
              control={<Radio size="small" />}
              label={<Typography variant="body2">{t('A copy of another instance')}</Typography>}
            />
            <Select size="small" value={source} disabled={kind !== 'instance' || managed.length === 0} onChange={(e) => setSource(e.target.value)} sx={{ minWidth: 180 }}>
              {managed.map((i) => (
                <MenuItem key={i.name} value={i.name}>
                  {i.name}
                </MenuItem>
              ))}
            </Select>
          </Box>
        </RadioGroup>
        {kind !== 'empty' && (
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5 }}>
            {kind === 'original' && tool.share && share
              ? t('Copies {list}, except {file}, which it loads from your original instead.', { list: t(tool.copies), file: tool.share })
              : t('Copies {list}.', { list: t(tool.copies) })}{' '}
            {t('Logins and history are never copied.')}
          </Typography>
        )}
      </Box>

      <Box>
        {tool.badge && (
          <FormControlLabel
            control={<Checkbox size="small" checked={badge} onChange={(e) => setBadge(e.target.checked)} />}
            label={<Typography variant="body2">{t('Show the instance name inside {ai} (status line and startup message)', { ai: tool.label })}</Typography>}
          />
        )}
        {tool.share && (
          <FormControlLabel
            control={<Checkbox size="small" checked={share} onChange={(e) => setShare(e.target.checked)} />}
            label={
              <Typography variant="body2">
                {rich('Load my original {file} too, so instructions I give my original apply here as well', { file: <Mono>{sharePath}</Mono> })}
              </Typography>
            }
          />
        )}
        <FormControlLabel
          control={<Checkbox size="small" checked={startAfter} onChange={(e) => setStartAfter(e.target.checked)} />}
          label={<Typography variant="body2">{t('Open it in a terminal when created')}</Typography>}
        />
      </Box>

      <EquivalentCommand command={commandLine(args)} />
    </Frame>
  )
}

function RenameDialog({ name }: { name: string }): ReactNode {
  const { instances, running, rename } = useStore()
  const tool = toolFor(name).id
  const [label, setLabel] = useState(labelOf(name))
  const [busy, submit] = useSubmit()
  const all = (instances ?? []).map((i) => i.name)
  const value = `${tool}-${label}`
  const problem = value === name ? t('Enter a new name') : labelProblem(tool, label, all)
  const isRunning = (running[name]?.length ?? 0) > 0
  return (
    <Frame title={t('Rename {name}', { name })} submitLabel={t('Rename')} busy={busy} disabled={!!problem || isRunning} onSubmit={() => void submit(() => rename(name, value))}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {t('Renames the command and moves the config folder, with its history and settings. A login kept in the system keychain may not follow: log in again if it asks.')}
      </Typography>
      {isRunning && <Alert severity="warning">{t('This instance is running. Close it first: its config folder cannot be moved while in use.')}</Alert>}
      <NameField tool={tool} value={label} onChange={setLabel} problem={problem} label={t('New name')} />
      <EquivalentCommand command={commandLine(['rename', name, label ? value : '<new>'])} />
    </Frame>
  )
}

function CloneDialog({ name }: { name: string }): ReactNode {
  const { instances, clone } = useStore()
  const tool = toolFor(name)
  const original = name === tool.id
  const [label, setLabel] = useState(original ? 'copy' : `${labelOf(name)}-copy`)
  const [busy, submit] = useSubmit()
  const value = `${tool.id}-${label}`
  const problem = labelProblem(tool.id, label, (instances ?? []).map((i) => i.name))
  return (
    <Frame title={t('Clone {name}', { name })} submitLabel={t('Clone')} busy={busy} disabled={!!problem} onSubmit={() => void submit(() => clone(name, value))}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {rich('Creates a new instance with a copy of the setup of {source}: {list}. The login and history are not copied.', {
          source: <Mono>{original ? `~/${tool.mainDir}` : name}</Mono>,
          list: t(tool.copies)
        })}
      </Typography>
      <NameField tool={tool.id} value={label} onChange={setLabel} problem={problem} label={t('New instance name')} />
      <EquivalentCommand command={commandLine(['clone', name, label ? value : '<new>'])} />
    </Frame>
  )
}

function DeleteDialog({ names }: { names: string[] }): ReactNode {
  const { instances, running, remove, system } = useStore()
  const [purge, setPurge] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [busy, submit] = useSubmit()
  const list = (instances ?? []).filter((i) => names.includes(i.name))
  const size = list.reduce((n, i) => n + i.sizeBytes, 0)
  const runningNames = names.filter((n) => (running[n]?.length ?? 0) > 0)
  const expected = names.length === 1 ? names[0] : 'delete'
  const single = names.length === 1
  const args = ['rm', ...names, ...(purge ? ['--purge', '--yes'] : [])]

  return (
    <Frame
      title={single ? t('Delete {name}', { name: names[0] }) : tn(names.length, 'Delete {n} instance', 'Delete {n} instances')}
      submitLabel={purge ? t('Delete permanently') : t('Delete')}
      danger
      busy={busy}
      disabled={purge && confirm !== expected}
      onSubmit={() => void submit(() => remove(names, purge))}
    >
      {!single && (
        <Typography variant="body2">
          <Mono>{names.join(', ')}</Mono>
        </Typography>
      )}
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {single
          ? rich('Removes the {name} command. By default the config folder (login, history, settings) is kept and listed under Removed, so you can restore it later.', {
              name: <Mono>{names[0]}</Mono>
            })
          : t('Removes the commands. By default the config folders (login, history, settings) are kept and listed under Removed, so you can restore them later.')}
      </Typography>
      {runningNames.length > 0 && (
        <Alert severity="warning">
          {t('Running now: {names}. Close first, especially before deleting config folders.', { names: runningNames.join(', ') })}
        </Alert>
      )}
      <FormControlLabel
        control={<Checkbox checked={purge} onChange={(e) => setPurge(e.target.checked)} color="error" />}
        label={
          <Typography variant="body2">
            {single
              ? t('Also delete the config folder ({size}): login, history and settings', { size: formatSize(size) })
              : t('Also delete the config folders ({size}): login, history and settings', { size: formatSize(size) })}
          </Typography>
        }
      />
      {purge && (
        <Box>
          <Alert severity="error" sx={{ mb: 1.5 }}>
            {t('This permanently deletes {folders}. It cannot be undone.', { folders: list.map((i) => tildePath(i.config, system?.home)).join(', ') })}
          </Alert>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label={t('Type "{text}" to confirm', { text: expected })}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            slotProps={{ htmlInput: { spellCheck: false, autoComplete: 'off' } }}
          />
        </Box>
      )}
      <EquivalentCommand command={commandLine(args)} />
    </Frame>
  )
}

const matching = createFilterOptions<string>()

const MODE_LABELS: Record<PermissionMode, string> = {
  manual: msg('Manual'),
  acceptEdits: msg('Accept edits'),
  plan: msg('Plan mode'),
  auto: msg('Auto mode'),
  bypassPermissions: msg('Bypass permissions')
}

function OptionSelect<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: T | ''
  options: readonly { value: T; label: string }[]
  onChange: (v: T | '') => void
}): ReactNode {
  return (
    <TextField
      select
      fullWidth
      size="small"
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T | '')}
      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
    >
      <MenuItem value="">
        <em>{t('As configured')}</em>
      </MenuItem>
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  )
}

/** The options of Claude Code: what it uses for this session, instead of the instance's settings. */
function LaunchFields({ value, onChange, cont }: { value: LaunchOptions; onChange: (v: LaunchOptions) => void; cont: boolean }): ReactNode {
  const set = (patch: Partial<LaunchOptions>): void => onChange({ ...value, ...patch })
  const badName = value.worktreeName !== '' && !isWorktreeName(value.worktreeName)
  const plain = <T extends string>(list: readonly T[]): { value: T; label: string }[] => list.map((v) => ({ value: v, label: v }))
  const check = (key: 'worktree' | 'chrome' | 'remoteControl', label: string, disabled = false): ReactNode => (
    <FormControlLabel
      sx={{ ml: 0 }}
      disabled={disabled}
      control={<Checkbox size="small" checked={value[key] && !disabled} onChange={(e) => set({ [key]: e.target.checked })} />}
      label={<Typography variant="body2">{label}</Typography>}
    />
  )
  return (
    <>
      <Stack direction="row" spacing={1.5}>
        <OptionSelect label={t('Model')} value={value.model} options={plain(MODELS)} onChange={(model) => set({ model })} />
        <OptionSelect label={t('Effort')} value={value.effort} options={plain(EFFORTS)} onChange={(effort) => set({ effort })} />
        <OptionSelect
          label={t('Permissions')}
          value={value.permissionMode}
          options={PERMISSION_MODES.map((m) => ({ value: m, label: t(MODE_LABELS[m]) }))}
          onChange={(permissionMode) => set({ permissionMode })}
        />
      </Stack>
      <FormControlLabel
        sx={{ ml: 0 }}
        control={
          <Checkbox
            size="small"
            color="warning"
            checked={value.permissionMode === 'bypassPermissions'}
            onChange={(e) => set({ permissionMode: e.target.checked ? 'bypassPermissions' : '' })}
          />
        }
        label={
          <Typography variant="body2">
            {t('Never ask for permission')} (<Mono>{SKIP_PERMISSIONS}</Mono>)
          </Typography>
        }
      />
      {value.permissionMode === 'bypassPermissions' && (
        <Alert severity="warning">
          {t('Claude Code will run commands and change files without asking. Use it only in an isolated environment, such as a container.')}
        </Alert>
      )}
      <Stack>
        {check('worktree', t('Work in a new Git worktree, so its changes stay apart'), cont)}
        {value.worktree && !cont && (
          <TextField
            size="small"
            label={t('Worktree name')}
            value={value.worktreeName}
            onChange={(e) => set({ worktreeName: e.target.value.trim() })}
            error={badName}
            helperText={badName ? t('Use letters, digits, dots, dashes and underscores') : t('Empty picks one. The folder must be in a Git repository.')}
            sx={{ my: 1, ml: 4.75 }}
            slotProps={{ htmlInput: { spellCheck: false, autoComplete: 'off' } }}
          />
        )}
        {check('chrome', t('Let it use Chrome'))}
        {check('remoteControl', t('Allow Remote Control, from claude.ai and the Claude app'))}
      </Stack>
    </>
  )
}

function StartDialog({ name }: { name: string }): ReactNode {
  const { settings, system, start } = useStore()
  const [cwd, setCwd] = useState(settings.instanceFolders[name] || settings.defaultCwd)
  const [recent, setRecent] = useState<string[]>([])
  // Until something is typed, every recent folder is offered, not only those like the folder filled in.
  const [typed, setTyped] = useState(false)
  useEffect(() => {
    let alive = true
    void api.getRecentFolders().then((list) => {
      // This instance's folders first, then the others'.
      const paths = [...list.filter((r) => r.instance === name), ...list.filter((r) => r.instance !== name)].map((r) => r.path)
      if (alive) setRecent([...new Set(paths)])
    })
    return () => {
      alive = false
    }
  }, [name])
  const [cont, setCont] = useState(false)
  const [extra, setExtra] = useState('')
  const [launch, setLaunch] = useState(NO_LAUNCH_OPTIONS)
  const [busy, submit] = useSubmit()
  const tool = toolFor(name)
  // A new worktree has no conversation to continue.
  const worktree = launch.worktree && !cont
  const args = [cont ? tool.continueArgs : '', launchArgs({ ...launch, worktree }, extra)].filter(Boolean).join(' ')
  const folder = cwd || system?.home || '~'
  return (
    <Frame
      title={t('Open {name}', { name })}
      submitLabel={t('Open in terminal')}
      busy={busy}
      disabled={worktree && launch.worktreeName !== '' && !isWorktreeName(launch.worktreeName)}
      onSubmit={() => void submit(() => start(name, { cwd, args }))}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
        <Autocomplete
          freeSolo
          fullWidth
          options={recent}
          inputValue={cwd}
          onInputChange={(_e, v, reason) => {
            setCwd(v)
            setTyped(reason === 'input')
          }}
          filterOptions={(options, state) => (typed ? matching(options, state) : options)}
          renderInput={(params) => (
            <TextField
              {...params}
              label={t('Project folder')}
              placeholder={system?.home}
              helperText={t('It starts in this folder. Empty uses the default from Settings.')}
              slotProps={{ ...params.slotProps, inputLabel: { ...params.slotProps.inputLabel, shrink: true } }}
            />
          )}
        />
        <Button
          startIcon={<FolderOpenOutlined />}
          sx={{ mt: 1, flexShrink: 0 }}
          onClick={async () => {
            const dir = await api.pickFolder(cwd || undefined)
            if (dir) setCwd(dir)
          }}
        >
          {t('Browse')}
        </Button>
      </Stack>
      <FormControlLabel
        control={<Checkbox size="small" checked={cont} onChange={(e) => setCont(e.target.checked)} />}
        label={
          <Typography variant="body2">
            {t('Continue the most recent conversation in this folder')} (<Mono>{tool.continueArgs}</Mono>)
          </Typography>
        }
      />
      {tool.launchOptions && <LaunchFields value={launch} onChange={setLaunch} cont={cont} />}
      <TextField
        fullWidth
        label={t('Extra arguments for {command}', { command: tool.id })}
        value={extra}
        onChange={(e) => setExtra(e.target.value)}
        placeholder={tool.launchOptions ? '--add-dir ...' : '--model ...'}
        slotProps={{ htmlInput: { spellCheck: false, style: { fontFamily: 'monospace' } } }}
      />
      <EquivalentCommand command={`cd "${folder}" && ${name}${args ? ' ' + args : ''}`} />
    </Frame>
  )
}

interface ProjectLaunchPick {
  /** '' while there is no instance. */
  name: string
  tool: ReturnType<typeof toolFor>
  model: string
  effort: string
  /** The options besides the model and the effort. `cont`: it continues a conversation. */
  args: (cont: boolean) => string
  valid: (cont: boolean) => boolean
  fields: (cont: boolean) => ReactNode
}

/** Picks an instance of any AI, and its options, for opening it in a project. */
function useProjectLaunch(project: ProjectInfo): ProjectLaunchPick {
  const { active, settings, system } = useStore()
  const names = active.map((i) => i.name)
  const last = project.launch && names.includes(project.launch.instance) ? project.launch : null
  // The last one used here, else the one the folder rules link it to.
  const [chosen, setChosen] = useState(
    () => last?.instance ?? names.find((n) => ruleFor(project.path, n, settings.folderRules, system?.home ?? '', api.platform)?.instance === n) ?? ''
  )
  // The list may still be loading when the dialog opens.
  const name = names.includes(chosen) ? chosen : ((active.find((i) => !i.main) ?? active[0])?.name ?? '')
  const tool = toolFor(name)
  const [launch, setLaunch] = useState<LaunchOptions>({
    ...NO_LAUNCH_OPTIONS,
    model: MODELS.find((m) => m === last?.model) ?? '',
    effort: EFFORTS.find((e) => e === last?.effort) ?? ''
  })
  // Of the AIs whose models the app does not list.
  const [model, setModel] = useState(last?.model ?? '')
  const [effort, setEffort] = useState(last?.effort ?? '')
  const badModel = !tool.launchOptions && model !== '' && !isModelName(model)

  const pick = (next: string): void => {
    if (toolFor(next).id !== tool.id) {
      setModel('')
      setEffort('')
    }
    setChosen(next)
  }

  return {
    name,
    tool,
    model: tool.launchOptions ? launch.model : model,
    effort: tool.launchOptions ? launch.effort : effort,
    args: (cont) => (tool.launchOptions ? launchArgs({ ...launch, model: '', effort: '', worktree: launch.worktree && !cont }) : ''),
    valid: (cont) =>
      name !== '' && !badModel && !(tool.launchOptions && launch.worktree && !cont && launch.worktreeName !== '' && !isWorktreeName(launch.worktreeName)),
    fields: (cont) => (
      <>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={tool.id}
          onChange={(_e, v: ToolId | null) => {
            const first = active.filter((i) => i.tool === v).sort((a, b) => Number(a.main) - Number(b.main))[0]
            if (first) pick(first.name)
          }}
          aria-label={t('AI')}
        >
          {TOOLS.map((ai) => (
            <ToggleButton key={ai.id} value={ai.id} disabled={!active.some((i) => i.tool === ai.id)}>
              {ai.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <TextField select fullWidth size="small" label={t('Instance')} value={name} onChange={(e) => pick(e.target.value)}>
          {active
            .filter((i) => i.tool === tool.id)
            .map((i) => (
              <MenuItem key={i.name} value={i.name}>
                {i.name}
                {i.account ? ` · ${i.account}` : ''}
              </MenuItem>
            ))}
        </TextField>
        {tool.launchOptions ? (
          <LaunchFields value={launch} onChange={setLaunch} cont={cont} />
        ) : (
          <Stack direction="row" spacing={1.5}>
            <TextField
              fullWidth
              size="small"
              label={t('Model')}
              placeholder={t('As configured')}
              value={model}
              onChange={(e) => setModel(e.target.value.trim())}
              error={badModel}
              helperText={badModel ? t('Not a valid model name') : t('A name {ai} knows. Empty uses the one of its settings.', { ai: tool.label })}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { spellCheck: false, autoComplete: 'off', dir: 'ltr' } }}
            />
            <OptionSelect label={t('Effort')} value={effort} options={TOOL_EFFORTS[tool.id].map((v) => ({ value: v, label: v }))} onChange={setEffort} />
          </Stack>
        )}
      </>
    )
  }
}

/** Opens an instance of any AI in a project, with one of its tasks as the first message. */
function StartProjectDialog({ project, task: firstTask }: { project: ProjectInfo; task?: string }): ReactNode {
  const { start } = useStore()
  const pick = useProjectLaunch(project)
  const { name, tool, model, effort } = pick
  const [taskId, setTaskId] = useState(firstTask ?? '')
  const [cont, setCont] = useState(false)
  const [busy, submit] = useSubmit()

  const open = project.tasks.filter((x) => !x.done || x.id === firstTask)
  const task = open.find((x) => x.id === taskId)
  const goOn = cont && !task
  const args = [goOn ? tool.continueArgs : '', pick.args(goOn)].filter(Boolean).join(' ')
  const prompt = task && taskPrompt(task.text, api.platform)
  const command = [name, args, modelArgs(tool.id, isModelName(model) ? model : '', effort), ...(prompt ? promptArgs(tool.id, prompt).map(shellArg) : [])]

  return (
    <Frame
      title={t('Open {name}', { name: project.name })}
      submitLabel={t('Open in terminal')}
      busy={busy}
      disabled={!pick.valid(goOn)}
      onSubmit={() => void submit(() => start(name, { cwd: project.path, args, project: { id: project.id, task: task?.id, model, effort } }))}
    >
      {pick.fields(goOn)}
      <TextField
        select
        fullWidth
        size="small"
        label={t('Task')}
        value={task?.id ?? ''}
        onChange={(e) => setTaskId(e.target.value)}
        helperText={task && prompt !== task.text ? t('Line breaks and double quotes of the task change, because the Windows command line cannot pass them.') : undefined}
        slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
      >
        <MenuItem value="">
          <em>{t('No task')}</em>
        </MenuItem>
        {open.map((x) => (
          <MenuItem key={x.id} value={x.id}>
            <Typography component="span" variant="body2" noWrap sx={{ maxWidth: 480 }}>
              {x.text}
            </Typography>
          </MenuItem>
        ))}
      </TextField>
      {!task && (
        <FormControlLabel
          control={<Checkbox size="small" checked={cont} onChange={(e) => setCont(e.target.checked)} />}
          label={
            <Typography variant="body2">
              {t('Continue the most recent conversation in this folder')} (<Mono>{tool.continueArgs}</Mono>)
            </Typography>
          }
        />
      )}
      <EquivalentCommand command={`cd "${project.path}" && ${command.filter(Boolean).join(' ')}`} />
    </Frame>
  )
}

/** Schedules a prompt that starts an AI in a project on its own. */
function ScheduleDialog({ project, task: taskId }: { project: ProjectInfo; task?: string }): ReactNode {
  const { active, settings, system, usage, schedulePrompt, updateSettings } = useStore()
  const pick = useProjectLaunch(project)
  const { name, tool, model, effort } = pick
  const task = project.tasks.find((x) => x.id === taskId)
  const [text, setText] = useState(task?.text ?? '')
  const [chosen, setChosen] = useState<ScheduleWhen>('time')
  // The next full hour, at least half an hour from now.
  const [now] = useState(Date.now)
  const [time, setTime] = useState(() => dateTimeInput(Math.ceil((now + 30 * 60_000) / 3_600_000) * 3_600_000))
  const [busy, submit] = useSubmit()

  // Those two come from the plan usage.
  const planned = tool.usage && settings.checkUsage && api.platform !== 'darwin'
  const when = planned ? chosen : 'time'
  const at = Date.parse(time)
  const prompt = taskPrompt(text, api.platform)
  const args = pick.args(false)
  const command = [name, args, modelArgs(tool.id, isModelName(model) ? model : '', effort), ...(prompt ? promptArgs(tool.id, prompt).map(shellArg) : [])]
  const rules = settings.folderRules.filter((r) => active.some((i) => i.name === r.instance))
  const linked = name && otherInstanceFor(project.path, name, rules, system?.home ?? '', api.platform)

  const plan = (w: 'session' | 'week'): string => {
    const known = usage[name]
    const next = known ? nextStart(known, w, now) : null
    if (next === null) return t('The app checks when that is as you schedule it.')
    if (next <= now) return t('None is running now, so it starts right away.')
    return `${dayTime(next)} · ${untilTime(new Date(next).toISOString())}`
  }
  const option = (value: ScheduleWhen, note?: string): ReactNode => (
    <FormControlLabel
      value={value}
      disabled={value !== 'time' && !planned}
      sx={{ alignItems: 'flex-start', mb: 0.5 }}
      control={<Radio size="small" sx={{ py: 0.5 }} />}
      label={
        <>
          <Typography variant="body2" sx={{ pt: 0.4 }}>
            {t(WHEN_LABELS[value])}
          </Typography>
          {note && (
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {note}
            </Typography>
          )}
        </>
      }
    />
  )

  return (
    <Frame
      title={t('Schedule a prompt in {name}', { name: project.name })}
      submitLabel={t('Schedule')}
      busy={busy}
      disabled={!pick.valid(false) || !prompt || (when === 'time' && Number.isNaN(at))}
      onSubmit={() => void submit(() => schedulePrompt(project.id, { text, task: task?.id, instance: name, model, effort, args, when, at: when === 'time' ? at : undefined }))}
    >
      <TextField
        autoFocus
        fullWidth
        multiline
        maxRows={8}
        size="small"
        label={t('Prompt')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        helperText={prompt !== text.trim() ? t('Line breaks and double quotes change, because the Windows command line cannot pass them.') : undefined}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: MAX_TASK, dir: 'auto' } }}
      />
      <Box>
        <RadioGroup value={when} onChange={(e) => setChosen(e.target.value as ScheduleWhen)} aria-label={t('When')}>
          {option('time')}
          {when === 'time' && (
            <TextField
              type="datetime-local"
              size="small"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              // The browser draws its calendar button in the colours of this.
              sx={(theme) => ({ ml: 3.75, mb: 1, alignSelf: 'flex-start', colorScheme: theme.palette.mode })}
              slotProps={{ htmlInput: { min: dateTimeInput(now), 'aria-label': t('Date and time') } }}
            />
          )}
          {option('session', planned ? plan('session') : undefined)}
          {option('week', planned ? plan('week') : undefined)}
        </RadioGroup>
        {!planned && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {t('The next session and week need the plan usage, which the app cannot read for this instance.')}
          </Typography>
        )}
      </Box>
      {pick.fields(false)}
      {linked && (
        <Alert severity="warning">
          {rich('Your folder rules link {folder} to {linked}, not to {name}.', {
            folder: <Mono>{tildePath(project.path, system?.home)}</Mono>,
            linked: <Mono>{linked}</Mono>,
            name: <Mono>{name}</Mono>
          })}
        </Alert>
      )}
      <Alert severity="info">
        {t('It opens a terminal at that time. The app must be running and the computer awake. If the AI asks for permission, or whether you trust the folder, it waits for you.')}
        {!settings.closeToTray && (
          <Box sx={{ mt: 0.5, ml: -0.75 }}>
            <Button size="small" color="inherit" onClick={() => void updateSettings({ closeToTray: true })}>
              {t('Keep in the tray')}
            </Button>
          </Box>
        )}
      </Alert>
      <EquivalentCommand command={`cd "${project.path}" && ${command.filter(Boolean).join(' ')}`} />
    </Frame>
  )
}

function PruneDialog(): ReactNode {
  const { removed, prune, system } = useStore()
  const [busy, submit] = useSubmit()
  const size = removed.reduce((n, i) => n + i.sizeBytes, 0)
  return (
    <Frame title={t('Prune removed instances')} submitLabel={tn(removed.length, 'Delete {n} folder', 'Delete {n} folders')} danger busy={busy} disabled={removed.length === 0} onSubmit={() => void submit(prune)}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {t('Permanently deletes the config folders kept by earlier deletes, with their logins, history and settings ({size} in total). Only folders created by ai-instances are touched.', { size: formatSize(size) })}
      </Typography>
      <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
        {removed.map((i) => (
          <li key={i.name}>
            <Typography variant="body2">
              <Mono>{tildePath(i.config, system?.home)}</Mono>{' '}
              <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>
                {i.account ? `${i.account} · ` : ''}
                {formatSize(i.sizeBytes)}
              </Typography>
            </Typography>
          </li>
        ))}
      </Box>
      <EquivalentCommand command="ai-instances prune --yes" />
    </Frame>
  )
}

/** Confirms an action that changes something, e.g. logging out. */
function ActionDialog({ name, action: id }: { name: string; action: ActionId }): ReactNode {
  const { runAction, login, running } = useStore()
  const [busy, submit] = useSubmit()
  const action = getAction(name, id)
  if (!action) return null
  const user = login[name]?.user
  const isRunning = (running[name]?.length ?? 0) > 0
  return (
    <Frame title={`${t(action.label)}: ${name}`} submitLabel={t(action.label)} danger busy={busy} onSubmit={() => void submit(() => runAction(name, id, true))}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {t(action.confirm ?? '')}
      </Typography>
      {id === 'logout' && user && (
        <Typography variant="body2">
          {t('Account')}: <strong>{user}</strong>
        </Typography>
      )}
      {isRunning && <Alert severity="warning">{t('{name} is running now.', { name })}</Alert>}
      <EquivalentCommand command={actionCommand(name, action)} />
    </Frame>
  )
}

function StartSessionDialog({ name, reason }: { name: string; reason: string }): ReactNode {
  const { startPlanSession, settings } = useStore()
  const [busy, submit] = useSubmit()
  return (
    <Frame
      title={`${t('Start the 5-hour session')}: ${name}`}
      submitLabel={t('Start anyway')}
      busy={busy}
      onSubmit={() => void submit(() => startPlanSession(name, true))}
    >
      <Alert severity="info">{t('Could not check whether a session is running.')} {tm(reason)}</Alert>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {t('This sends a tiny message with the cheapest model. If a session is running already, it only uses a little of it.')}
      </Typography>
      <EquivalentCommand command={startSessionCommand(name, settings.sessionMessage)} />
    </Frame>
  )
}

/** The folder rules link the folder to another instance of the same AI. */
function WrongInstanceDialog({ name, linked, folder, options }: { name: string; linked: string; folder: string; options: StartOptions }): ReactNode {
  const { start, closeDialog, system } = useStore()
  const open = (n: string): void => {
    closeDialog()
    void start(n, { ...options, cwd: folder }, true)
  }
  return (
    <ChoiceDialog
      title={t('Open {name} instead?', { name: linked })}
      onClose={closeDialog}
      choices={[
        { label: t('Open {name} anyway', { name }), onClick: () => open(name) },
        { label: t('Open {name}', { name: linked }), main: true, onClick: () => open(linked) }
      ]}
    >
      <Typography variant="body2">
        {rich('Your folder rules link {folder} to {linked}, not to {name}.', {
          folder: <Mono>{tildePath(folder, system?.home)}</Mono>,
          linked: <Mono>{linked}</Mono>,
          name: <Mono>{name}</Mono>
        })}
      </Typography>
    </ChoiceDialog>
  )
}

export function Dialogs(): ReactNode {
  const { dialog, projects } = useStore()
  if (!dialog) return null
  switch (dialog.kind) {
    case 'create':
      return <CreateDialog from={dialog.from} />
    case 'rename':
      return <RenameDialog name={dialog.name} />
    case 'clone':
      return <CloneDialog name={dialog.name} />
    case 'delete':
      return <DeleteDialog names={dialog.names} />
    case 'start':
      return <StartDialog name={dialog.name} />
    case 'start-project': {
      const project = projects?.find((p) => p.id === dialog.id)
      return project ? <StartProjectDialog project={project} task={dialog.task} /> : null
    }
    case 'schedule': {
      const project = projects?.find((p) => p.id === dialog.id)
      return project ? <ScheduleDialog project={project} task={dialog.task} /> : null
    }
    case 'prune':
      return <PruneDialog />
    case 'action':
      return <ActionDialog name={dialog.name} action={dialog.action} />
    case 'start-session':
      return <StartSessionDialog name={dialog.name} reason={dialog.reason} />
    case 'wrong-instance':
      return <WrongInstanceDialog name={dialog.name} linked={dialog.linked} folder={dialog.folder} options={dialog.options} />
  }
}
