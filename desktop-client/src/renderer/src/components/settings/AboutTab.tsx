import { Button, Stack, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { api, REPO_URL } from '../../api'
import { useStore } from '../../store'
import { Card, Row } from './parts'

export function AboutTab(): ReactNode {
  const { system } = useStore()
  return (
    <Card title="AI Instances">
      <Row label="App" value={system ? `version ${system.appVersion}` : '…'} />
      <Row label="ai-instances" value={system ? (system.cli.version ? `version ${system.cli.version}` : 'Not found') : '…'} />
      <Row label="Electron" value={system?.electronVersion ?? '…'} />
      <Row label="Settings stored in" value="the app's user data folder" />
      <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
        <Button onClick={() => void api.openExternal(REPO_URL)}>Project on GitHub</Button>
        <Button onClick={() => void api.openExternal(`${REPO_URL}/releases`)}>Releases</Button>
      </Stack>
      <Typography variant="caption" sx={{ display: 'block', color: 'text.disabled', mt: 1 }}>
        Not affiliated with Anthropic, GitHub or OpenAI. Claude Code, GitHub Copilot and Codex are their products.
      </Typography>
    </Card>
  )
}
