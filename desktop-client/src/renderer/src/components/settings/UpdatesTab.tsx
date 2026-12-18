import RefreshRounded from '@mui/icons-material/RefreshRounded'
import { Alert, Button, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { api } from '../../api'
import { relativeTime } from '../../format'
import { rich, t, tm } from '../../i18n'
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
      <Card title={t('Versions')} description={t('Each version of the app comes with the matching ai-instances command, so one update brings both.')}>
        <Row label="AI Instances" value={system ? t('version {version}', { version: system.appVersion }) : '…'} />
        <Row
          label={t('ai-instances command')}
          value={!system ? '…' : installed
              ? installed.version
                ? t('version {version}', { version: installed.version })
                : t('unknown version')
              : t('Not installed: the app uses its own copy')}
        />
        <Stack spacing={1.5} sx={{ mt: 1.5 }}>
          {update.phase !== 'idle' ? (
            <UpdateAlert />
          ) : update.error ? (
            <Alert severity="warning">{t('Could not check for updates.')} {tm(update.error)}.</Alert>
          ) : (
            update.checkedAt !== null && <Alert severity="success">{t('You have the latest version.')}</Alert>
          )}
          <CliInstallAlert />
          {system?.storeApp && <Typography variant="body2">{t('The Microsoft Store updates this app.')}</Typography>}
          {system && !system.storeApp && (update.phase === 'idle' || update.phase === 'available') && (
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <Button startIcon={<RefreshRounded />} disabled={update.checking} onClick={() => void api.checkForUpdate()}>
                {update.checking ? t('Checking…') : t('Check for updates')}
              </Button>
              {update.checkedAt !== null && (
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {t('Last checked {when}.', { when: relativeTime(new Date(update.checkedAt).toISOString(), true) })}
                </Typography>
              )}
            </Stack>
          )}
        </Stack>
      </Card>

      {system && !system.storeApp && (
        <Card title={t('Automatic updates')}>
          <SettingSwitch
            name="checkUpdates"
            label={t('Check for updates automatically')}
            hint={rich('At start and every 6 hours. Asks {server} for the latest release.', { server: <Mono>api.github.com</Mono> })}
          />
          <SettingSwitch
            name="downloadUpdates"
            label={t('Download updates automatically')}
            hint={t('You still choose when to restart and install.')}
            disabled={!settings.checkUpdates}
          />
        </Card>
      )}
    </>
  )
}
