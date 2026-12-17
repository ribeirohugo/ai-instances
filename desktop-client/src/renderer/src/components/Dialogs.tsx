import FolderOpenOutlined from '@mui/icons-material/FolderOpenOutlined'
import {
  Alert,
  Box,
  Button,
  Checkbox,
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
import { useState, type FormEvent, type ReactNode } from 'react'
import { actionCommand, getAction, type ActionId } from '../../../shared/actions'
import { labelOf, labelProblem, toolFor } from '../../../shared/names'
import { startSessionCommand } from '../../../shared/planSession'
import { TOOLS, type ToolId } from '../../../shared/tools'
import type { CreateSource } from '../../../shared/types'
import { api, SEP } from '../api'
import { commandLine, formatSize, tildePath } from '../format'
import { useStore } from '../store'
import { EquivalentCommand, Mono } from './common'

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
          Cancel
        </Button>
        <Button type="submit" variant="contained" color={danger ? 'error' : 'primary'} disabled={busy || disabled}>
          {busy ? 'Working…' : submitLabel}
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
  label = 'Name'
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
          problem
        ) : value ? (
          <>
            Command <Mono>{`${tool}-${value}`}</Mono> · config <Mono>{`~${SEP}.ai-instances${SEP}${tool}-${value}`}</Mono>
          </>
        ) : (
          'Lowercase letters, digits and dashes, e.g. work, personal, client-a'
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
      title="Create instance"
      submitLabel={startAfter ? 'Create and open' : 'Create'}
      busy={busy}
      disabled={!!problem || (kind === 'instance' && !source)}
      onSubmit={() => void submit(() => create({ name, source: src, badge: badge || !tool.badge, share: share || !tool.share }, startAfter))}
    >
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        A new instance with its own command, login, settings and history. Log in the first time you start it.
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
        aria-label="AI"
      >
        {TOOLS.map((t) => (
          <ToggleButton key={t.id} value={t.id}>
            {t.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {system && !system.tools[toolId] && (
        <Alert severity="warning">
          {tool.label} (<Mono>{toolId}</Mono>) was not found on this computer. Install it first.
        </Alert>
      )}
      {tool.loginNote && <Alert severity="info">{tool.loginNote}</Alert>}
      <NameField tool={toolId} value={label} onChange={setLabel} problem={problem} />
      {kept && !problem && (
        <Alert severity="info">
          A config folder kept from a removed <Mono>{name}</Mono> instance exists. It will be reused, with its login and history.
        </Alert>
      )}

      <Box>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
          Start from
        </Typography>
        <RadioGroup value={kind} onChange={(e) => setKind(e.target.value as CreateSource['kind'])}>
          <FormControlLabel value="empty" control={<Radio size="small" />} label={<Typography variant="body2">An empty configuration</Typography>} />
          <FormControlLabel
            value="original"
            control={<Radio size="small" />}
            label={
              <Typography variant="body2">
                A copy of my original <Mono>~/{tool.mainDir}</Mono> setup
              </Typography>
            }
          />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <FormControlLabel
              value="instance"
              disabled={managed.length === 0}
              control={<Radio size="small" />}
              label={<Typography variant="body2">A copy of another instance</Typography>}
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
            Copies {tool.copies}
            {kind === 'original' && tool.share && share ? `, except ${tool.share}, which it loads from your original instead` : ''}. Logins and
            history are never copied.
          </Typography>
        )}
      </Box>

      <Box>
        {tool.badge && (
          <FormControlLabel
            control={<Checkbox size="small" checked={badge} onChange={(e) => setBadge(e.target.checked)} />}
            label={<Typography variant="body2">Show the instance name inside {tool.label} (status line and startup message)</Typography>}
          />
        )}
        {tool.share && (
          <FormControlLabel
            control={<Checkbox size="small" checked={share} onChange={(e) => setShare(e.target.checked)} />}
            label={
              <Typography variant="body2">
                Load my original <Mono>{sharePath}</Mono> too, so instructions I give my original apply here as well
              </Typography>
            }
          />
        )}
        <FormControlLabel
          control={<Checkbox size="small" checked={startAfter} onChange={(e) => setStartAfter(e.target.checked)} />}
          label={<Typography variant="body2">Open it in a terminal when created</Typography>}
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
  const problem = value === name ? 'Enter a new name' : labelProblem(tool, label, all)
  const isRunning = (running[name]?.length ?? 0) > 0
  return (
    <Frame title={`Rename ${name}`} submitLabel="Rename" busy={busy} disabled={!!problem || isRunning} onSubmit={() => void submit(() => rename(name, value))}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Renames the command and moves the config folder, with its history and settings. A login kept in the system keychain may not follow: log in again if
        it asks.
      </Typography>
      {isRunning && <Alert severity="warning">This instance is running. Close it first: its config folder cannot be moved while in use.</Alert>}
      <NameField tool={tool} value={label} onChange={setLabel} problem={problem} label="New name" />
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
    <Frame title={`Clone ${name}`} submitLabel="Clone" busy={busy} disabled={!!problem} onSubmit={() => void submit(() => clone(name, value))}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Creates a new instance with a copy of the setup of {original ? <>your original <Mono>~/{tool.mainDir}</Mono></> : <Mono>{name}</Mono>}:{' '}
        {tool.copies}. The login and history are not copied.
      </Typography>
      <NameField tool={tool.id} value={label} onChange={setLabel} problem={problem} label="New instance name" />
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
      title={single ? `Delete ${names[0]}` : `Delete ${names.length} instances`}
      submitLabel={purge ? 'Delete permanently' : 'Delete'}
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
        Removes the {single ? (
          <>
            <Mono>{names[0]}</Mono> command
          </>
        ) : (
          'commands'
        )}. By default the config folder
        {single ? '' : 's'} (login, history, settings) {single ? 'is' : 'are'} kept and listed under Removed, so you can restore {single ? 'it' : 'them'}{' '}
        later.
      </Typography>
      {runningNames.length > 0 && (
        <Alert severity="warning">
          {runningNames.join(', ')} {runningNames.length === 1 ? 'is' : 'are'} running. Close {runningNames.length === 1 ? 'it' : 'them'} first, especially
          before deleting config folders.
        </Alert>
      )}
      <FormControlLabel
        control={<Checkbox checked={purge} onChange={(e) => setPurge(e.target.checked)} color="error" />}
        label={
          <Typography variant="body2">
            Also delete the config folder{single ? '' : 's'} ({formatSize(size)}): login, history and settings
          </Typography>
        }
      />
      {purge && (
        <Box>
          <Alert severity="error" sx={{ mb: 1.5 }}>
            This permanently deletes {list.map((i) => tildePath(i.config, system?.home)).join(', ')}. It cannot be undone.
          </Alert>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label={`Type "${expected}" to confirm`}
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

function StartDialog({ name }: { name: string }): ReactNode {
  const { settings, system, start } = useStore()
  const [cwd, setCwd] = useState(settings.defaultCwd)
  const [cont, setCont] = useState(false)
  const [extra, setExtra] = useState('')
  const [busy, submit] = useSubmit()
  const tool = toolFor(name)
  const args = [cont ? tool.continueArgs : '', extra.trim()].filter(Boolean).join(' ')
  const folder = cwd || system?.home || '~'
  return (
    <Frame
      title={`Open ${name}`}
      submitLabel="Open in terminal"
      busy={busy}
      onSubmit={() =>
        void submit(async () => {
          await start(name, { cwd, args })
          return true
        })
      }
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
        <TextField
          fullWidth
          label="Project folder"
          value={cwd}
          onChange={(e) => setCwd(e.target.value)}
          placeholder={system?.home}
          helperText="It starts in this folder. Empty uses the default from Settings."
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <Button
          startIcon={<FolderOpenOutlined />}
          sx={{ mt: 1, flexShrink: 0 }}
          onClick={async () => {
            const dir = await api.pickFolder(cwd || undefined)
            if (dir) setCwd(dir)
          }}
        >
          Browse
        </Button>
      </Stack>
      <FormControlLabel
        control={<Checkbox size="small" checked={cont} onChange={(e) => setCont(e.target.checked)} />}
        label={
          <Typography variant="body2">
            Continue the most recent conversation in this folder (<Mono>{tool.continueArgs}</Mono>)
          </Typography>
        }
      />
      <TextField
        fullWidth
        label={`Extra arguments for ${tool.id}`}
        value={extra}
        onChange={(e) => setExtra(e.target.value)}
        placeholder="--model ..."
        slotProps={{ htmlInput: { spellCheck: false, style: { fontFamily: 'monospace' } } }}
      />
      <EquivalentCommand command={`cd "${folder}" && ${name}${args ? ' ' + args : ''}`} />
    </Frame>
  )
}

function PruneDialog(): ReactNode {
  const { removed, prune, system } = useStore()
  const [busy, submit] = useSubmit()
  const size = removed.reduce((n, i) => n + i.sizeBytes, 0)
  return (
    <Frame title="Prune removed instances" submitLabel={`Delete ${removed.length} folder${removed.length === 1 ? '' : 's'}`} danger busy={busy} disabled={removed.length === 0} onSubmit={() => void submit(prune)}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Permanently deletes the config folders kept by earlier deletes, with their logins, history and settings ({formatSize(size)} in total). Only folders
        created by ai-instances are touched.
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
    <Frame title={`${action.label}: ${name}`} submitLabel={action.label} danger busy={busy} onSubmit={() => void submit(() => runAction(name, id, true))}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {action.confirm}
      </Typography>
      {id === 'logout' && user && (
        <Typography variant="body2">
          Account: <strong>{user}</strong>
        </Typography>
      )}
      {isRunning && <Alert severity="warning">{name} is running now.</Alert>}
      <EquivalentCommand command={actionCommand(name, action)} />
    </Frame>
  )
}

function StartSessionDialog({ name, reason }: { name: string; reason: string }): ReactNode {
  const { startPlanSession, settings } = useStore()
  const [busy, submit] = useSubmit()
  return (
    <Frame
      title={`Start the 5-hour session: ${name}`}
      submitLabel="Start anyway"
      busy={busy}
      onSubmit={() => void submit(() => startPlanSession(name, true))}
    >
      <Alert severity="info">Could not check whether a session is running. {reason}</Alert>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        This sends a tiny message with the cheapest model. If a session is running already, it only uses a little of it.
      </Typography>
      <EquivalentCommand command={startSessionCommand(name, settings.sessionMessage)} />
    </Frame>
  )
}

export function Dialogs(): ReactNode {
  const { dialog } = useStore()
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
    case 'prune':
      return <PruneDialog />
    case 'action':
      return <ActionDialog name={dialog.name} action={dialog.action} />
    case 'start-session':
      return <StartSessionDialog name={dialog.name} reason={dialog.reason} />
  }
}
