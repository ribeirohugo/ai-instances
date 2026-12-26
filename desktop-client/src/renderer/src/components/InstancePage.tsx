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
import { startFolder } from '../../../shared/projects'
import type { EnvShell, Instance, LiveSession, SessionState } from '../../../shared/types'
import { api, isWindows } from '../api'
import { absoluteTime, cleanError, formatSize, planLabel, relativeTime, tildePath, untilTime } from '../format'
import { dateLocale, msg, rich, t, tm } from '../i18n'
import { START_SESSION, useStore, type InstanceTab } from '../store'
import { MONO } from '../theme'
import { isOutdated } from '../usage'
import { BackIcon, CommandBox, CopyButton, EmptyState, InstanceAvatar, LoginLabel, Mono, SessionChip, StatusLabel, ToolLabel, UsageMeter, measuredTime } from './common'
import { CompareTab } from './CompareTab'
import { ConfigEditor } from './ConfigEditor'
import { FoldersTab } from './FoldersTab'
import { InstanceMenu } from './InstanceMenu'
import { LibraryView } from './LibraryPage'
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
        {t(tool.usageHelp)}
      </Typography>
    )
  } else if (!status || (status.state === 'logged-in' && !u)) body = loading
  else if (status.state === 'rejected') body = <Alert severity="error">{t('The server rejected this login. Open the instance and log in again.')}</Alert>
  else if (status.state !== 'logged-in' && !(status.state === 'unknown' && u?.limits.length)) {
    body = (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {status.state !== 'unknown'
          ? t('Log in to this instance to see its plan usage.')
          : status.error
            ? tm(status.error)
            : t('The login could not be checked.')}
      </Typography>
    )
  } else if (u.error && u.limits.length === 0) body = <Alert severity="info">{tm(u.error)}</Alert>
  else if (u.limits.length === 0) {
    body = (
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {t('This plan reports no usage limits.')}
      </Typography>
    )
  } else {
    body = (
      <Stack spacing={2}>
        {isOutdated(u) && (
          <Alert severity="warning">
            {t('These numbers are from {when}.', { when: measuredTime(u) })} {u.error && tm(u.error)}
          </Alert>
        )}
        {u.limits.map((l) => (
          <UsageMeter key={l.kind} limit={l} usage={u} />
        ))}
        {u.extraUsage && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {u.extraUsage.enabled ? t('Extra usage: on') : t('Extra usage: off')}
            {u.extraUsage.enabled &&
              u.extraUsage.percent !== null &&
              ` · ${t('{percent} of the monthly limit used', { percent: `${Math.round(u.extraUsage.percent)}%` })}`}
          </Typography>
        )}
      </Stack>
    )
  }
  return (
    <Section
      title={t('Plan usage')}
      action={
        <Tooltip title={t('Check the login and usage again now')}>
          <span>
            <Button
              size="small"
              disabled={busy}
              startIcon={busy ? <CircularProgress size={14} color="inherit" /> : <RefreshRounded fontSize="small" />}
              onClick={() => void recheck(name)}
            >
              {t('Recheck')}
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
            {t('Start 5-hour session')}
          </Button>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {sessionRunning
              ? t('A session is already running. You can start the next one when it resets, {when}.', { when: untilTime(sessionLimit(u)?.resetsAt ?? null) })
              : t('Sends a tiny message with the cheapest model, so the 5 hours start now. Does nothing if a session is running.')}
          </Typography>
        </Stack>
      )}
      <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 2 }}>
        {u && status?.state === 'logged-in' ? `${t('Last checked {when}.', { when: relativeTime(new Date(u.checkedAt).toISOString(), true) })} ` : ''}
        {t('Checking the login and usage does not use tokens.')}
      </Typography>
    </Section>
  )
}

