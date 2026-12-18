// Replaces the installed app with a new version, with electron-updater. It
// reads latest.yml (latest-linux.yml) from the GitHub release, downloads the
// installer it names and checks its SHA-512.

import { app } from 'electron'
import electronUpdater, { type ProgressInfo } from 'electron-updater'
import { isStoreApp, isWindows } from './paths'
import type { Installer } from './updater'

/**
 * The installer for this copy of the app, or null when it cannot replace
 * itself: the portable version is a single file the user keeps anywhere, macOS
 * only updates signed apps, the Microsoft Store updates the copies it installs,
 * and in development there is nothing installed.
 * Tells `onInstallError` when an installation did not start.
 */
export function createInstaller(onInstallError: (err: Error) => void): Installer | null {
  if (!app.isPackaged || isStoreApp) return null
  const supported = isWindows ? !process.env.PORTABLE_EXECUTABLE_FILE : process.platform === 'linux' && !!process.env.APPIMAGE
  if (!supported) return null

  const { autoUpdater } = electronUpdater
  // The user decides when to download and when to restart.
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false
  autoUpdater.disableWebInstaller = true
  autoUpdater.on('error', onInstallError)

  return {
    manifest: isWindows ? 'latest.yml' : 'latest-linux.yml',
    download: async (onProgress) => {
      const found = await autoUpdater.checkForUpdates()
      if (!found?.isUpdateAvailable) throw new Error('the new version is not available any more')
      const report = (p: ProgressInfo): void => onProgress(Math.round(p.percent))
      autoUpdater.on('download-progress', report)
      try {
        await autoUpdater.downloadUpdate()
      } finally {
        autoUpdater.off('download-progress', report)
      }
      return found.updateInfo.version
    },
    // Silent: the choices of the first installation are kept (build/installer.nsh).
    install: () => autoUpdater.quitAndInstall(true, true)
  }
}
