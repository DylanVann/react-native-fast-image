'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
const { libraryName, releaseTargets } = require('./vega-config')

const packageRoot = path.resolve(__dirname, '..')
const vegaDist = path.join(packageRoot, 'dist', 'kepler')
const expectedTarget = process.env.FASTIMAGE_VEGA_TARGET
const requireMatrix = process.argv.includes('--matrix')
const requireDebugSymbols = process.argv.includes('--require-debug-symbols')
const requiredExports = new Set([
    'ApmfGetDsoObject2',
    'TheseAreNotTheDroids',
    'autoLinkKeplerTurboModulesV1',
])

function findLibraries(directory) {
    if (!fs.existsSync(directory)) {
        return []
    }
    return fs
        .readdirSync(directory, { withFileTypes: true })
        .flatMap((entry) => {
            const entryPath = path.join(directory, entry.name)
            if (entry.isDirectory()) {
                return findLibraries(entryPath)
            }
            return entry.isFile() && entry.name === libraryName
                ? [entryPath]
                : []
        })
}

function targetForLibrary(library) {
    return path.basename(path.dirname(path.dirname(library)))
}

function commandWorks(command, args) {
    const result = spawnSync(command, args, {
        encoding: 'utf8',
        stdio: 'pipe',
    })
    return result.status === 0
}

function findFile(directory, fileName, depth) {
    if (depth < 0 || !fs.existsSync(directory)) {
        return null
    }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const entryPath = path.join(directory, entry.name)
        if (entry.isFile() && entry.name === fileName) {
            return entryPath
        }
        if (entry.isDirectory()) {
            const match = findFile(entryPath, fileName, depth - 1)
            if (match) {
                return match
            }
        }
    }
    return null
}

function resolveNm() {
    const candidates = [
        process.env.LLVM_NM,
        'llvm-nm',
        process.platform === 'linux' ? 'nm' : null,
    ].filter(Boolean)
    for (const candidate of candidates) {
        if (commandWorks(candidate, ['--version'])) {
            return {
                command: candidate,
                args: candidate.endsWith('llvm-nm')
                    ? ['--dynamic', '--defined-only', '--extern-only']
                    : ['-D', '--defined-only'],
            }
        }
    }

    const sdkNm = findFile(
        path.join(os.homedir(), 'vega', 'sdk'),
        'llvm-nm',
        12,
    )
    if (sdkNm) {
        return {
            command: sdkNm,
            args: ['--dynamic', '--defined-only', '--extern-only'],
        }
    }
    throw new Error('llvm-nm or GNU nm is required to verify Vega exports')
}

const nm = resolveNm()

function verifyExports(library) {
    const result = spawnSync(nm.command, [...nm.args, library], {
        encoding: 'utf8',
        stdio: 'pipe',
    })
    if (result.status !== 0) {
        throw new Error(
            `Could not inspect Vega exports for ${library}: ${
                result.stderr || result.stdout
            }`,
        )
    }
    const exports = result.stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => line.trim().split(/\s+/).at(-1))
        .map((symbol) => symbol.split('@')[0])
    const missing = [...requiredExports].filter(
        (symbol) => !exports.includes(symbol),
    )
    const unexpected = exports.filter((symbol) => !requiredExports.has(symbol))
    if (missing.length || unexpected.length) {
        throw new Error(
            `Unexpected Vega export surface for ${library}; missing: ${
                missing.join(', ') || 'none'
            }; unexpected: ${unexpected.join(', ') || 'none'}`,
        )
    }
}

function verifyLibrary(library) {
    const size = fs.statSync(library).size
    if (size === 0) {
        throw new Error(`Vega FastImage library is empty: ${library}`)
    }
    if (requireDebugSymbols) {
        const debugArtifacts = fs
            .readdirSync(path.dirname(library))
            .filter((file) => file.endsWith('.so.debug'))
            .map((file) => path.join(path.dirname(library), file))
        if (
            debugArtifacts.length !== 1 ||
            fs.statSync(debugArtifacts[0]).size === 0
        ) {
            throw new Error(
                `Expected one nonempty Vega debug artifact beside ${library}, found: ${debugArtifacts.join(
                    ', ',
                )}`,
            )
        }
    }
    verifyExports(library)
    console.log(
        `[react-native-fast-image] Verified ${path.relative(
            packageRoot,
            library,
        )} (${size} bytes, ${requiredExports.size} exports).`,
    )
}

function verifyManifest(expectedTargets) {
    const manifestPath = path.join(vegaDist, 'tm-manifest.json')
    if (!fs.existsSync(manifestPath)) {
        throw new Error(`Vega TurboModule manifest is missing: ${manifestPath}`)
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    const manifestTargets = new Set(
        (manifest.fileSets?.native || []).map(
            (fileSet) => `${fileSet.arch}-${fileSet.variant}`,
        ),
    )
    const missing = expectedTargets.filter(
        (target) => !manifestTargets.has(target),
    )
    const unexpected = [...manifestTargets].filter(
        (target) => !expectedTargets.includes(target),
    )
    if (missing.length || unexpected.length) {
        throw new Error(
            `Unexpected Vega manifest targets; missing: ${
                missing.join(', ') || 'none'
            }; unexpected: ${unexpected.join(', ') || 'none'}`,
        )
    }
}

const libraries = findLibraries(vegaDist)
const librariesByTarget = new Map(
    libraries.map((library) => [targetForLibrary(library), library]),
)
const targets = requireMatrix
    ? releaseTargets
    : expectedTarget
      ? [expectedTarget]
      : [...librariesByTarget.keys()]
if (targets.length === 0) {
    throw new Error(`No Vega FastImage libraries were found under ${vegaDist}`)
}
const missingTargets = targets.filter(
    (target) => !librariesByTarget.has(target),
)
if (missingTargets.length) {
    throw new Error(
        `Vega FastImage artifacts are missing target(s): ${missingTargets.join(
            ', ',
        )}`,
    )
}
for (const target of targets) {
    verifyLibrary(librariesByTarget.get(target))
}
if (requireMatrix) {
    verifyManifest(releaseTargets)
}