/** Where Open in terminal starts this instance, and a way to change it. */
function StartFolderField({ name }: { name: string }): ReactNode {
  const { settings, updateSettings, system } = useStore()
  const own = settings.instanceFolders[name]
  const folder = startFolder(name, settings, system?.home ?? '~')
  const set = (dir: string | null): void => {
    const next = { ...settings.instanceFolders }
    if (dir) next[name] = dir
    else delete next[name]
    void updateSettings({ instanceFolders: next })
  }
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <FolderOpenOutlined fontSize="small" sx={{ color: 'text.secondary' }} />
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
        {rich('Starts in {folder}', { folder: <Mono sx={{ fontSize: 12.5 }}>{tildePath(folder, system?.home)}</Mono> })}
        {!own && (
          <Typography component="span" variant="caption" sx={{ color: 'text.disabled' }}>
            {' '}
            ({t('the default')})
          </Typography>
        )}
      </Typography>
      <Button
        size="small"
        onClick={async () => {
          const dir = await api.pickFolder(folder)
          if (dir) set(dir)
        }}
      >
        {t('Change')}
      </Button>
      {own && (
        <Button size="small" onClick={() => set(null)}>
          {t('Reset')}
        </Button>
      )}
    </Stack>
  )
}

/** The sessions open now, those that need the user first. */
function OpenSessions({ sessions }: { sessions: LiveSession[] }): ReactNode {
  const { system } = useStore()
  const order: SessionState[] = ['waiting', 'working', 'idle']
  const sorted = [...sessions].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))
  return (
    <Section title={t('Open sessions')}>
      <Stack spacing={1.25}>
        {sorted.map((s) => (
          <Stack key={s.key} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" noWrap>
                {s.title ? <bdi>{s.title}</bdi> : <em>{t('Untitled')}</em>}
              </Typography>
              <Typography variant="caption" component="div" noWrap sx={{ color: 'text.secondary' }}>
                {s.background && `${t('Background')} · `}
                <Mono>{tildePath(s.cwd, system?.home)}</Mono>
              </Typography>
            </Box>
            <SessionChip state={s.state} waitingFor={s.waitingFor} />
          </Stack>
        ))}
      </Stack>
    </Section>
  )
}

