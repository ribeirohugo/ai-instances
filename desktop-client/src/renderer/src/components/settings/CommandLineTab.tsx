import RefreshRounded from '@mui/icons-material/RefreshRounded'
import { Alert, Button, Chip, Stack, TextField } from '@mui/material'
import { useState, type ReactNode } from 'react'
import { TOOLS } from '../../../../shared/tools'
import { api, isWindows } from '../../api'
import { useStore } from '../../store'
import { Mono } from '../common'
import { Card, Row } from './parts'

const SOURCE_LABEL = { installed: 'Installed', bundled: 'Bundled with the app', custom: 'Custom path', none: 'Not found' }

/** Offers to install or update the ai-instances command with the app's copy. Nothing when it is up to date. */
export function CliInstallAlert(): ReactNode {
  const { system, installCli } = useStore()
  const [installing, setInstalling] = useState(false)
  if (!system?.cli.installAction) return null
  const update = system.cli.installAction === 'update'
  return (
    <Alert
      severity={update ? 'warning' : 'info'}
      action={
        <Button
          color="inherit"
          size="small"
          disabled={installing}
          onClick={async () => {
            setInstalling(true)
            try {
              await installCli()
            } finally {
              setInstalling(false)
            }
          }}
        >
          {installing ? 'Installing…' : update ? 'Update' : 'Install'}
        </Button>
      }
    >
      {update ? (
        <>
          Your installed <Mono>ai-instances</Mono>
          {system.cli.installed?.version ? ` (${system.cli.installed.version})` : ''} is older than the copy bundled with the app, so the app uses the
          bundled one. Update it to use the same version in your terminal.
        </>
      ) : (
        <>
          Using the copy bundled with the app. Install the <Mono>ai-instances</Mono> command to also use it in your terminal.
        </>
      )}
    </Alert>
  )
}

function CustomPath(): ReactNode {
  const { settings, updateSettings } = useStore()
  const [cliPath, setCliPath] = useState(settings.cliPath)
  return (
    <Stack direction="row" spacing={1}>
      <TextField
        size="small"
        fullWidth
        value={cliPath}
        onChange={(e) => setCliPath(e.target.value)}
        placeholder={isWindows ? '%USERPROFILE%\\.local\\bin\\ai-instances.exe' : '~/.local/bin/ai-instances'}
        slotProps={{ htmlInput: { style: { fontFamily: 'inherit' }, 'aria-label': 'Custom path' } }}
      />
      <Button
        onClick={async () => {
          const f = await api.pickFile()
          if (f) setCliPath(f)
        }}
        sx={{ flexShrink: 0 }}
      >
        Browse
      </Button>
      <Button
        variant="contained"
        disabled={cliPath === settings.cliPath}
        onClick={() => void updateSettings({ cliPath: cliPath.trim() })}
        sx={{ flexShrink: 0 }}
      >
        Apply
      </Button>
    </Stack>
  )
}

export function CommandLineTab(): ReactNode {
  const { settings, system, refreshSystem, refresh } = useStore()
  const [checking, setChecking] = useState(false)

  const recheck = async (): Promise<void> => {
    setChecking(true)
    try {
      await refreshSystem()
      await refresh()
    } finally {
      setChecking(false)
    }
  }

  return (
    <>
      <Card
        title="ai-instances"
        description={
          <>
            Every change this app makes goes through <Mono>ai-instances</Mono>, so the app and your terminal always agree.
          </>
        }
      >
        <Stack spacing={1.5} sx={{ mb: 1.5, '&:empty': { display: 'none' } }}>
          {system && !system.cli.found && <Alert severity="error">{system.cli.error}</Alert>}
          <CliInstallAlert />
          {system && !system.cli.binDirOnPath && (
            <Alert severity="warning">
              <Mono>{system.binDir}</Mono> is not on your PATH, so terminals will not find <Mono>ai-instances</Mono> or the instance commands.
            </Alert>
          )}
        </Stack>
        <Row
          label="In use"
          value={
            system ? (
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <Chip size="small" label={SOURCE_LABEL[system.cli.source]} color={system.cli.found ? 'success' : 'error'} variant="outlined" />
                {system.cli.version && <span>version {system.cli.version}</span>}
              </Stack>
            ) : (
              '…'
            )
          }
        />
        <Row label="Program" value={<Mono sx={{ fontSize: 12.5 }}>{system?.cli.path ?? '—'}</Mono>} />
        <Row label="Launchers folder" value={<Mono sx={{ fontSize: 12.5 }}>{system?.binDir ?? '—'}</Mono>} />
      </Card>

      <Card title="Custom path" description="Use another copy of ai-instances. Leave it empty to detect it automatically.">
        {/* A new key resets the field when the saved path changes. */}
        <CustomPath key={settings.cliPath} />
      </Card>

      <Card title="AIs" description="The versions found on your PATH. All instances of an AI share its program, and its updates.">
        {TOOLS.map((t) => (
          <Row key={t.id} label={t.label} value={system ? (system.tools[t.id] ? `version ${system.tools[t.id]}` : 'Not installed') : '…'} />
        ))}
      </Card>

      <Button startIcon={<RefreshRounded />} onClick={() => void recheck()} disabled={checking} sx={{ alignSelf: 'flex-start' }}>
        {checking ? 'Checking…' : 'Check again'}
      </Button>
    </>
  )
}
