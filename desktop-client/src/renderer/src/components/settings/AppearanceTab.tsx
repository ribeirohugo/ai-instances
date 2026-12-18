import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined'
import LightModeOutlined from '@mui/icons-material/LightModeOutlined'
import SettingsBrightnessOutlined from '@mui/icons-material/SettingsBrightnessOutlined'
import { MenuItem, Select, ToggleButton, ToggleButtonGroup } from '@mui/material'
import type { ReactNode } from 'react'
import { LANGUAGE_IDS, LANGUAGES, resolveLanguage, type LanguageSetting } from '../../../../shared/languages'
import type { ThemeSetting } from '../../../../shared/types'
import { t } from '../../i18n'
import { useStore } from '../../store'
import { Card } from './parts'

export function AppearanceTab(): ReactNode {
  const { settings, updateSettings } = useStore()
  return (
    <>
      <Card
        title={t('Language')}
        description={t('System uses the language of your computer, or English when the app does not have it. What ai-instances and the AIs print stays in English.')}
      >
        <Select
          size="small"
          value={settings.language}
          onChange={(e) => void updateSettings({ language: e.target.value as LanguageSetting })}
          inputProps={{ 'aria-label': t('Language') }}
          sx={{ minWidth: 300 }}
        >
          <MenuItem value="system">
            {t('System')} ({LANGUAGES[resolveLanguage('system', navigator.languages)]})
          </MenuItem>
          {LANGUAGE_IDS.map((id) => (
            <MenuItem key={id} value={id} lang={id}>
              {LANGUAGES[id]}
            </MenuItem>
          ))}
        </Select>
      </Card>

      <Card title={t('Theme')} description={t('System follows the light or dark mode of your computer.')}>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={settings.theme}
          onChange={(_e, v: ThemeSetting | null) => v && void updateSettings({ theme: v })}
        >
          <ToggleButton value="system" sx={{ gap: 1, px: 2 }}>
            <SettingsBrightnessOutlined fontSize="small" /> {t('System')}
          </ToggleButton>
          <ToggleButton value="light" sx={{ gap: 1, px: 2 }}>
            <LightModeOutlined fontSize="small" /> {t('Light')}
          </ToggleButton>
          <ToggleButton value="dark" sx={{ gap: 1, px: 2 }}>
            <DarkModeOutlined fontSize="small" /> {t('Dark')}
          </ToggleButton>
        </ToggleButtonGroup>
      </Card>
    </>
  )
}
