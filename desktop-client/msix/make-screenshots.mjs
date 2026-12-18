// Takes the screenshots of the Store listing, in store-listing/screenshots/, with
// made-up accounts: a home folder of its own, and stand-ins for claude, copilot
// and codex. It never looks at your real instances, except
// that an AI running on this computer right now can show up as "Running".
//
// Usage: npm run msix:screenshots      (Windows; needs npm run build:core once)

import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const here = dirname(fileURLToPath(import.meta.url))
const root = dirname(here)
const out = join(here, 'store-listing', 'screenshots')
const electron = createRequire(import.meta.url)('electron')
const core = join(root, 'core-bin', 'ai-instances.exe')

/** Pixels: the size of the screenshots in the desktop_apps repository. */
const WIDTH = 1400
const HEIGHT = 950

/**
 * File name, page (see "screenshots and debugging" in the README) and theme.
 * 1-cover.png is the hero art, written by generate-store-art.py from 2-instances.png.
 */
const SHOTS = [
  ['2-instances', 'instances', 'dark'],
  ['3-create', 'instances&create', 'dark'],
  ['4-sessions', 'sessions', 'dark'],
  ['5-assistant', 'instances&assistant', 'dark'],
  ['6-actions', 'instance/claude-work/actions', 'dark'],
  ['7-config', 'instance/claude-work/CLAUDE.md', 'dark'],
  ['8-instances-light', 'instances', 'light']
]

if (process.platform !== 'win32') throw new Error('The Store screenshots are taken on Windows')
if (!existsSync(core)) throw new Error('core-bin/ai-instances.exe is missing: run npm run build:core first')

// Its path is in the pictures, so it has no user name of this computer in it.
const home = join(process.env.PUBLIC ?? 'C:\\Users\\Public', 'jane')
if (existsSync(home)) throw new Error(`${home} already exists: check what is in it, and delete it if it is left over from this script`)
const bin = join(home, '.local', 'bin')
const instances = join(home, '.ai-instances')
const system = process.env.SystemRoot ?? 'C:\\Windows'

// Only what the app needs from this computer: no variable of a real login gets through.
const env = {
  SystemRoot: system,
  windir: system,
  ComSpec: join(system, 'System32', 'cmd.exe'),
  PATHEXT: '.COM;.EXE;.BAT;.CMD',
  PATH: [bin, join(home, 'ai'), join(system, 'System32'), system, join(system, 'System32', 'WindowsPowerShell', 'v1.0')].join(';'),
  USERPROFILE: home,
  HOMEDRIVE: home.slice(0, 2),
  HOMEPATH: home.slice(2),
  APPDATA: join(home, 'AppData', 'Roaming'),
  LOCALAPPDATA: join(home, 'AppData', 'Local'),
  TEMP: join(home, 'temp'),
  TMP: join(home, 'temp'),
  AI_INSTANCE_BIN: bin,
  AI_INSTANCES_DIR: instances
}

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content, null, 2))
}

const minutesAgo = (n) => new Date(Date.now() - n * 60_000)
const age = (path, minutes) => utimesSync(path, minutesAgo(minutes), minutesAgo(minutes))

/** A stand-in for an AI: answers the questions the app asks, and nothing else. */
function fakeAi(name, lines) {
  write(join(home, 'ai', `${name}.cmd`), ['@echo off', ...lines, 'exit /b 0'].join('\r\n') + '\r\n')
}

