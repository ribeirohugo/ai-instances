import FolderOpenOutlined from '@mui/icons-material/FolderOpenOutlined'
import { Button, MenuItem, Select, Stack, TextField, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import type { TerminalSetting } from '../../../../shared/types'
import { api, isWindows } from '../../api'
import { useStore } from '../../store'
import { Card, SettingSwitch } from './parts'

export function TerminalTab(): ReactNode {
  const { settings, updateSettings, system } = useStore()
  return (
    <>
      <Card title="Opening instances" description="Where “Open in terminal” starts an instance.">
        <Stack spacing={2}>
          {isWindows && (
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
              <Typography variant="body2" sx={{ width: 110, flexShrink: 0 }}>
                Terminal
              </Typography>
              <Select
                size="small"
                value={settings.terminal}
                onChange={(e) => void updateSettings({ terminal: e.target.value as TerminalSetting })}
                sx={{ minWidth: 300 }}
              >
                <MenuItem value="auto">Automatic {system?.hasWindowsTerminal ? '(Windows Terminal)' : '(Command Prompt window)'}</MenuItem>
                <MenuItem value="wt" disabled={system ? !system.hasWindowsTerminal : false}>
                  Windows Terminal
                </MenuItem>
                <MenuItem value="console">Command Prompt window</MenuItem>
              </Select>
            </Stack>
          )}
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" sx={{ width: 110, flexShrink: 0 }}>
              Start in folder
            </Typography>
            <TextField
              size="small"
              fullWidth
              value={settings.defaultCwd}
              placeholder={system ? `${system.home} (home folder)` : 'Home folder'}
              slotProps={{ input: { readOnly: true } }}
            />
            <Button
              startIcon={<FolderOpenOutlined />}
              onClick={async () => {
                const dir = await api.pickFolder(settings.defaultCwd || undefined)
                if (dir) await updateSettings({ defaultCwd: dir })
              }}
              sx={{ flexShrink: 0 }}
            >
              Browse
            </Button>
            {settings.defaultCwd && (
              <Button onClick={() => void updateSettings({ defaultCwd: '' })} sx={{ flexShrink: 0 }}>
                Reset
              </Button>
            )}
          </Stack>
        </Stack>
      </Card>

      <Card title="Terminal panel">
        <SettingSwitch name="showBackground" label="Show the app's own background commands" hint="The ones that list and inspect your instances." />
      </Card>
    </>
  )
}
