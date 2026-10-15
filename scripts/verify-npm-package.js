'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const packageRoot = path.resolve(__dirname, '..')
const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'react-native-fast-image-npm-pack-'),
)
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const npmCache = path.join(temporaryDirectory, 'npm-cache')

function run(command, args, options = {}) {
    const result = spawnSync(command, args, {
        cwd: packageRoot,
        env: { ...process.env, npm_config_cache: npmCache },
        encoding: 'utf8',
        shell: process.platform === 'win32',
        ...options,
    })
    if (result.error) {
        throw result.error
    }
    if (result.status !== 0) {
        process.stderr.write(result.stderr || '')
        process.stdout.write(result.stdout || '')
        throw new Error(`${command} ${args.join(' ')} failed`)
    }
    return result.stdout
}

function normalizeTarEntry(entry) {
    return entry.replace(/^package\//, '').replace(/\/$/, '')
}

try {
    const packOutput = run(npm, [
        'pack',
        '--json',
        '--ignore-scripts',
        '--pack-destination',
        temporaryDirectory,
    ])
    const packResult = JSON.parse(packOutput)
    if (!Array.isArray(packResult) || packResult.length !== 1) {
        throw new Error(`Unexpected npm pack result: ${packOutput}`)
    }

    const tarball = path.join(temporaryDirectory, packResult[0].filename)
    const entries = run('tar', ['-tzf', tarball])
        .split(/\r?\n/)
        .filter(Boolean)
        .map(normalizeTarEntry)
    const entrySet = new Set(entries)

    const forbiddenEntries = entries.filter((entry) => {
        const lowerEntry = entry.toLowerCase()
        return (
            lowerEntry.includes('kepler') ||
            lowerEntry.includes('vega') ||
            lowerEntry === 'cmakelists.txt' ||
            /\.so(?:\.|$)/.test(lowerEntry)
        )
    })
    if (forbiddenEntries.length > 0) {
        throw new Error(
            `The npm package contains Vega-only files: ${forbiddenEntries.join(
                ', ',
            )}`,
        )
    }

    const requiredEntries = [
        'package.json',
        'README.md',
        'LICENSE',
        'RNFastImage.podspec',
        'android/build.gradle',
        'android/src/main/AndroidManifest.xml',
        'ios/FastImage/FFFastImageModule.mm',
        'react-native.config.js',
        'src/index.tsx',
        'dist/index.js',
        'dist/index.d.ts',
    ]
    const missingEntries = requiredEntries.filter(
        (entry) => !entrySet.has(entry),
    )
    if (missingEntries.length > 0) {
        throw new Error(
            `The npm package is missing expected platform files: ${missingEntries.join(
                ', ',
            )}`,
        )
    }

    const packedPackageJson = JSON.parse(
        run('tar', ['-xOzf', tarball, 'package/package.json']),
    )
    const serializedPackageJson = JSON.stringify(packedPackageJson)
    if (
        Object.prototype.hasOwnProperty.call(packedPackageJson, 'kepler') ||
        serializedPackageJson.includes('@amazon-devices/react-native-kepler')
    ) {
        throw new Error('The npm package contains Vega package metadata')
    }

    const packedReactNativeConfig = run('tar', [
        '-xOzf',
        tarball,
        'package/react-native.config.js',
    ])
    if (
        /vega|kepler|@amazon-devices|com\.amazon/i.test(packedReactNativeConfig)
    ) {
        throw new Error(
            'The published React Native config contains Vega metadata',
        )
    }

    const vegaScripts = Object.entries(packedPackageJson.scripts || {}).filter(
        ([name, command]) => /vega|kepler/i.test(`${name} ${command}`),
    )
    if (vegaScripts.length > 0) {
        throw new Error(
            `The npm package contains Vega release scripts: ${vegaScripts
                .map(([name]) => name)
                .join(', ')}`,
        )
    }

    console.log(
        `[react-native-fast-image] Verified npm package excludes Vega source, metadata, and native artifacts (${packResult[0].size} bytes).`,
    )
} finally {
    fs.rmSync(temporaryDirectory, { force: true, recursive: true })
}
