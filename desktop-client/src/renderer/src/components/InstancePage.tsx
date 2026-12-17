import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded'
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded'
import FolderOpenOutlined from '@mui/icons-material/FolderOpenOutlined'
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded'
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded'
import RefreshRounded from '@mui/icons-material/RefreshRounded'
import RestoreFromTrashRounded from '@mui/icons-material/RestoreFromTrashRounded'
import TimerOutlined from '@mui/icons-material/TimerOutlined'
import TravelExploreRounded from '@mui/icons-material/TravelExploreRounded'
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Link,
  Paper,
  Skeleton,
  Stack,
  Switch,
  Tab,
  Tabs,
  Tooltip,
  Typography
} from '@mui/material'
import { useEffect, useState, type ReactNode } from 'react'
import { ACTION_GROUPS, actionAvailable, actionCommand, actionsFor, getAction } from '../../../shared/actions'
import { toolFor } from '../../../shared/names'
import { planSessionState, sessionLimit } from '../../../shared/planSession'
import type { EnvShell, Instance } from '../../../shared/types'
import { api, isWindows } from '../api'
import { absoluteTime, cleanError, formatSize, planLabel, relativeTime, untilTime } from '../format'
import { START_SESSION, useStore, type InstanceTab } from '../store'
import { MONO } from '../theme'
import { isOutdated } from '../usage'
import { CommandBox, CopyButton, EmptyState, InstanceAvatar, LoginLabel, Mono, StatusLabel, ToolLabel, UsageMeter, measuredTime } from './common'
import { ConfigEditor } from './ConfigEditor'
import { InstanceMenu } from './InstanceMenu'
import { SessionsView } from './SessionsPage'
import { OriginalChip } from './InstancesPage'

function Field({ label, children, copy }: { label: string; children: ReactNode; copy?: string }): ReactNode {
  return (
    <Stack direction="row" sx={{ py: 1.25, borderBottom: 1, borderColor: 'divider', alignItems: 'center', '&:last-of-type': { borderBottom: 0 } }}>
      <Typography variant="body2" sx={{ width: 150, flexShrink: 0, color: 'text.secondary' }}>
        {label}
      </Typography>
      <Box sx={{ flex: 1, minWidth: 0, fontSize: 13.5, wordBreak: 'break-all' }}>{children}</Box>
      {copy && <CopyButton text={copy} />}
    </Stack>
  )
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }): ReactNode {
  return (
    <Paper sx={{ border: 1, borderColor: 'divider', p: 2.5 }}>
      <Stack direction="row" sx={{ alignItems: 'center', mb: 1 }}>
        <Typography variant="subtitle2" sx={{ flex: 1 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {children}
    </Paper>
  )
}

const muted = { color: 'text.disabled', fontSize: 'inherit' } as const

function UsageSection({ name }: { name: string }): ReactNode {
  const { login, usage, rechecking, recheck, actionsBusy, startPlanSession } = useStore()
  const tool = toolFor(name)
  const status = login[name]
  const u = usage[name]
  const busy = !!rechecking[name]
  const starting = !!actionsBusy[`${name}:${START_SESSION}`]
  // Only with the plan's own login: an API key would be billed for the message.
  const canStart = tool.usage && status?.state === 'logged-in' && status.method === 'claude.ai' && !!u
  // Shown disabled while one is running, so the button can be found.
  const sessionRunning = canStart && planSessionState(u) === 'running'
  const loading = (
    <Stack spacing={2}>
      <Skeleton variant="rounded" height={44} />
      <Skeleton variant="rounded" height={44} />
    </Stack>
  )
  let body: ReactNode
  if (!tool.usage) {
    body = (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {tool.usageHelp}
      </Typography>
    )
  } else if (!status || (status.state === 'logged-in' && !u)) body = loading
  else if (status.state === 'rejected') body = <Alert severity="error">The server rejected this login. Open the instance and log in again.</Alert>
  else if (status.state !== 'logged-in' && !(status.state === 'unknown' && u?.limits.length)) {
    body = (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {status.state === 'unknown' ? (status.error ?? 'The login could not be checked.') : 'Log in to this instance to see its plan usage.'}
      </Typography>
    )
  } else if (u.error && u.limits.length === 0) body = <Alert severity="info">{u.error}</Alert>
  else if (u.limits.length === 0) {
    body = (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        This plan reports no usage limits.
      </Typography>
    )
  } else {
    body = (
      <Stack spacing={2}>
        {isOutdated(u) && (
          <Alert severity="warning">
            These numbers are from {measuredTime(u)}. {u.error}
          </Alert>
        )}
        {u.limits.map((l) => (
          <UsageMeter key={l.kind} limit={l} outdated={isOutdated(u)} />
        ))}
        {u.extraUsage && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Extra usage: {u.extraUsage.enabled ? 'on' : 'off'}
            {u.extraUsage.enabled && u.extraUsage.percent !== null && ` · ${Math.round(u.extraUsage.percent)}% of the monthly limit used`}
          </Typography>
        )}
      </Stack>
    )
  }
  return (
    <Section
      title="Plan usage"
      action={
        <Tooltip title="Check the login and usage again now">
          <span>
            <Button
              size="small"
              disabled={busy}
              startIcon={busy ? <CircularProgress size={14} color="inherit" /> : <RefreshRounded fontSize="small" />}
              onClick={() => void recheck(name)}
            >
              Recheck
            </Button>
          </span>
        </Tooltip>
      }
    >
      {body}
      {canStart && (
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mt: 2 }}>
          <Button
            size="small"
            variant="outlined"
            disabled={starting || sessionRunning}
            startIcon={starting ? <CircularProgress size={14} color="inherit" /> : <TimerOutlined fontSize="small" />}
            onClick={() => void startPlanSession(name)}
            sx={{ flexShrink: 0 }}
          >
            Start 5-hour session
          </Button>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {sessionRunning
              ? `A session is already running. You can start the next one when it resets, ${untilTime(sessionLimit(u)?.resetsAt ?? null)}.`
              : 'Sends a tiny message with the cheapest model, so the 5 hours start now. Does nothing if a session is running.'}
          </Typography>
        </Stack>
      )}
      <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 2 }}>
        {u && status?.state === 'logged-in' ? `Last checked ${relativeTime(new Date(u.checkedAt).toISOString()).toLowerCase()}. ` : ''}
        Checking the login and usage does not use tokens.
      </Typography>
    </Section>
  )
}

