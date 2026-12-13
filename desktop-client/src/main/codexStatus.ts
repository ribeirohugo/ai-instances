import type { LoginState } from '../shared/types'

/** Text of any answer of `codex login status`, as opposed to cmd's "not recognized". */
export const CODEX_STATUS = /logged in|api key configured|checking login status/i

/** Reads `codex login status`, which prints one line and exits with 0 when logged in. */
export function parseCodexStatus(code: number, text: string): { state: LoginState; method?: string | null; error?: string } {
  if (code === 0) {
    // The API key line shows part of the key: keep only the kind of login.
    const using = /Logged in using (.+)/.exec(text)?.[1].trim()
    return { state: 'logged-in', method: using ?? (/API key/i.test(text) ? 'API key' : null) }
  }
  if (/not logged in/i.test(text)) return { state: 'logged-out' }
  return { state: 'unknown', error: 'Could not read the output of codex login status' }
}
