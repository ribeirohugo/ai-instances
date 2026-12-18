import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded'
import SystemUpdateAltRounded from '@mui/icons-material/SystemUpdateAltRounded'
import { Alert, Box, Button, ButtonBase, LinearProgress, Stack, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { useState, type ReactNode } from 'react'
import type { UpdateState } from '../../../shared/types'
import { api, REPO_URL } from '../api'
import { t, tm } from '../i18n'
import { useStore } from '../store'

/** What is going on with the new version, and what happens next. */
function describeUpdate(u: UpdateState): { title: string; hint: string } {
  const name = `AI Instances ${u.version}`
  switch (u.phase) {
    case 'available':
      return {
        title: t('{name} is available', { name }),
        hint: u.canInstall
          ? t('It comes with the matching ai-instances command.')
          : t('Download it from its release page to replace this copy.')
      }
    case 'downloading':
      return { title: `${t('Downloading {name}…', { name })} ${u.percent}%`, hint: '' }
    case 'ready':
      return {
        title: t('{name} is ready to install', { name }),
        hint: t('The app closes for a moment and opens again. Instances open in a terminal keep running.')
      }
    case 'installing':
      return { title: t('Installing {name}…', { name }), hint: '' }
    default:
      return { title: '', hint: '' }
  }
}

/** The next step towards the new version: download it, or restart to install it. */
function UpdateButton(): ReactNode {
  const { update } = useStore()
  if (update.phase === 'ready') {
    return (
      <Button variant="contained" size="small" onClick={() => void api.installUpdate()}>
        {t('Restart and install')}
      </Button>
    )
  }
  if (update.phase !== 'available') return null
  return update.canInstall ? (
    <Button variant="contained" size="small" onClick={() => void api.downloadUpdate()}>
      {update.error ? t('Try again') : t('Download')}
    </Button>
  ) : (
    <Button
      variant="contained"
      size="small"
      endIcon={<OpenInNewRounded />}
      onClick={() => void api.openExternal(update.url ?? `${REPO_URL}/releases`)}
    >
      {t('Release page')}
    </Button>
  )
}

/** The new version with its progress, release notes and next step. Nothing when there is none. */
export function UpdateAlert({ onLater }: { onLater?: () => void }): ReactNode {
  const { update } = useStore()
  if (update.phase === 'idle') return null
  const { title, hint } = describeUpdate(update)
  return (
    <Alert
      severity={update.error ? 'warning' : 'info'}
      icon={<SystemUpdateAltRounded fontSize="inherit" />}
      sx={{ alignItems: 'center', '& .MuiAlert-message': { flex: 1 }, '& .MuiAlert-action': { pt: 0, alignItems: 'center' } }}
      action={
        <Stack direction="row" spacing={1}>
          {update.canInstall && update.url && (
            <Button color="inherit" size="small" onClick={() => void api.openExternal(update.url!)}>
              {t('Release notes')}
            </Button>
          )}
          {onLater && (
            <Button color="inherit" size="small" onClick={onLater}>
              {t('Later')}
            </Button>
          )}
          <UpdateButton />
        </Stack>
      }
    >
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {title}
      </Typography>
      {(update.error || hint) && <Typography variant="body2">{update.error ? tm(update.error) : hint}</Typography>}
      {update.phase === 'downloading' && (
        <LinearProgress variant="determinate" value={update.percent} aria-label={t('Download progress')} sx={{ mt: 0.75, borderRadius: 2 }} />
      )}
    </Alert>
  )
}

/**
 * Tells about a new version above every page. "Later" hides it until the app
 * starts again or there is a next step; the status bar keeps showing it.
 */
export function UpdateBanner(): ReactNode {
  const { update, view } = useStore()
  const [hidden, setHidden] = useState('')
  const key = `${update.phase} ${update.version}`
  // The Updates settings show the same.
  if (update.phase === 'idle' || hidden === key || (view.page === 'settings' && view.tab === 'updates')) return null
  return (
    <Box sx={{ borderBottom: 1, borderColor: 'divider', flexShrink: 0, '& .MuiAlert-root': { borderRadius: 0 } }}>
      <UpdateAlert onLater={update.phase === 'installing' ? undefined : () => setHidden(key)} />
    </Box>
  )
}

/** The new version in the status bar; opens the Updates settings. */
export function UpdateStatus(): ReactNode {
  const { update, navigate } = useStore()
  if (update.phase === 'idle') return null
  const text = {
    available: t('Update available: {version}', { version: update.version ?? '' }),
    downloading: `${t('Downloading update…')} ${update.percent}%`,
    ready: t('Restart to update'),
    installing: t('Installing update…')
  }[update.phase]
  return (
    <ButtonBase
      onClick={() => navigate({ page: 'settings', tab: 'updates' })}
      sx={{
        gap: 0.75,
        px: 1,
        height: 22,
        borderRadius: 1,
        whiteSpace: 'nowrap',
        color: 'primary.main',
        bgcolor: (t) => alpha(t.palette.primary.main, 0.12),
        '&:hover': { bgcolor: (t) => alpha(t.palette.primary.main, 0.2) }
      }}
    >
      <SystemUpdateAltRounded sx={{ fontSize: 15 }} />
      <Typography variant="caption" sx={{ fontWeight: 600 }}>
        {text}
      </Typography>
    </ButtonBase>
  )
}