function Overview({ instance, pids }: { instance: Instance; pids: number[] }): ReactNode {
  const { openDialog, notify, login, runAction, setShare } = useStore()
  const [sharing, setSharing] = useState(false)
  const n = instance.name
  const tool = toolFor(n)
  const status = instance.removed ? undefined : login[n]
  const user = status ? (status.user ?? (status.state === 'logged-out' ? null : instance.account)) : instance.account
  const logout = getAction(n, 'logout')
  const loggedIn = status ? status.state === 'logged-in' : instance.loggedIn
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' }, gap: 2, alignItems: 'start' }}>
      <Section title="Details">
        <Field label="AI">{tool.label}</Field>
        <Field label="Command" copy={instance.command ?? undefined}>
          {instance.command ? <Mono>{instance.command}</Mono> : <em>removed</em>}
        </Field>
        <Field label="Config folder" copy={instance.config}>
          <Link component="button" onClick={() => void api.openPath(instance.config).catch((e) => notify(cleanError(e), 'error'))} sx={{ textAlign: 'left', fontFamily: MONO, fontSize: 12.5 }}>
            {instance.config}
          </Link>
        </Field>
        {instance.launchers.map((l) => (
          <Field key={l} label={l.toLowerCase().endsWith('.cmd') ? 'Launcher (cmd)' : isWindows ? 'Launcher (Git Bash)' : 'Launcher'} copy={l}>
            <Mono sx={{ fontSize: 12.5 }}>{l}</Mono>
          </Field>
        ))}
        <Field label="Account">
          {user ?? (
            <Typography component="span" sx={{ ...muted, fontStyle: 'italic' }}>
              {loggedIn ? `${tool.label} does not say which` : 'Not logged in. Start it to log in.'}
            </Typography>
          )}
        </Field>
        {!instance.removed && (
          <Field label="Login">
            {status ? (
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <LoginLabel status={status} />
                {status.method && (
                  <Typography component="span" sx={{ color: 'text.secondary', fontSize: 'inherit' }}>
                    · {status.method}
                  </Typography>
                )}
                {status.state === 'logged-in' && status.expiresAt && (
                  <Typography component="span" sx={{ color: 'text.secondary', fontSize: 'inherit' }}>
                    · valid until {new Date(status.expiresAt).toLocaleDateString()}
                  </Typography>
                )}
                <Box sx={{ flex: 1 }} />
                {status.state !== 'logged-in' && (
                  <Button size="small" onClick={() => void runAction(n, 'login')}>
                    {status.state === 'logged-out' ? 'Log in' : 'Log in again'}
                  </Button>
                )}
                {logout && status.state !== 'logged-out' && actionAvailable(logout, status.state) && (
                  <Button size="small" color="error" onClick={() => void runAction(n, 'logout')}>
                    Log out
                  </Button>
                )}
              </Stack>
            ) : (
              <Skeleton width={120} />
            )}
          </Field>
        )}
        {!instance.removed && tool.usage && (
          <Field label="Plan">{planLabel(status?.plan ?? null) ?? <Typography component="span" sx={muted}>—</Typography>}</Field>
        )}
        <Field label="Organization">{(status?.org ?? instance.org) || <Typography component="span" sx={muted}>—</Typography>}</Field>
        <Field label="Last used">
          {relativeTime(instance.lastUsed)}
          {instance.lastUsed && (
            <Typography component="span" sx={{ color: 'text.secondary', fontSize: 'inherit' }}>
              {' '}
              · {absoluteTime(instance.lastUsed)}
            </Typography>
          )}
        </Field>
        <Field label="Size on disk">{formatSize(instance.sizeBytes)}</Field>
        {instance.shares !== null && !instance.removed && (
          <Field label="Shared instructions">
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Switch
                size="small"
                checked={instance.shares}
                disabled={sharing}
                onChange={(e) => {
                  setSharing(true)
                  void setShare(n, e.target.checked).finally(() => setSharing(false))
                }}
                slotProps={{ input: { 'aria-label': `Load my original ~/${tool.mainDir}/${tool.share}` } }}
              />
              <Typography component="span" sx={{ color: 'text.secondary', fontSize: 'inherit' }}>
                {instance.shares ? 'Loads' : 'Does not load'} your <Mono>{`~/${tool.mainDir}/${tool.share}`}</Mono>
              </Typography>
            </Stack>
          </Field>
        )}
        <Field label="Status">
          <StatusLabel pids={pids} removed={instance.removed} />
        </Field>
      </Section>

      <Stack spacing={2}>
        {!instance.removed && !instance.main && tool.loginNote && status?.state === 'logged-out' && (
          <Alert
            severity="warning"
            action={
              <Button color="inherit" size="small" onClick={() => void runAction(n, 'login')}>
                Log in
              </Button>
            }
          >
            {tool.loginNote}
          </Alert>
        )}
        {!instance.removed && <UsageSection name={n} />}
        {!instance.removed && (
          <Section
            title="Run it"
            action={
              <Button size="small" onClick={() => openDialog({ kind: 'start', name: n })}>
                Open with options…
              </Button>
            }
          >
            <Stack spacing={1.25}>
              <CommandBox label="Start a session" command={n} />
              <CommandBox label="Continue the last conversation" command={`${n} ${tool.continueArgs}`} />
              <CommandBox label="Through the CLI" command={`ai-instances run ${n}`} />
            </Stack>
          </Section>
        )}
        {instance.main ? (
          <Section title={`Your original ${tool.label}`}>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.7 }}>
              The plain <Mono>{tool.id}</Mono> command with its config in <Mono>~/{tool.mainDir}</Mono>, as it was before ai-instances. It is listed
              here so you can see its login and settings next to your instances. ai-instances never renames or removes it, and only changes its files
              when you save them in the editor tabs.
            </Typography>
          </Section>
        ) : (
          <Section title="What is separate">
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.7 }}>
              This instance has its own config folder, so its own login, settings, instructions, skills, MCP servers, plugins and history. The{' '}
              {tool.label} program and your project files are shared with every instance.
            </Typography>
          </Section>
        )}
      </Stack>
    </Box>
  )
}

