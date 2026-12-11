# React Native FastImage Vega Example

This application validates the Vega implementation directly from the
repository checkout. It installs FastImage as a local directory dependency, so
the transient native build products are available to Vega autolinking without
placing them in the npm package.

From the repository root, build the JavaScript output and all three Vega
Release targets:

```bash
bun run build:package
node scripts/verify-vega-javascript.js
node scripts/build-vega-matrix.js
node scripts/verify-npm-package.js
```

Then run the Appium regression suite against a running AArch64 VVD:

```bash
npm --prefix ReactNativeFastImageVegaExample run verify:e2e:aarch64
```

For an x86_64 VVD, including the GitHub-hosted Linux workflow, run:

```bash
npm --prefix ReactNativeFastImageVegaExample run verify:e2e:x86_64
```

The suite starts the same deterministic local image server used by the Android
and iOS regression tests, opens two Appium sessions, lets the Vega Appium
driver activate the installed application, checks every reported case, and
scans the application log for fatal errors.

Visual regression is kept as a separate command because it requires a Vega
runtime and Appium driver combination that supports the W3C screenshot
endpoint:

```bash
npm --prefix ReactNativeFastImageVegaExample run verify:visual
```

No Vega reference is checked in yet. Once the runtime supports the Appium
screenshot endpoint, create and review
`screenshots/fastimage-vega-aarch64.png`; later runs compare against it using
the same `odiff` tolerance as the Android and iOS regression runner.

After intentionally changing the rendered output, inspect the new screenshot
and replace the reference with:

```bash
npm --prefix ReactNativeFastImageVegaExample run update:golden
```
