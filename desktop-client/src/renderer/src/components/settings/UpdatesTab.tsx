import RefreshRounded from '@mui/icons-material/RefreshRounded'
import { Alert, Button, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { api } from '../../api'
import { relativeTime } from '../../format'
import { useStore } from '../../store'
import { Mono } from '../common'
import { UpdateAlert } from '../Update'
import { CliInstallAlert } from './CommandLineTab'
import { Card, Row, SettingSwitch } from './parts'

export function UpdatesTab(): ReactNode {
  const { settings, system, update } = useStore()
  const installed = system?.cli.installed
  return (
    <>
      <Card title="Versions" description="Each version of the app comes with the matching ai-instances command, so one update brings both.">
        <Row label="AI Instances" value={system ? `version ${system.appVersion}` : '…'} />
        <Row
          label="ai-instances command"
          value={!system ? '…' : installed ? `version ${installed.version ?? 'unknown'}` : 'Not installed: the app uses its own copy'}
        />
        <Stack spacing={1.5} sx={{ mt: 1.5 }}>
          {update.phase !== 'idle' ? (
            <UpdateAlert />
          ) : update.error ? (
            <Alert severity="warning">Could not check for updates. {update.error}.</Alert>
          ) : (
            update.checkedAt !== null && <Alert severity="success">You have the latest version.</Alert>
          )}
          <CliInstallAlert />
          {system?.storeApp && <Typography variant="body2">The Microsoft Store updates this app.</Typography>}
          {system && !system.storeApp && (update.phase === 'idle' || update.phase === 'available') && (
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <Button startIcon={<RefreshRounded />} disabled={update.checking} onClick={() => void api.checkForUpdate()}>
                {update.checking ? 'Checking…' : 'Check for updates'}
              </Button>
              {update.checkedAt !== null && (
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Last checked {relativeTime(new Date(update.checkedAt).toISOString()).toLowerCase()}
                </Typography>
              )}
            </Stack>
          )}
        </Stack>
      </Card>

      {system && !system.storeApp && (
        <Card title="Automatic updates">
          <SettingSwitch
            name="checkUpdates"
            label="Check for updates automatically"
            hint={
              <>
                At start and every 6 hours. Asks <Mono>api.github.com</Mono> for the latest release.
              </>
            }
          />
          <SettingSwitch
            name="downloadUpdates"
            label="Download updates automatically"
            hint="You still choose when to restart and install."
            disabled={!settings.checkUpdates}
          />
        </Card>
      )}
    </>
  )
}
