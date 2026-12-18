import ImportExportRounded from '@mui/icons-material/ImportExportRounded'
import InfoOutlined from '@mui/icons-material/InfoOutlined'
import LockOutlined from '@mui/icons-material/LockOutlined'
import PaletteOutlined from '@mui/icons-material/PaletteOutlined'
import SystemUpdateAltRounded from '@mui/icons-material/SystemUpdateAltRounded'
import TerminalRounded from '@mui/icons-material/TerminalRounded'
import TimerOutlined from '@mui/icons-material/TimerOutlined'
import WebAssetOutlined from '@mui/icons-material/WebAssetOutlined'
import { Badge, Box, Stack, Tab, Tabs } from '@mui/material'
import type { ReactElement, ReactNode } from 'react'
import { SETTINGS_TABS, type SettingsTab } from '../../../shared/assistant'
import { useStore } from '../store'
import { PageHeader } from './common'
import { AboutTab } from './settings/AboutTab'
import { AppearanceTab } from './settings/AppearanceTab'
import { BackupTab } from './settings/BackupTab'
import { ClaudeSessionTab } from './settings/ClaudeSessionTab'
import { CommandLineTab } from './settings/CommandLineTab'
import { PrivacyTab } from './settings/PrivacyTab'
import { TerminalTab } from './settings/TerminalTab'
import { UpdatesTab } from './settings/UpdatesTab'

const TABS: Record<SettingsTab, { label: string; icon: ReactElement; content: ReactElement }> = {
  appearance: { label: 'Appearance', icon: <PaletteOutlined fontSize="small" />, content: <AppearanceTab /> },
  terminal: { label: 'Terminal', icon: <WebAssetOutlined fontSize="small" />, content: <TerminalTab /> },
  'command-line': { label: 'Command line', icon: <TerminalRounded fontSize="small" />, content: <CommandLineTab /> },
  'claude-session': { label: 'Claude session', icon: <TimerOutlined fontSize="small" />, content: <ClaudeSessionTab /> },
  updates: { label: 'Updates', icon: <SystemUpdateAltRounded fontSize="small" />, content: <UpdatesTab /> },
  privacy: { label: 'Privacy', icon: <LockOutlined fontSize="small" />, content: <PrivacyTab /> },
  backup: { label: 'Export and import', icon: <ImportExportRounded fontSize="small" />, content: <BackupTab /> },
  about: { label: 'About', icon: <InfoOutlined fontSize="small" />, content: <AboutTab /> }
}

export function SettingsPage({ tab = 'appearance' }: { tab?: SettingsTab }): ReactNode {
  const { navigate, update, system } = useStore()
  // A dot on the tabs with something to do.
  const attention: Partial<Record<SettingsTab, boolean>> = {
    updates: update.phase !== 'idle',
    'command-line': system?.cli.installAction === 'update' || system?.cli.found === false
  }

  return (
    <Box sx={{ p: 3, maxWidth: 1040 }}>
      <PageHeader title="Settings" subtitle="Preferences for this app. Instances themselves are configured on their own page." />
      <Stack direction="row" spacing={3} sx={{ alignItems: 'flex-start' }}>
        <Tabs
          orientation="vertical"
          value={tab}
          onChange={(_e, t: SettingsTab) => navigate({ page: 'settings', tab: t })}
          aria-label="Settings"
          sx={{ width: 184, flexShrink: 0, borderRight: 1, borderColor: 'divider' }}
        >
          {SETTINGS_TABS.map((t) => (
            <Tab
              key={t}
              value={t}
              id={`settings-tab-${t}`}
              aria-controls={`settings-panel-${t}`}
              iconPosition="start"
              icon={
                <Badge variant="dot" color="primary" invisible={!attention[t]}>
                  {TABS[t].icon}
                </Badge>
              }
              label={TABS[t].label}
              sx={{ justifyContent: 'flex-start', minHeight: 40, px: 1.5, textAlign: 'left' }}
            />
          ))}
        </Tabs>
        <Stack spacing={2} role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`} sx={{ flex: 1, minWidth: 0 }}>
          {TABS[tab].content}
        </Stack>
      </Stack>
    </Box>
  )
}
