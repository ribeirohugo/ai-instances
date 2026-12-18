// Makes the Microsoft Store package (.msix) of the app, in dist/msix/
// (a test copy in dist/msix-test/).
//
// Usage: npm run msix               package to upload to Partner Center
//        npm run msix -- --test     installs a test copy on this computer
//
// Settings come from msix/.env (see .env.example). The package is not signed:
// the Store signs it. `--test` needs no .env; it uses an identity of its own
// and Windows' Developer Mode, which runs unsigned packages from a folder.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Arch, build, Platform } from 'electron-builder'
import { getWindowsKitsBundle } from 'app-builder-lib/out/toolsets/windows.js'
import { readConfig } from './config.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = dirname(here)
const test = process.argv.includes('--test')
// A test copy runs from its folder, so other builds must leave it alone.
const output = join(root, 'dist', test ? 'msix-test' : 'msix')

function fail(message) {
  console.error(`msix: ${message.replace(/\n/g, '\nmsix: ')}`)
  process.exit(1)
}

if (process.platform !== 'win32') fail('Store packages can only be made on Windows')

const envFile = join(here, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)

const appVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
let config
try {
  config = readConfig(process.env, appVersion, test)
} catch (err) {
  fail(`${err.message}\nFill in msix/.env (see msix/README.md), or try the package on this computer with: npm run msix -- --test`)
}
// Only this computer's architecture can be installed on it.
if (test) config.archs = [process.arch]

/** electron-builder writes the app's own version, which the Store would reject. */
function setVersion(manifest) {
  const xml = readFileSync(manifest, 'utf8')
  const identity = /(<Identity\b[^>]*?\bVersion=")[^"]*(")/
  if (!identity.test(xml)) throw new Error(`No package version found in ${manifest}`)
  writeFileSync(manifest, xml.replace(identity, `$1${config.version}$2`))
}

async function makePackage(arch) {
  execFileSync(process.execPath, [join(root, 'scripts', 'build-core.mjs'), '--platform', 'win32', '--arch', arch], { stdio: 'inherit' })
  // On top of electron-builder.yml.
  const [file] = await build({
    projectDir: root,
    targets: Platform.WINDOWS.createTarget('appx', Arch[arch]),
    publish: 'never',
    config: {
      // The images come from appx/ in this folder.
      directories: { buildResources: 'msix', output },
      win: { icon: 'build/icon.ico' },
      appx: {
        artifactName: `AI-Instances-${config.version}-\${arch}.msix`,
        identityName: config.identityName,
        publisher: config.publisher,
        publisherDisplayName: config.publisherDisplayName,
        displayName: config.displayName,
        applicationId: 'AIInstances',
        backgroundColor: 'transparent',
        languages: ['en-US'],
        minVersion: '10.0.17763.0',
        maxVersionTested: '10.0.26100.0'
      },
      appxManifestCreated: setVersion
    }
  })
  return file
}

function powershell(command) {
  const script = `$ProgressPreference = 'SilentlyContinue'; ${command}`
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { stdio: 'inherit' })
}

/** Unpacks a package and registers the folder, which needs no signature. */
async function installTest(file) {
  const folder = join(output, 'installed')
  const { kit } = await getWindowsKitsBundle({ arch: Arch[process.arch] })
  execFileSync(join(kit, 'makeappx.exe'), ['unpack', '/o', '/p', file, '/d', folder], { stdio: ['ignore', 'ignore', 'inherit'] })
  const manifest = join(folder, 'AppxManifest.xml').replace(/'/g, "''")
  try {
    powershell(`Add-AppxPackage -Register '${manifest}' -ErrorAction Stop`)
  } catch {
    fail('The test copy could not be installed. Is Developer Mode on (Settings > System > For developers)?')
  }
  console.log(`msix: installed "${config.displayName}"; it is in the Start menu`)
  console.log(`msix: remove it with: Get-AppxPackage ${config.identityName} | Remove-AppxPackage`)
}

// The copy of an earlier test runs from this folder.
if (test) powershell(`Get-AppxPackage ${config.identityName} | Remove-AppxPackage -ErrorAction Stop`)
rmSync(output, { recursive: true, force: true })
// This computer's own goes last: core-bin/ keeps the last one, and npm run dev uses it.
config.archs.sort((a, b) => Number(a === process.arch) - Number(b === process.arch))
const files = []
for (const arch of config.archs) files.push(await makePackage(arch))
for (const file of files) console.log(`msix: made ${file} (version ${config.version})`)
if (test) await installTest(files[0])
