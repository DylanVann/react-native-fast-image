'use strict'

const fs = require('fs')
const path = require('path')

const packageRoot = path.dirname(
    require.resolve('react-native-fast-image/package.json'),
)
const expectedPackageRoot = path.resolve(
    __dirname,
    '..',
    'node_modules',
    'react-native-fast-image',
)
if (fs.realpathSync(packageRoot) !== fs.realpathSync(expectedPackageRoot)) {
    throw new Error(
        `FastImage must resolve to the staged source package: ${packageRoot}`,
    )
}
const target = process.env.FASTIMAGE_VEGA_TARGET || 'x86_64-release'
if (!/^(armv7|aarch64|x86_64)-release$/.test(target)) {
    throw new Error(`Unsupported FASTIMAGE_VEGA_TARGET: ${target}`)
}

const releaseDirectory = path.join(packageRoot, 'dist', 'kepler', target, 'lib')
const { libraryName } = require(
    path.join(packageRoot, 'scripts', 'vega-config.js'),
)
const packageJson = require(path.join(packageRoot, 'package.json'))
const reactNativeConfig = require(
    path.join(packageRoot, 'react-native.config.js'),
)
if (packageJson.kepler?.projectType !== 'turbomodule') {
    throw new Error('Staged FastImage package is missing Vega metadata.')
}
if (
    packageJson.peerDependencies?.['@amazon-devices/react-native-kepler'] !==
    '^4.0.0'
) {
    throw new Error('Staged FastImage package is missing its Vega peer.')
}
if (
    reactNativeConfig.dependency?.platforms?.kepler?.autolink?.FastImageView
        ?.uiComponentName !== `/${libraryName.replace(/\.so$/, '')}`
) {
    throw new Error('Staged FastImage package is missing Vega autolinking.')
}
if (
    !reactNativeConfig.dependency?.platforms?.android?.componentDescriptors?.includes(
        'FastImageViewComponentDescriptor',
    )
) {
    throw new Error('Staged FastImage package lost Android autolinking.')
}
const requiredFiles = [
    path.join(packageRoot, 'CMakeLists.txt'),
    path.join(packageRoot, 'react-native.config.js'),
    path.join(
        packageRoot,
        'src',
        'specs',
        'FastImageViewNativeComponent.kepler.ts',
    ),
    path.join(packageRoot, 'src', 'specs', 'NativeFastImageModule.kepler.ts'),
    path.join(releaseDirectory, libraryName),
]

for (const filePath of requiredFiles) {
    if (!fs.existsSync(filePath)) {
        throw new Error(
            `Required FastImage source-validation file is missing: ${filePath}`,
        )
    }
}

console.log(
    `[fast-image-vega-example] Verified staged source package for ${target}.`,
)
