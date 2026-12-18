// Draws the icons and tiles inside the Store package, appx/*.png, from
// build/icon.svg. Needs ImageMagick 7 (`magick`) with SVG support, like
// build/make-icons.sh. The art of the Store page is generate-store-art.py's.
//
// Usage: npm run msix:art

import { execFile } from 'node:child_process'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const icon = join(here, '..', 'build', 'icon.svg')
const appx = join(here, 'appx')

const SCALES = [100, 125, 150, 200, 400]
/** Sizes of the taskbar, Start menu, title bar and file lists. */
const TARGET_SIZES = [16, 20, 24, 30, 32, 36, 40, 44, 48, 60, 64, 72, 80, 96, 256]

const magick = promisify(execFile).bind(null, 'magick')
/** One entry per image: the arguments of magick. */
const jobs = []

/** The icon, centered on a transparent image. `fill` is how much of the height it takes. */
function draw(file, width, height, fill) {
  const size = Math.round(height * fill)
  jobs.push([
    '-background',
    'none',
    icon,
    '-resize',
    `${size}x${size}`,
    '-gravity',
    'center',
    '-extent',
    `${width}x${height}`,
    '-depth',
    '8',
    '-strip',
    `PNG32:${file}`
  ])
}

mkdirSync(appx, { recursive: true })
for (const old of readdirSync(appx)) if (old.endsWith('.png')) rmSync(join(appx, old))

// Names are fixed: electron-builder and Windows look for these.
const IMAGES = [
  ['StoreLogo', 50, 50, 1],
  ['Square44x44Logo', 44, 44, 1],
  ['SmallTile', 71, 71, 0.66],
  ['Square150x150Logo', 150, 150, 0.5],
  ['Wide310x150Logo', 310, 150, 0.5],
  ['LargeTile', 310, 310, 0.5]
]
for (const [name, width, height, fill] of IMAGES) {
  for (const scale of SCALES) {
    const px = (n) => Math.round((n * scale) / 100)
    draw(join(appx, `${name}.scale-${scale}.png`), px(width), px(height), fill)
  }
}
for (const size of TARGET_SIZES) {
  // Without the "unplated" ones, Windows puts the icon on a colored square.
  for (const form of ['', '_altform-unplated', '_altform-lightunplated']) {
    draw(join(appx, `Square44x44Logo.targetsize-${size}${form}.png`), size, size, 1)
  }
}

// A few at a time: each one is a process of its own.
const queue = jobs.values()
const worker = async () => {
  for (const args of queue) await magick(args)
}
await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, worker))
console.log('msix: drew the images in msix/appx')
