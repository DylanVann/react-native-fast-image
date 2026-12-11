'use strict'

const fs = require('fs')
const path = require('path')

const packageRoot = path.resolve(__dirname, '..')
const checks = [
    {
        file: 'src/specs/FastImageViewNativeComponent.kepler.ts',
        symbols: [
            "const componentName = 'FastImageView'",
            'registerGeneratedViewConfig',
            'react-native/Libraries/Utilities/registerGeneratedViewConfig',
            'export const Commands',
        ],
    },
    {
        file: 'src/specs/react-native-kepler.kepler.d.ts',
        symbols: ['registerGeneratedViewConfig'],
    },
    {
        file: 'src/specs/NativeFastImageModule.kepler.ts',
        symbols: [
            "'FastImageModule'",
            'TurboModuleRegistry.get',
            'CacheState is currently empty',
        ],
    },
    {
        file: 'dist/specs/FastImageViewNativeComponent.kepler.d.ts',
        symbols: ['NativeProps'],
    },
    {
        file: 'dist/specs/NativeFastImageModule.kepler.d.ts',
        symbols: ['clearMemoryCache', 'clearDiskCache'],
    },
]

for (const check of checks) {
    const filePath = path.join(packageRoot, check.file)
    if (!fs.existsSync(filePath)) {
        throw new Error(`Missing Vega JavaScript artifact: ${check.file}`)
    }

    const contents = fs.readFileSync(filePath, 'utf8')
    for (const symbol of check.symbols) {
        if (!contents.includes(symbol)) {
            throw new Error(`${check.file} does not reference ${symbol}`)
        }
    }
}

const packageJson = require('../package.json')
if (packageJson.scripts?.postinstall) {
    throw new Error('Vega packaging must not require a postinstall hook')
}
if (
    packageJson.dependencies?.['@amazon-devices/keplerscript-turbomodule-api']
) {
    throw new Error(
        'Vega must use the standard React Native TurboModule interface',
    )
}

console.log(
    '[react-native-fast-image] Verified Vega JavaScript adapters and declarations.',
)
