'use strict'

const fs = require('fs')
const path = require('path')

const projectRoot = path.resolve(__dirname, '..')
for (const entry of ['build', 'buildinfo.json', 'CMakeUserPresets.json']) {
    fs.rmSync(path.join(projectRoot, entry), { force: true, recursive: true })
}