function ActionsTab({ instance }: { instance: Instance }): ReactNode {
  const { login, actionsBusy, runAction } = useStore()
  const n = instance.name
  const state = login[n]?.state
  const actions = actionsFor(n)
  return (
    <Stack spacing={2}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {toolFor(n).label} commands run with this instance's own config, the same as typing them after <Mono>{n}</Mono>. Their output appears in the terminal
        panel. Commands that need you, like logging in, open a terminal window.
      </Typography>
      {ACTION_GROUPS.filter((g) => actions.some((a) => a.group === g)).map((group) => (
        <Section key={group} title={group}>
          {actions.filter((a) => a.group === group).map((a) => {
            const busy = !!actionsBusy[`${n}:${a.id}`]
            const available = actionAvailable(a, state)
            return (
              <Stack
                key={a.id}
                direction="row"
                spacing={2}
                sx={{ py: 1.25, borderBottom: 1, borderColor: 'divider', alignItems: 'center', '&:last-of-type': { borderBottom: 0 } }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {a.label}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                    {a.description}
                  </Typography>
                  <Mono sx={{ fontSize: 11.5, color: 'text.disabled', display: 'block', mt: 0.25 }}>{actionCommand(n, a)}</Mono>
                </Box>
                <Tooltip title={available ? '' : 'This instance is not logged in'}>
                  <span>
                    <Button
                      size="small"
                      variant="outlined"
                      color={a.confirm ? 'error' : 'primary'}
                      disabled={busy || !available}
                      startIcon={
                        busy ? (
                          <CircularProgress size={14} color="inherit" />
                        ) : a.terminal ? (
                          <OpenInNewRounded fontSize="small" />
                        ) : (
                          <PlayArrowRounded fontSize="small" />
                        )
                      }
                      onClick={() => void runAction(n, a.id)}
                      sx={{ minWidth: 96 }}
                    >
                      {a.terminal ? 'Open' : a.confirm ? 'Run…' : 'Run'}
                    </Button>
                  </span>
                </Tooltip>
              </Stack>
            )
          })}
        </Section>
      ))}
    </Stack>
  )
}

const SHELLS: { shell: EnvShell; label: string; prompt: string }[] = isWindows
  ? [
      { shell: 'powershell', label: 'PowerShell', prompt: 'PS>' },
      { shell: 'cmd', label: 'Command Prompt', prompt: '>' },
      { shell: 'sh', label: 'Git Bash', prompt: '$' }
    ]
  : [{ shell: 'sh', label: 'bash / zsh', prompt: '$' }]

function ShellTab({ name, original }: { name: string; original: boolean }): ReactNode {
  const tool = toolFor(name)
  const [lines, setLines] = useState<Record<string, string>>({})
  useEffect(() => {
    let alive = true
    void Promise.all(SHELLS.map(async (s) => [s.shell, await api.envCommand(name, s.shell)] as const)).then((r) => {
      if (alive) setLines(Object.fromEntries(r))
    })
    return () => {
      alive = false
    }
  }, [name])

  const usage: Record<EnvShell, string> = {
    powershell: `ai-instances env ${name} | iex`,
    cmd: `ai-instances env ${name} --shell cmd`,
    sh: `eval "$(ai-instances env ${name})"`
  }

  return (
    <Stack spacing={2}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {original ? (
          <>
            Point plain <Mono>{tool.id}</Mono> back at your original <Mono>~/{tool.mainDir}</Mono> in the current shell, after{' '}
            <Mono>ai-instances env &lt;name&gt;</Mono> pointed it at an instance.
          </>
        ) : (
          <>
            Point plain <Mono>{tool.id}</Mono> at this instance in the current shell (the output of <Mono>ai-instances env {name}</Mono>). Useful for
            scripts and tools that call <Mono>{tool.id}</Mono> by name.
          </>
        )}
      </Typography>
      {SHELLS.map((s) => (
        <Section key={s.shell} title={s.label}>
          <Stack spacing={1.25}>
            <CommandBox label="Run this" prompt={s.prompt} command={usage[s.shell]} />
            {lines[s.shell] === undefined ? (
              <Skeleton height={36} />
            ) : (
              <CommandBox label="Or paste what it prints" prompt={s.prompt} command={lines[s.shell].split(/\r?\n/).filter((l) => !l.startsWith('#')).join('\n')} />
            )}
          </Stack>
        </Section>
      ))}
    </Stack>
  )
}

function InspectTab({ instance, pids }: { instance: Instance; pids: number[] }): ReactNode {
  const { login, usage } = useStore()
  const json = JSON.stringify({ ...instance, running: pids, login: login[instance.name] ?? null, usage: usage[instance.name] ?? null }, null, 2)
  return (
    <Paper sx={{ border: 1, borderColor: 'divider', position: 'relative' }}>
      <Box sx={{ position: 'absolute', top: 8, right: 8 }}>
        <CopyButton text={json} what="JSON copied" />
      </Box>
      <Box component="pre" sx={{ m: 0, p: 2, fontFamily: MONO, fontSize: 12.5, lineHeight: 1.6, bgcolor: 'shell.code', overflow: 'auto' }}>
        {json}
      </Box>
    </Paper>
  )
}

export function InstancePage({ name }: { name: string }): ReactNode {
  const { instances, running, login, view, navigate, start, openDialog, restore, notify } = useStore()
  const instance = instances?.find((i) => i.name === name)
  const pids = running[name] ?? []
  const tab: InstanceTab = view.page === 'instance' && view.tab ? view.tab : 'overview'
  const setTab = (t: InstanceTab): void => navigate({ page: 'instance', name, tab: t })
  const back = (): void => navigate({ page: instance?.removed ? 'removed' : 'instances' })

  if (instances === null) {
    return (
      <Box sx={{ p: 3 }}>
        <Skeleton width={200} height={40} />
        <Skeleton variant="rounded" height={300} sx={{ mt: 2 }} />
      </Box>
    )
  }
  if (!instance) {
    return (
      <Box sx={{ p: 3 }}>
        <EmptyState
          icon={<TravelExploreRounded />}
          title={`No instance named '${name}'`}
          action={
            <Button startIcon={<ArrowBackRounded />} onClick={() => navigate({ page: 'instances' })}>
              Back to instances
            </Button>
          }
        >
          It may have been renamed or deleted.
        </EmptyState>
      </Box>
    )
  }

  const tabs: { value: InstanceTab; label: string }[] = [
    { value: 'overview', label: 'Overview' },
    ...(instance.removed ? [] : [{ value: 'actions', label: 'Actions' }]),
    { value: 'sessions', label: 'Sessions' },
    ...toolFor(name).files.map((f) => ({ value: f.file, label: f.file })),
    ...(instance.removed ? [] : [{ value: 'shell', label: 'Shell' }]),
    { value: 'inspect', label: 'Inspect' }
  ]
  const current = tabs.some((t) => t.value === tab) ? tab : 'overview'
  const status = instance.removed ? undefined : login[name]
  const file = toolFor(name).files.find((f) => f.file === current)
  const headerUser = status ? (status.user ?? (status.state === 'logged-out' ? null : instance.account)) : instance.account

  return (
    <Box sx={{ p: 3, maxWidth: 1400 }}>
      <Breadcrumbs sx={{ mb: 1.5, fontSize: 13 }}>
        <Link component="button" underline="hover" color="inherit" onClick={back} sx={{ fontSize: 13 }}>
          {instance.removed ? 'Removed' : 'Instances'}
        </Link>
        <Typography sx={{ fontSize: 13, color: 'text.primary' }}>{name}</Typography>
      </Breadcrumbs>

      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 2 }}>
        <IconButton onClick={back} aria-label="Back" size="small">
          <ArrowBackRounded fontSize="small" />
        </IconButton>
        <InstanceAvatar name={name} removed={instance.removed} size={44} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <Typography variant="h5" noWrap>
              {name}
            </Typography>
            {instance.main && <OriginalChip name={name} />}
            {instance.removed ? <Chip size="small" label="Removed" /> : <StatusLabel pids={pids} />}
          </Stack>
          <Typography variant="body2" sx={{ color: 'text.secondary' }} noWrap>
            {instance.command ? <ToolLabel name={name} /> : 'Config folder kept by rm'}
            {headerUser && <> · {headerUser}</>}
          </Typography>
        </Box>
        {instance.removed ? (
          <Button variant="contained" startIcon={<RestoreFromTrashRounded />} onClick={() => void restore(name)}>
            Restore
          </Button>
        ) : (
          <>
            <Tooltip title="Open config folder">
              <IconButton onClick={() => void api.openPath(instance.config).catch((e) => notify(cleanError(e), 'error'))}>
                <FolderOpenOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={instance.main ? 'ai-instances never removes your originals' : 'Delete'}>
              <span>
                <IconButton disabled={instance.main} onClick={() => openDialog({ kind: 'delete', names: [name] })}>
                  <DeleteOutlineRounded fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <InstanceMenu instance={instance} running={pids.length > 0} />
            <Button variant="contained" startIcon={<PlayArrowRounded />} onClick={() => void start(name)}>
              Open in terminal
            </Button>
          </>
        )}
      </Stack>

      {instance.removed && (
        <Alert severity="info" sx={{ mb: 2 }}>
          This instance's command was removed, but its config folder (login, history, settings) was kept. Restore it to get{' '}
          <Mono>{name}</Mono> back, or delete the folder with Prune on the Removed page.
        </Alert>
      )}

      <Tabs value={current} onChange={(_e, v: InstanceTab) => setTab(v)} sx={{ borderBottom: 1, borderColor: 'divider', mb: 2.5 }}>
        {tabs.map((t) => (
          <Tab key={t.value} value={t.value} label={t.label} />
        ))}
      </Tabs>

      {current === 'overview' && <Overview instance={instance} pids={pids} />}
      {current === 'actions' && <ActionsTab instance={instance} />}
      {current === 'sessions' && <SessionsView instance={name} />}
      {file && <ConfigEditor key={file.file} name={name} info={file} running={pids.length > 0} />}
      {current === 'shell' && <ShellTab name={name} original={instance.main} />}
      {current === 'inspect' && <InspectTab instance={instance} pids={pids} />}
    </Box>
  )
}
