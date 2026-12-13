import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined'
import LightModeOutlined from '@mui/icons-material/LightModeOutlined'
import SettingsBrightnessOutlined from '@mui/icons-material/SettingsBrightnessOutlined'
import { ToggleButton, ToggleButtonGroup } from '@mui/material'
import type { ReactNode } from 'react'
import type { ThemeSetting } from '../../../../shared/types'
import { useStore } from '../../store'
import { Card } from './parts'

export function AppearanceTab(): ReactNode {
  const { settings, updateSettings } = useStore()
  return (
    <Card title="Theme" description="System follows the light or dark mode of your computer.">
      <ToggleButtonGroup
        exclusive
        size="small"
        value={settings.theme}
        onChange={(_e, v: ThemeSetting | null) => v && void updateSettings({ theme: v })}
      >
        <ToggleButton value="system" sx={{ gap: 1, px: 2 }}>
          <SettingsBrightnessOutlined fontSize="small" /> System
        </ToggleButton>
        <ToggleButton value="light" sx={{ gap: 1, px: 2 }}>
          <LightModeOutlined fontSize="small" /> Light
        </ToggleButton>
        <ToggleButton value="dark" sx={{ gap: 1, px: 2 }}>
          <DarkModeOutlined fontSize="small" /> Dark
        </ToggleButton>
      </ToggleButtonGroup>
    </Card>
  )
}
