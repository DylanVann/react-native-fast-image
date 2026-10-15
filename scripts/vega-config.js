'use strict'

const packageJson = require('../package.json')

const majorVersion = packageJson.version.split('.')[0]
if (!/^\d+$/.test(majorVersion)) {
    throw new Error(`Invalid FastImage package version: ${packageJson.version}`)
}

const componentBaseName = `com.amazon.kepler.uitoolkit.react.fastimage.v${majorVersion}`
const componentName = `/${componentBaseName}`
const libraryName = `${componentBaseName}.so`
const architectures = ['armv7', 'aarch64', 'x86_64']
const releaseTargets = architectures.map((architecture) => {
    return `${architecture}-release`
})
const projectMetadata = {
    api: 0.1,
    projectType: 'turbomodule',
    os: ['vega'],
    targets: ['multimodal', 'tv'],
}

module.exports = {
    architectures,
    componentBaseName,
    componentName,
    libraryName,
    projectMetadata,
    releaseTargets,
}
