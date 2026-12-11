'use strict'

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const packageRoot = path.resolve(__dirname, '..')
const packageJsonPath = path.join(packageRoot, 'package.json')
const reactNativeConfigPath = path.join(packageRoot, 'react-native.config.js')
const vegaDist = path.join(packageRoot, 'dist', 'kepler')
const vegaCommand = process.platform === 'win32' ? 'vega.cmd' : 'vega'
const {
    architectures,
    componentName,
    libraryName,
    projectMetadata,
} = require('./vega-config')
const originalPackageJson = fs.readFileSync(packageJsonPath, 'utf8')
const originalReactNativeConfig = fs.readFileSync(reactNativeConfigPath, 'utf8')
const packageJson = JSON.parse(originalPackageJson)

packageJson.kepler = projectMetadata
fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 4)}\n`)
fs.writeFileSync(
    reactNativeConfigPath,
    `${originalReactNativeConfig.trimEnd()}

module.exports.dependency.platforms.kepler = ${JSON.stringify(
        {
            autolink: {
                FastImageView: {
                    uiComponentName: componentName,
                    components: ['FastImageView'],
                    provider: 'application',
                },
                FastImageModule: {
                    libraryName,
                    turbomodules: ['FastImageModule'],
                    provider: 'application',
                },
            },
        },
        null,
        4,
    )}
`,
)

try {
    fs.rmSync(vegaDist, { recursive: true, force: true })
    fs.rmSync(path.join(packageRoot, 'build', 'debug'), {
        recursive: true,
        force: true,
    })

    for (const target of architectures) {
        fs.rmSync(path.join(packageRoot, 'build', `${target}-release`), {
            recursive: true,
            force: true,
        })
        fs.rmSync(
            path.join(
                packageRoot,
                'build',
                'private',
                'vodka',
                `${target}-release`,
            ),
            {
                recursive: true,
                force: true,
            },
        )
        console.log(
            `[react-native-fast-image] Building Vega ${target}-release.`,
        )

        const result = spawnSync(
            vegaCommand,
            ['build', '-t', target, '-b', 'Release'],
            {
                cwd: packageRoot,
                env: process.env,
                stdio: 'inherit',
                shell: process.platform === 'win32',
            },
        )

        if (result.error) {
            throw result.error
        }
        if (result.status !== 0) {
            throw new Error(
                `Vega ${target}-release build failed with exit code ${
                    result.status || 1
                }`,
            )
        }
    }

    const verification = spawnSync(
        process.execPath,
        [
            path.join(__dirname, 'verify-vega-artifacts.js'),
            '--matrix',
            '--require-debug-symbols',
        ],
        {
            cwd: packageRoot,
            env: process.env,
            stdio: 'inherit',
        },
    )

    if (verification.error) {
        throw verification.error
    }
    if (verification.status !== 0) {
        throw new Error(
            `Vega artifact verification failed with exit code ${
                verification.status || 1
            }`,
        )
    }
} finally {
    fs.writeFileSync(packageJsonPath, originalPackageJson)
    fs.writeFileSync(reactNativeConfigPath, originalReactNativeConfig)
}
