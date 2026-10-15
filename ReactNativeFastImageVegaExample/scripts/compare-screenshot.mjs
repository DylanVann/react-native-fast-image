import { compare } from 'odiff-bin'

const [reference, actual, diff] = process.argv.slice(2)
if (!reference || !actual || !diff) {
    throw new Error(
        'Usage: node compare-screenshot.mjs <reference> <actual> <diff>',
    )
}

const maximumDifferentPixelsPercent = 0.1
const result = await compare(reference, actual, diff, {
    antialiasing: true,
    failOnLayoutDiff: true,
    noFailOnFsErrors: true,
})

if (result.match) {
    console.log('PASS: golden screenshot matches')
    process.exit(0)
}

if (
    result.reason === 'pixel-diff' &&
    result.diffPercentage <= maximumDifferentPixelsPercent
) {
    console.log(
        `PASS: ${result.diffPercentage.toFixed(3)}% of pixels differ ` +
            `(allowed: ${maximumDifferentPixelsPercent}%)`,
    )
    process.exit(0)
}

console.error(JSON.stringify(result))
process.exit(1)
