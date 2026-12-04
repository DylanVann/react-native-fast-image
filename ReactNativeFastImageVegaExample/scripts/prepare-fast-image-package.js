'use strict'

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const exampleRoot = path.resolve(__dirname, '..')
const packageRoot = path.resolve(exampleRoot, '..')
const packageJsonPath = path.join(exampleRoot, 'package.json')
const packageJsonBackup = path.join(
    exampleRoot,
    '.package-json.before-local-install',
)
const installedPackageRoot = path.join(
    exampleRoot,
    'node_modules',
    'react-native-fast-image',
)
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const npmCache =
    process.env.FASTIMAGE_NPM_CACHE ||
    path.join(os.tmpdir(), 'react-native-fast-image-npm-cache')
const { componentName, libraryName, projectMetadata } = require(
    path.join(packageRoot, 'scripts', 'vega-config.js'),
)

function run(args) {
    const result = spawnSync(npm, args, {
        cwd: exampleRoot,
        env: { ...process.env, npm_config_cache: npmCache },
        stdio: 'inherit',
        shell: process.platform === 'win32',
    })
    if (result.error) {
        throw result.error
    }
    if (result.status !== 0) {
        throw new Error(`npm ${args.join(' ')} failed`)
    }
}

if (fs.existsSync(packageJsonBackup)) {
    fs.copyFileSync(packageJsonBackup, packageJsonPath)
    fs.rmSync(packageJsonBackup)
}
fs.rmSync(path.join(exampleRoot, 'node_modules'), {
    force: true,
    recursive: true,
})

run(['ci'])

const originalPackageJson = fs.readFileSync(packageJsonPath, 'utf8')
fs.writeFileSync(packageJsonBackup, originalPackageJson)
try {
    const sourcePackageJson = JSON.parse(
        fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'),
    )
    const packageJson = JSON.parse(originalPackageJson)
    packageJson.dependencies['react-native-fast-image'] =
        sourcePackageJson.version
    fs.writeFileSync(
        packageJsonPath,
        `${JSON.stringify(packageJson, null, 4)}\n`,
    )

    fs.rmSync(installedPackageRoot, { force: true, recursive: true })
    fs.mkdirSync(installedPackageRoot, { recursive: true })

    for (const entry of ['CMakeLists.txt', 'kepler', 'src']) {
        fs.cpSync(
            path.join(packageRoot, entry),
            path.join(installedPackageRoot, entry),
            { recursive: true },
        )
    }

    fs.mkdirSync(path.join(installedPackageRoot, 'scripts'), {
        recursive: true,
    })
    fs.copyFileSync(
        path.join(packageRoot, 'scripts', 'vega-config.js'),
        path.join(installedPackageRoot, 'scripts', 'vega-config.js'),
    )
    fs.cpSync(
        path.join(packageRoot, 'dist', 'kepler'),
        path.join(installedPackageRoot, 'dist', 'kepler'),
        { recursive: true },
    )

    const reactNativeConfig = require(
        path.join(packageRoot, 'react-native.config.js'),
    )
    reactNativeConfig.dependency.platforms.kepler = {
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
    }
    fs.writeFileSync(
        path.join(installedPackageRoot, 'react-native.config.js'),
        `'use strict'\n\nmodule.exports = ${JSON.stringify(
            reactNativeConfig,
            null,
            4,
        )}\n`,
    )

    sourcePackageJson.peerDependencies = {
        ...sourcePackageJson.peerDependencies,
        '@amazon-devices/react-native-kepler': '^4.0.0',
    }
    sourcePackageJson.peerDependenciesMeta = {
        ...sourcePackageJson.peerDependenciesMeta,
        '@amazon-devices/react-native-kepler': {
            optional: true,
        },
    }
    sourcePackageJson.kepler = projectMetadata
    fs.writeFileSync(
        path.join(installedPackageRoot, 'package.json'),
        `${JSON.stringify(sourcePackageJson, null, 4)}\n`,
    )

    console.log(
        `[fast-image-vega-example] Staged source validation package at ${installedPackageRoot}.`,
    )
} catch (error) {
    fs.writeFileSync(packageJsonPath, originalPackageJson)
    fs.rmSync(packageJsonBackup, { force: true })
    fs.rmSync(installedPackageRoot, { force: true, recursive: true })
    throw error
}
