import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined'
import FileUploadOutlined from '@mui/icons-material/FileUploadOutlined'
import { Button, Stack } from '@mui/material'
import type { ReactNode } from 'react'
import { t } from '../../i18n'
import { useStore } from '../../store'
import { Card } from './parts'

export function BackupTab(): ReactNode {
  const { exportSettings, importSettings } = useStore()
  return (
    <Card
      title={t('Export and import')}
      description={t('Save the settings of this app to a file, to keep them or use them on another computer. Importing replaces the current ones. The custom path of ai-instances is left out, and so are your instances and their logins.')}
    >
      <Stack direction="row" spacing={1}>
        <Button variant="outlined" startIcon={<FileUploadOutlined />} onClick={() => void exportSettings()}>
          {t('Export…')}
        </Button>
        <Button variant="outlined" startIcon={<FileDownloadOutlined />} onClick={() => void importSettings()}>
          {t('Import…')}
        </Button>
      </Stack>
    </Card>
  )
}
