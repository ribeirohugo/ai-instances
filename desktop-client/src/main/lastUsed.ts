// An instance's "last used" time is the modified time of files its AI writes
// (see usedFiles). The AI may touch them whenever it runs, including when the
// app runs it for a check or an action, so the app puts the times back.

import { stat, utimes } from 'node:fs/promises'
import { usedFiles } from './paths'

/** Runs `work`, then restores the modified times of the instance's files that changed. */
export async function keepLastUsed<T>(name: string, work: () => Promise<T>): Promise<T> {
  const files = await Promise.all(usedFiles(name).map(async (file) => ({ file, before: await stat(file).catch(() => null) })))
  try {
    return await work()
  } finally {
    for (const { file, before } of files) {
      const after = before ? await stat(file).catch(() => null) : null
      if (before && after && after.mtimeMs !== before.mtimeMs) await utimes(file, before.atime, before.mtime).catch(() => undefined)
    }
  }
}
