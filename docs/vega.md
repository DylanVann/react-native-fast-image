# Vega source validation

This repository contains an experimental native implementation of FastImage
for React Native applications on Vega. The implementation and its validation
infrastructure are kept in the source repository while the Vega native
application-build integration is developed.

Vega source, package metadata, generated declarations, native libraries, and
debug symbols are intentionally excluded from the npm package. Installing the
published `react-native-fast-image` package therefore does not enable Vega
support at this stage.

## Requirements

- React Native 0.83
- `@amazon-devices/react-native-kepler` 4.x
- Vega SDK 0.24.12112 or later

The current SDK supplies a Vega implementation of React Native's
`registerGeneratedViewConfig` compatibility adapter and is tested with React
Native 0.83. It can be replaced by generated component registration when Vega
package Codegen exposes that path.

## Source build

Install the JavaScript dependencies and build the shared JavaScript output:

```bash
bun install --frozen-lockfile
bun run build:package
node scripts/verify-vega-javascript.js
```

With the Vega SDK installed, build and verify the Release native libraries for
`armv7`, `aarch64`, and `x86_64`:

```bash
node scripts/build-vega-matrix.js
```

The matrix check verifies the target libraries, debug-symbol files,
TurboModule manifest, and the exact exported native symbol surface. These
outputs remain local build products and are not prepared for npm publication.
The build script supplies the Vega project metadata only while the SDK command
is running and restores `package.json` and `react-native.config.js` before it
exits.

The npm boundary can be checked independently:

```bash
node scripts/verify-npm-package.js
```

That check creates a temporary npm tarball and fails if it contains Vega
source, metadata, generated declarations, native libraries, or release hooks.
It also confirms that the normal Android, iOS, and JavaScript package files
remain present.

## End-to-end validation

`ReactNativeFastImageVegaExample` stages a temporary validation package from
the repository checkout inside its own `node_modules`. This preserves the
SDK's normal dependency resolution and system module vending path. Vega
metadata and native outputs are added only to that temporary package; it is
never packed or published.

With one VVD running and Appium installed with the Vega driver, run:

```bash
bun run build:package
node scripts/verify-vega-javascript.js
node scripts/build-vega-matrix.js
npm --prefix ReactNativeFastImageVegaExample run verify:e2e:aarch64
```

For an x86_64 VVD, including the GitHub-hosted Linux workflow, replace the last
command with:

```bash
npm --prefix ReactNativeFastImageVegaExample run verify:e2e:x86_64
```

The suite builds and installs the example, starts the repository's
deterministic image server, and opens two Appium sessions. It covers successful
and failed requests, empty-source safety, load events, preload result ordering,
five cache-clear cycles, cache-only loading, source replacement, stale-request
cancellation, recycling, request headers, priority and cache options,
layout-aware downsampling, `scale-down`, tint, and blur. It also scans
application logs for fatal errors.

Visual comparison is available separately for driver/runtime combinations that
support Appium's W3C screenshot endpoint:

```bash
npm --prefix ReactNativeFastImageVegaExample run verify:visual
```

Once a reference screenshot is reviewed, later runs compare against it with
`odiff`.

## Continuous integration boundary

The standard CI and release workflow builds the normal JavaScript package and
verifies that npm contains no Vega material. It does not install the Vega SDK,
build Vega native code, transfer Vega artifacts, or change the upstream release
job.

The separate Vega pull-request workflow uses the public SDK installer, builds
the source matrix, verifies the npm exclusion boundary, launches a VVD, and
runs the Appium regression suite. Its native libraries, debug symbols,
application package, screenshots, and logs are ephemeral runner outputs; the
workflow does not upload or publish them.

## API support

The first contribution carries the FastImage 8.6.3 feature surface into the
v10 codebase. It covers image sources, request headers, priorities and cache
policies, object-fit modes, tint and blur, load events, preload with image
dimensions, memory/disk cache clearing, recycling, stale-request cancellation,
and layout-aware downsampling.

APIs introduced or expanded after 8.6.3 remain platform-parity follow-up work.
Cache-path access and writing files into the cache return an unsupported
result, and runtime cache configuration is currently a no-op. Responsive
source arrays, `cacheKey`, memory/disk-cache controls, placeholders, ThumbHash,
blur data URIs, automatic image sizing, reload, dynamic range, object
positioning, transitions, and animated-image controls are not yet implemented.
