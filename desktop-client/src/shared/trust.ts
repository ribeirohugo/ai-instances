// The folders an AI was told to trust, as shown on an instance's page. Used by
// the main process and the UI.

import { toolFor } from './names'
import { normalizeFolder } from './projects'
import type { ToolId } from './tools'

/** Whether trusting a folder also covers the folders in it. Codex looks at the project's own folder. */
const COVERS: Record<ToolId, boolean> = { claude: true, copilot: true, codex: false }

/**
 * The folders that keep any of `removed` trusted once those are no longer in
 * the list, because they are above it.
 */
export function stillCovering(name: string, removed: readonly string[], all: readonly string[], platform: string): string[] {
  if (!COVERS[toolFor(name).id]) return []
  const norm = (p: string): string => normalizeFolder(p, '', platform)
  const gone = removed.map(norm)
  return all.filter((folder) => {
    const f = norm(folder)
    const prefix = f.endsWith('/') ? f : f + '/'
    return !gone.includes(f) && gone.some((g) => g.startsWith(prefix))
  })
}
