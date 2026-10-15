'use strict'

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const projectRoot = path.resolve(__dirname, '..')
const packageJsonPath = path.join(projectRoot, 'package.json')
const packageJsonBackup = path.join(
    projectRoot,
    '.package-json.before-local-install',
)
const buildType = process.argv[2] || 'Release'
const target = process.argv[3] || 'x86_64'
const supportedBuildTypes = new Set(['Release'])
const supportedTargets = new Set(['armv7', 'aarch64', 'x86_64'])

if (!supportedBuildTypes.has(buildType)) {
    throw new Error(
        `Unsupported Vega build type: ${buildType}. ` +
            'The Vega source-validation matrix builds Release libraries only.',
    )
}
if (!supportedTargets.has(target)) {
    throw new Error(`Unsupported Vega target: ${target}`)
}

const executable =
    process.platform === 'win32' ? 'react-native.cmd' : 'react-native'
const reactNative = path.join(projectRoot, 'node_modules', '.bin', executable)
const environment = {
    ...process.env,
    FASTIMAGE_VEGA_TARGET: `${target}-${buildType.toLowerCase()}`,
}

function run(command, args) {
    const result = spawnSync(command, args, {
        cwd: projectRoot,
        env: environment,
        stdio: 'inherit',
        shell: process.platform === 'win32',
    })
    if (result.error) throw result.error
    if (result.status !== 0) {
        throw new Error(
            `Command failed with exit code ${result.status || 1}: ` +
                `${command} ${args.join(' ')}`,
        )
    }
}

try {
    run(process.execPath, [path.join(__dirname, 'clean.js')])
    run(process.execPath, [
        path.join(__dirname, 'verify-fast-image-install.js'),
    ])
    run(reactNative, [
        'build-vega',
        '--build-type',
        buildType,
        '--target',
        target,
    ])
    run(process.execPath, [
        path.join(__dirname, 'verify-built-package.js'),
        target,
    ])
} finally {
    if (fs.existsSync(packageJsonBackup)) {
        fs.copyFileSync(packageJsonBackup, packageJsonPath)
        fs.rmSync(packageJsonBackup)
    }
}
