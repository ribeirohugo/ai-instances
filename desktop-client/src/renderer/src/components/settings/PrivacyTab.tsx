import type { ReactNode } from 'react'
import { rich, t } from '../../i18n'
import { useStore } from '../../store'
import { Mono } from '../common'
import { Card, SettingSwitch } from './parts'

export function PrivacyTab(): ReactNode {
  const { system } = useStore()
  // The Microsoft Store looks for updates of the copies it installs.
  const store = system?.storeApp === true
  return (
    <Card
      title={t('Network')}
      description={
        store
          ? t('The app has no telemetry. This is the only request it makes on its own: turn it off to keep it offline. Starting Claude sessions automatically, off by default, needs it.')
          : t('The app has no telemetry. These are the only requests it makes on its own: turn both off to keep it offline. Starting Claude sessions automatically, off by default, needs the first one.')
      }
    >
      <SettingSwitch
        name="checkUsage"
        label={t('Check plan usage')}
        hint={rich('Sends the OAuth token of each Claude Code instance to {server}, the same server Claude Code uses, and nowhere else.', {
          server: <Mono>api.anthropic.com</Mono>
        })}
      />
      {!store && (
        <SettingSwitch
          name="checkUpdates"
          label={t('Check for updates automatically')}
          hint={rich('Asks {server} for the latest release. Sends no login, and nothing about your instances.', {
            server: <Mono>api.github.com</Mono>
          })}
        />
      )}
    </Card>
  )
}
