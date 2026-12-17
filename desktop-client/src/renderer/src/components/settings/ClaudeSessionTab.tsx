import { Alert, Button, Stack, TextField, Typography } from '@mui/material'
import { useState, type ReactNode } from 'react'
import { isSessionMessage, MAX_SESSION_MESSAGE } from '../../../../shared/planSession'
import { DEFAULT_SETTINGS } from '../../../../shared/types'
import { useStore } from '../../store'
import { Mono } from '../common'
import { Card, SettingSwitch } from './parts'

function MessageField(): ReactNode {
  const { settings, updateSettings } = useStore()
  const saved = settings.sessionMessage
  const [text, setText] = useState(saved)
  const value = text.trim()
  const valid = isSessionMessage(value)
  const save = (): void => {
    if (valid && value !== saved) void updateSettings({ sessionMessage: value })
  }
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Typography variant="body2" sx={{ width: 110, flexShrink: 0, pt: 1 }}>
        Message
      </Typography>
      <TextField
        size="small"
        fullWidth
        value={text}
        error={!valid}
        helperText={valid ? 'Short is best: it uses a little of the session.' : 'Enter a message. It cannot start with /, which is a command and starts no session.'}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
        }}
        slotProps={{ htmlInput: { 'aria-label': 'Message to send', maxLength: MAX_SESSION_MESSAGE } }}
      />
      {text !== DEFAULT_SETTINGS.sessionMessage && (
        <Button
          onClick={() => {
            setText(DEFAULT_SETTINGS.sessionMessage)
            void updateSettings({ sessionMessage: DEFAULT_SETTINGS.sessionMessage })
          }}
          sx={{ flexShrink: 0 }}
        >
          Reset
        </Button>
      )}
    </Stack>
  )
}

export function ClaudeSessionTab(): ReactNode {
  const { settings, system } = useStore()
  const isMac = system?.platform === 'darwin'
  return (
    <>
      <Card
        title="Starting the 5-hour session"
        description="The 5 hours of a Claude plan start with your first message. The app can send a tiny one, with the cheapest model at low effort, and only when no session is running."
      >
        <MessageField />
      </Card>
      <Card title="Automatic">
        <SettingSwitch
          name="autoStartSession"
          label="Start sessions automatically"
          disabled={isMac || !settings.checkUsage}
          hint={
            <>
              While the app is open, sends the message for every Claude Code instance with a subscription login, and your original <Mono>claude</Mono>, as
              soon as its session is over. Each message uses a little of the plan, the weekly limit included. Off, only the button on an instance's page
              sends it.
            </>
          }
        />
        {(isMac || !settings.checkUsage) && (
          <Alert severity="info" sx={{ mt: 1 }}>
            {isMac
              ? 'Not available on macOS yet: the app cannot read there whether a session is running.'
              : 'Needs Settings → Privacy → Check plan usage, to know whether a session is running.'}
          </Alert>
        )}
      </Card>
    </>
  )
}