function claude(dir, stateFile, login, minutes) {
  write(stateFile, { oauthAccount: { emailAddress: login.email, organizationName: login.orgName } })
  age(stateFile, minutes)
  write(join(dir, 'login.json'), JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', ...login }))
}

let sessions = 0
function claudeSession(dir, project, title, prompts, minutes) {
  const id = `00000000-0000-4000-8000-${String(++sessions).padStart(12, '0')}`
  const cwd = `C:\\code\\${project}`
  const records = [{ type: 'ai-title', aiTitle: title }]
  prompts.forEach(([prompt, reply], i) => {
    const timestamp = minutesAgo(minutes + 30 - i).toISOString()
    records.push({ type: 'user', timestamp, cwd, gitBranch: 'main', message: { content: prompt } })
    records.push({ type: 'assistant', timestamp, cwd, message: { id: `m${i}`, content: [{ type: 'text', text: reply }] } })
  })
  records.push({ type: 'last-prompt', lastPrompt: prompts.at(-1)[0] })
  const file = join(dir, 'projects', `C--code-${project}`, `${id}.jsonl`)
  write(file, records.map((r) => JSON.stringify(r)).join('\n') + '\n')
  age(file, minutes)
}

function copilot(dir, user, minutes) {
  write(join(dir, 'config.json'), { lastLoggedInUser: { host: 'https://github.com', login: user } })
  write(join(dir, 'session-store.db'), '')
  age(join(dir, 'session-store.db'), minutes)
}

function codex(dir, minutes) {
  write(join(dir, 'auth.json'), {})
  write(join(dir, 'history.jsonl'), '')
  age(join(dir, 'history.jsonl'), minutes)
}

async function demoData() {
  for (const dir of [bin, env.APPDATA, env.LOCALAPPDATA, env.TEMP]) mkdirSync(dir, { recursive: true })
  fakeAi('claude', [
    'if "%1"=="--version" echo 2.5.0 (Claude Code)',
    'if not "%1"=="auth" exit /b 0',
    'if defined CLAUDE_CONFIG_DIR (type "%CLAUDE_CONFIG_DIR%\\login.json") else (type "%USERPROFILE%\\.claude\\login.json")'
  ])
  fakeAi('copilot', ['if "%1"=="--version" echo 1.0.125'])
  fakeAi('codex', ['if "%1"=="--version" echo codex-cli 0.177.3', 'if "%1"=="login" echo Logged in using ChatGPT'])

  const names = ['claude-work', 'claude-personal', 'copilot-work', 'copilot-personal', 'codex-work']
  await run(core, ['self', 'install'], { env })
  for (const name of names) await run(core, ['create', name], { env })
  const dir = (name) => join(instances, name)

  claude(join(home, '.claude'), join(home, '.claude.json'), { email: 'me@example.com', orgName: 'Jane Doe', subscriptionType: 'pro' }, 190)
  claude(dir('claude-work'), join(dir('claude-work'), '.claude.json'), { email: 'jane@acme.dev', orgName: 'Acme Inc.', subscriptionType: 'team' }, 4)
  claude(dir('claude-personal'), join(dir('claude-personal'), '.claude.json'), { email: 'jane@example.com', orgName: 'Jane Doe', subscriptionType: 'max' }, 1500)
  copilot(join(home, '.copilot'), 'janedoe', 4000)
  copilot(dir('copilot-work'), 'janedoe-acme', 130)
  copilot(dir('copilot-personal'), 'janedoe', 2900)
  codex(join(home, '.codex'), 9000)
  codex(dir('codex-work'), 300)

  write(
    join(dir('claude-work'), 'CLAUDE.md'),
    '# Acme\n\n- Use TypeScript in strict mode, and write a test for every fix.\n- Commit messages follow Conventional Commits.\n- Ask before adding a dependency.\n- Never push to main: open a pull request.\n'
  )
  claudeSession(dir('claude-work'), 'checkout-api', 'Fix flaky payment tests', [
    ['The payment tests fail about once in ten runs. Find out why.', 'Two tests share one fake clock. The second starts before the first resets it.'],
    ['Give each test its own clock', 'Done: every test now creates its own clock. 200 runs in a row pass.']
  ], 4)
  claudeSession(dir('claude-work'), 'checkout-api', 'Add refunds to the API', [['Add an endpoint for partial refunds', 'Added `POST /payments/:id/refunds`, with tests.']], 320)
  claudeSession(dir('claude-work'), 'design-system', 'Dark theme for the date picker', [['The date picker ignores the dark theme', 'It used fixed colors. It now reads them from the theme.']], 1600)
  claudeSession(dir('claude-personal'), 'recipes', 'Import recipes from a web page', [['Read the ingredients from a recipe page', 'It now reads the structured data most recipe sites have.']], 1500)
  claudeSession(dir('claude-personal'), 'garden', 'Watering schedule', [['Skip watering when it rained yesterday', 'The schedule now checks yesterday\'s rain first.']], 4300)
  claudeSession(join(home, '.claude'), 'dotfiles', 'Tidy up the shell profile', [['Why does my shell take two seconds to start?', 'It loads a version manager every time. It now loads on first use.']], 190)
}

async function shoot([file, view, theme]) {
  // A profile of its own for each, so that they can run side by side.
  const profile = join(home, 'profiles', file)
  write(join(profile, 'settings.json'), { language: 'en', theme, checkUsage: false, checkUpdates: false })
  const image = join(out, `${file}.png`)
  rmSync(image, { force: true })
  const flags = [
    `--user-data-dir=${profile}`,
    '--force-device-scale-factor=1',
    // The windows cover each other, and covered windows are not drawn otherwise.
    '--disable-features=CalculateNativeWinOcclusion',
    '--disable-backgrounding-occluded-windows'
  ]
  await run(electron, [root, ...flags], {
    env: {
      ...env,
      AI_INSTANCES_DESKTOP_VIEW: view,
      AI_INSTANCES_DESKTOP_SCREENSHOT: image,
      AI_INSTANCES_DESKTOP_SCREENSHOT_DELAY: '9000',
      AI_INSTANCES_DESKTOP_SCREENSHOT_SIZE: `${WIDTH}x${HEIGHT}`
    },
    timeout: 60_000
  })
  if (!existsSync(image)) throw new Error(`No screenshot of ${view}`)
  // An empty window compresses to almost nothing.
  if (statSync(image).size < 40_000) throw new Error(`The screenshot of ${view} is blank`)
  // The size is in the header of the PNG. A screen that is too small makes the window smaller.
  const header = readFileSync(image)
  const size = `${header.readUInt32BE(16)}x${header.readUInt32BE(20)}`
  if (size !== `${WIDTH}x${HEIGHT}`) throw new Error(`The screenshot of ${view} is ${size}, not ${WIDTH}x${HEIGHT}`)
}

try {
  mkdirSync(out, { recursive: true })
  await demoData()
  // Three at a time: more would be too slow to load before the picture is taken.
  const queue = SHOTS.values()
  const worker = async () => {
    for (const shot of queue) await shoot(shot)
  }
  await Promise.all([worker(), worker(), worker()])
  console.log(`msix: took ${SHOTS.length} screenshots in msix/store-listing/screenshots`)
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