function Overview({ instance, pids }: { instance: Instance; pids: number[] }): ReactNode {
  const { openDialog, notify, login, runAction, setShare, activity } = useStore()
  const [sharing, setSharing] = useState(false)
  const n = instance.name
  const tool = toolFor(n)
  const status = instance.removed ? undefined : login[n]
  const user = status ? (status.user ?? (status.state === 'logged-out' ? null : instance.account)) : instance.account
  const logout = getAction(n, 'logout')
  const loggedIn = status ? status.state === 'logged-in' : instance.loggedIn
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' }, gap: 2, alignItems: 'start' }}>
      <Section title={t('Details')}>
        <Field label={t('AI')}>{tool.label}</Field>
        <Field label={t('Command')} copy={instance.command ?? undefined}>
          {instance.command ? <Mono>{instance.command}</Mono> : <em>{t('removed')}</em>}
        </Field>
        <Field label={t('Config folder')} copy={instance.config}>
          <Link component="button" onClick={() => void api.openPath(instance.config).catch((e) => notify(cleanError(e), 'error'))} sx={{ textAlign: 'left', fontFamily: MONO, fontSize: 12.5 }}>
            <bdi dir="ltr">{instance.config}</bdi>
          </Link>
        </Field>
        {instance.launchers.map((l) => (
          <Field key={l} label={l.toLowerCase().endsWith('.cmd') ? `${t('Launcher')} (cmd)` : isWindows ? `${t('Launcher')} (Git Bash)` : t('Launcher')} copy={l}>
            <Mono sx={{ fontSize: 12.5 }}>{l}</Mono>
          </Field>
        ))}
        <Field label={t('Account')}>
          {user ?? (
            <Typography component="span" sx={{ ...muted, fontStyle: 'italic' }}>
              {loggedIn ? t('{ai} does not say which', { ai: tool.label }) : t('Not logged in. Start it to log in.')}
            </Typography>
          )}
        </Field>
        {!instance.removed && (
          <Field label={t('Login')}>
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
                    · {t('valid until {date}', { date: new Date(status.expiresAt).toLocaleDateString(dateLocale()) })}
                  </Typography>
                )}
                <Box sx={{ flex: 1 }} />
                {status.state !== 'logged-in' && (
                  <Button size="small" onClick={() => void runAction(n, 'login')}>
                    {status.state === 'logged-out' ? t('Log in') : t('Log in again')}
                  </Button>
                )}
                {logout && status.state !== 'logged-out' && actionAvailable(logout, status.state) && (
                  <Button size="small" color="error" onClick={() => void runAction(n, 'logout')}>
                    {t('Log out')}
                  </Button>
                )}
              </Stack>
            ) : (
              <Skeleton width={120} />
            )}
          </Field>
        )}
        {!instance.removed && tool.usage && (
          <Field label={t('Plan')}>{planLabel(status?.plan ?? null) ?? <Typography component="span" sx={muted}>—</Typography>}</Field>
        )}
        <Field label={t('Organization')}>{((status?.org ?? instance.org) && <bdi>{status?.org ?? instance.org}</bdi>) || <Typography component="span" sx={muted}>—</Typography>}</Field>
        <Field label={t('Last used')}>
          {relativeTime(instance.lastUsed)}
          {instance.lastUsed && (
            <Typography component="span" sx={{ color: 'text.secondary', fontSize: 'inherit' }}>
              {' '}
              · {absoluteTime(instance.lastUsed)}
            </Typography>
          )}
        </Field>
        <Field label={t('Size on disk')}>{formatSize(instance.sizeBytes)}</Field>
        {instance.shares !== null && !instance.removed && (
          <Field label={t('Shared instructions')}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Switch
                size="small"
                checked={instance.shares}
                disabled={sharing}
                onChange={(e) => {
                  setSharing(true)
                  void setShare(n, e.target.checked).finally(() => setSharing(false))
                }}
                slotProps={{ input: { 'aria-label': t('Load my original {file}', { file: `~/${tool.mainDir}/${tool.share}` }) } }}
              />
              <Typography component="span" sx={{ color: 'text.secondary', fontSize: 'inherit' }}>
                {rich(instance.shares ? msg('Loads your {file}') : msg('Does not load your {file}'), {
                  file: <Mono>{`~/${tool.mainDir}/${tool.share}`}</Mono>
                })}
              </Typography>
            </Stack>
          </Field>
        )}
        <Field label={t('Status')}>
          <StatusLabel pids={pids} sessions={activity[n]} removed={instance.removed} />
        </Field>
      </Section>

      <Stack spacing={2}>
        {!instance.removed && !instance.main && tool.loginNote && status?.state === 'logged-out' && (
          <Alert
            severity="warning"
            action={
              <Button color="inherit" size="small" onClick={() => void runAction(n, 'login')}>
                {t('Log in')}
              </Button>
            }
          >
            {t(tool.loginNote)}
          </Alert>
        )}
        {!instance.removed && <UsageSection name={n} />}
        {!instance.removed && !!activity[n]?.length && <OpenSessions sessions={activity[n]} />}
        {!instance.removed && (
          <Section
            title={t('Run it')}
            action={
              <Button size="small" onClick={() => openDialog({ kind: 'start', name: n })}>
                {t('Open with options…')}
              </Button>
            }
          >
            <Stack spacing={1.25}>
              <StartFolderField name={n} />
              <CommandBox label={t('Start a session')} command={n} />
              <CommandBox label={t('Continue the last conversation')} command={`${n} ${tool.continueArgs}`} />
              <CommandBox label={t('Through the CLI')} command={`ai-instances run ${n}`} />
            </Stack>
          </Section>
        )}
        {instance.main ? (
          <Section title={t('Your original {ai}', { ai: tool.label })}>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.7 }}>
              {rich(
                'The plain {command} command with its config in {folder}, as it was before ai-instances. It is listed here so you can see its login and settings next to your instances. ai-instances never renames or removes it, and only changes its files when you do it in the tabs of this page.',
                { command: <Mono>{tool.id}</Mono>, folder: <Mono>~/{tool.mainDir}</Mono> }
              )}
            </Typography>
          </Section>
        ) : (
          <Section title={t('What is separate')}>
            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.7 }}>
              {t(
                'This instance has its own config folder, so its own login, settings, instructions, skills, MCP servers, plugins and history. The {ai} program and your project files are shared with every instance.',
                { ai: tool.label }
              )}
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
        {rich(
          "{ai} commands run with this instance's own config, the same as typing them after {command}. Their output appears in the terminal panel. Commands that need you, like logging in, open a terminal window.",
          { ai: toolFor(n).label, command: <Mono>{n}</Mono> }
        )}
      </Typography>
      {ACTION_GROUPS.filter((g) => actions.some((a) => a.group === g)).map((group) => (
        <Section key={group} title={t(group)}>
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
                    {t(a.label)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                    {t(a.description)}
                  </Typography>
                  <Mono sx={{ fontSize: 11.5, color: 'text.disabled', display: 'block', mt: 0.25 }}>{actionCommand(n, a)}</Mono>
                </Box>
                <Tooltip title={available ? '' : t('This instance is not logged in')}>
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
                      {a.terminal ? t('Open') : a.confirm ? t('Run…') : t('Run')}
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
      { shell: 'cmd', label: msg('Command Prompt'), prompt: '>' },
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
        {original
          ? rich('Point plain {command} back at your original {folder} in the current shell, after {env} pointed it at an instance.', {
              command: <Mono>{tool.id}</Mono>,
              folder: <Mono>~/{tool.mainDir}</Mono>,
              env: <Mono>ai-instances env &lt;name&gt;</Mono>
            })
          : rich('Point plain {command} at this instance in the current shell (the output of {env}). Useful for scripts and tools that call {command} by name.', {
              command: <Mono>{tool.id}</Mono>,
              env: <Mono>ai-instances env {name}</Mono>
            })}
      </Typography>
      {SHELLS.map((s) => (
        <Section key={s.shell} title={t(s.label)}>
          <Stack spacing={1.25}>
            <CommandBox label={t('Run this')} prompt={s.prompt} command={usage[s.shell]} />
            {lines[s.shell] === undefined ? (
              <Skeleton height={36} />
            ) : (
              <CommandBox label={t('Or paste what it prints')} prompt={s.prompt} command={lines[s.shell].split(/\r?\n/).filter((l) => !l.startsWith('#')).join('\n')} />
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
        <CopyButton text={json} what={t('JSON copied')} />
      </Box>
      <Box component="pre" dir="ltr" sx={{ m: 0, p: 2, fontFamily: MONO, fontSize: 12.5, lineHeight: 1.6, bgcolor: 'shell.code', overflow: 'auto' }}>
        {json}
      </Box>
    </Paper>
  )
}

export function InstancePage({ name }: { name: string }): ReactNode {
  const { instances, running, activity, login, view, navigate, start, openDialog, restore, notify } = useStore()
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
          title={t("No instance named '{name}'", { name })}
          action={
            <Button startIcon={<BackIcon />} onClick={() => navigate({ page: 'instances' })}>
              {t('Back to instances')}
            </Button>
          }
        >
          {t('It may have been renamed or deleted.')}
        </EmptyState>
      </Box>
    )
  }

  const tabs: { value: InstanceTab; label: string }[] = [
    { value: 'overview', label: t('Overview') },
    ...(instance.removed ? [] : [{ value: 'actions', label: t('Actions') }]),
    { value: 'sessions', label: t('Sessions') },
    ...(instance.removed ? [] : [{ value: 'compare', label: t('Compare') }, { value: 'folders', label: t('Trusted folders') }]),
    ...(!instance.removed && toolFor(name).library ? [{ value: 'library', label: t('Skills & agents') }] : []),
    ...toolFor(name).files.map((f) => ({ value: f.file, label: f.file })),
    ...(instance.removed ? [] : [{ value: 'shell', label: t('Shell') }]),
    { value: 'inspect', label: t('Inspect') }
  ]
  const current = tabs.some((t) => t.value === tab) ? tab : 'overview'
  const status = instance.removed ? undefined : login[name]
  const file = toolFor(name).files.find((f) => f.file === current)
  const headerUser = status ? (status.user ?? (status.state === 'logged-out' ? null : instance.account)) : instance.account

  return (
    <Box sx={{ p: 3, maxWidth: 1400 }}>
      <Breadcrumbs sx={{ mb: 1.5, fontSize: 13 }}>
        <Link component="button" underline="hover" color="inherit" onClick={back} sx={{ fontSize: 13 }}>
          {instance.removed ? t('Removed') : t('Instances')}
        </Link>
        <Typography sx={{ fontSize: 13, color: 'text.primary' }}>{name}</Typography>
      </Breadcrumbs>

      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 2 }}>
        <IconButton onClick={back} aria-label={t('Back')} size="small">
          <BackIcon fontSize="small" />
        </IconButton>
        <InstanceAvatar name={name} removed={instance.removed} size={44} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <Typography variant="h5" noWrap>
              {name}
            </Typography>
            {instance.main && <OriginalChip name={name} />}
            {instance.removed ? <Chip size="small" label={t('Removed')} /> : <StatusLabel pids={pids} sessions={activity[name]} />}
          </Stack>
          <Typography variant="body2" sx={{ color: 'text.secondary' }} noWrap>
            {instance.command ? <ToolLabel name={name} /> : t('Config folder kept by rm')}
            {headerUser && <> · {headerUser}</>}
          </Typography>
        </Box>
        {instance.removed ? (
          <Button variant="contained" startIcon={<RestoreFromTrashRounded />} onClick={() => void restore(name)}>
            {t('Restore')}
          </Button>
        ) : (
          <>
            <Tooltip title={t('Open config folder')}>
              <IconButton onClick={() => void api.openPath(instance.config).catch((e) => notify(cleanError(e), 'error'))}>
                <FolderOpenOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={instance.main ? t('ai-instances never removes your originals') : t('Delete')}>
              <span>
                <IconButton disabled={instance.main} onClick={() => openDialog({ kind: 'delete', names: [name] })}>
                  <DeleteOutlineRounded fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <InstanceMenu instance={instance} running={pids.length > 0} />
            <Button variant="contained" startIcon={<PlayArrowRounded />} onClick={() => void start(name)}>
              {t('Open in terminal')}
            </Button>
          </>
        )}
      </Stack>

      {instance.removed && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {rich(
            "This instance's command was removed, but its config folder (login, history, settings) was kept. Restore it to get {name} back, or delete the folder with Prune on the Removed page.",
            { name: <Mono>{name}</Mono> }
          )}
        </Alert>
      )}

      <Tabs value={current} onChange={(_e, v: InstanceTab) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ borderBottom: 1, borderColor: 'divider', mb: 2.5 }}>
        {tabs.map((x) => (
          <Tab key={x.value} value={x.value} label={x.label} />
        ))}
      </Tabs>

      {current === 'overview' && <Overview instance={instance} pids={pids} />}
      {current === 'actions' && <ActionsTab instance={instance} />}
      {current === 'sessions' && <SessionsView instance={name} />}
      {current === 'compare' && <CompareTab instance={instance} />}
      {current === 'folders' && <FoldersTab key={name} instance={instance} running={pids.length > 0} />}
      {current === 'library' && <LibraryView key={name} instance={name} />}
      {file && <ConfigEditor key={`${name}/${file.file}`} name={name} info={file} running={pids.length > 0} />}
      {current === 'shell' && <ShellTab name={name} original={instance.main} />}
      {current === 'inspect' && <InspectTab instance={instance} pids={pids} />}
    </Box>
  )
}
