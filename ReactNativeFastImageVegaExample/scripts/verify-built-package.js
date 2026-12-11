'use strict'

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const projectRoot = path.resolve(__dirname, '..')
const target = process.argv[2] || 'x86_64'
const fastImageRoot = path.dirname(
    require.resolve('react-native-fast-image/package.json'),
)
const { libraryName } = require(
    path.join(fastImageRoot, 'scripts', 'vega-config.js'),
)
const packages = []

function findPackages(directory) {
    if (!fs.existsSync(directory)) return
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const entryPath = path.join(directory, entry.name)
        if (entry.isDirectory()) findPackages(entryPath)
        else if (entry.isFile() && entry.name.endsWith('.vpkg'))
            packages.push(entryPath)
    }
}

findPackages(path.join(projectRoot, 'build'))
const packagePath = packages
    .filter((candidate) => path.basename(candidate).includes(target))
    .sort(
        (left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs,
    )[0]

if (!packagePath) {
    throw new Error(`No built ${target} Vega package was found.`)
}

const listing = spawnSync('tar', ['-tf', packagePath], { encoding: 'utf8' })
if (listing.status !== 0) {
    process.stderr.write(listing.stderr || '')
    throw new Error(`Could not inspect Vega package: ${packagePath}`)
}

const requiredEntries = [
    'bundle/index.bundle',
    `lib/${target}/${libraryName}`,
    'manifest.toml',
]
for (const entry of requiredEntries) {
    if (!listing.stdout.split(/\r?\n/).includes(entry)) {
        throw new Error(
            `Built Vega package is missing ${entry}: ${packagePath}`,
        )
    }
}

console.log(`[fast-image-vega-example] Verified built package ${packagePath}.`)
