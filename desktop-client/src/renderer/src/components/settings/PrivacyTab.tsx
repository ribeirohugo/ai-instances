import type { ReactNode } from 'react'
import { useStore } from '../../store'
import { Mono } from '../common'
import { Card, SettingSwitch } from './parts'

export function PrivacyTab(): ReactNode {
  const { system } = useStore()
  // The Microsoft Store looks for updates of the copies it installs.
  const store = system?.storeApp === true
  return (
    <Card
      title="Network"
      description={
        store
          ? 'The app has no telemetry. This is the only request it makes on its own: turn it off to keep it offline. Starting Claude sessions automatically, off by default, needs it.'
          : 'The app has no telemetry. These are the only requests it makes on its own: turn both off to keep it offline. Starting Claude sessions automatically, off by default, needs the first one.'
      }
    >
      <SettingSwitch
        name="checkUsage"
        label="Check plan usage"
        hint={
          <>
            Sends the OAuth token of each Claude Code instance to <Mono>api.anthropic.com</Mono>, the same server Claude Code uses, and nowhere else.
          </>
        }
      />
      {!store && (
        <SettingSwitch
          name="checkUpdates"
          label="Check for updates automatically"
          hint={
            <>
              Asks <Mono>api.github.com</Mono> for the latest release. Sends no login, and nothing about your instances.
            </>
          }
        />
      )}
    </Card>
  )
}
