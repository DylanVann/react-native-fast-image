#!/usr/bin/env python3
"""FastImage Vega regression suite using public VDA and Appium interfaces."""

import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPOSITORY_ROOT = ROOT.parent
PACKAGE_ID = "com.example.fastimage.vega"
COMPONENT_ID = "com.example.fastimage.vega.main"
IMAGE_SERVER_READY_URL = "http://127.0.0.1:8090/logo.png"
IMAGE_SERVER_SCRIPT = (
    REPOSITORY_ROOT / "ReactNativeFastImageExampleServer" / "server.ts"
)
CASE_NAMES = (
    "load-events",
    "invalid-source",
    "empty-source",
    "preload-mixed",
    "cache-clear",
    "cache-only",
    "source-change",
    "stale-request",
    "downsample-layout",
    "style-props",
    "source-options",
)
VISIBLE_IMAGE_IDS = (
    "fast-image-primary",
    "fast-image-cache-only",
    "fast-image-tint",
    "fast-image-blur",
)

parser = argparse.ArgumentParser()
parser.add_argument("--vega", default=os.environ.get("VEGA") or shutil.which("vega"))
parser.add_argument("--serial", default=os.environ.get("VDA_SERIAL"))
parser.add_argument(
    "--appium-url",
    default=os.environ.get("APPIUM_URL", "http://127.0.0.1:4723"),
)
parser.add_argument(
    "--output",
    type=Path,
    default=ROOT / "artifacts" / "appium-regression",
)
parser.add_argument(
    "--target",
    choices=("armv7", "aarch64", "x86_64"),
    default=os.environ.get("VEGA_TEST_TARGET", "aarch64"),
)
parser.add_argument(
    "--golden",
    type=Path,
)
parser.add_argument("--update-golden", action="store_true")
parser.add_argument("--skip-golden", action="store_true")
parser.add_argument("--runs", type=int, default=2)
parser.add_argument("--suite-timeout", type=int, default=150)
args = parser.parse_args()

if args.golden is None:
    args.golden = ROOT / "screenshots" / f"fastimage-vega-{args.target}.png"
if not args.vega:
    raise RuntimeError("vega CLI was not found")
if args.runs < 1:
    raise RuntimeError("--runs must be at least 1")
if args.skip_golden and args.update_golden:
    raise RuntimeError("--skip-golden and --update-golden cannot be combined")

args.output.mkdir(parents=True, exist_ok=True)
log_path = args.output / "run.log"
log_path.write_text("")


def log(message):
    print(message, flush=True)
    with log_path.open("a") as stream:
        stream.write(message + "\n")


def run(command, timeout=120, check=True):
    log("$ " + " ".join(str(part) for part in command))
    result = subprocess.run(
        command,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=timeout,
    )
    log(result.stdout.rstrip())
    if check and result.returncode:
        raise RuntimeError(f"command failed ({result.returncode}): {command}")
    return result


def http_ready(url, timeout=10):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if response.status == 200:
                    return True
        except Exception:
            time.sleep(0.25)
    return False


def vda(serial, *command, timeout=120, check=True):
    return run(
        [args.vega, "exec", "vda", "-s", serial, *command],
        timeout=timeout,
        check=check,
    )


def wait_for_installed_package(serial, timeout=240):
    deadline = time.time() + timeout
    while time.time() < deadline:
        state = vda(serial, "get-state", timeout=15, check=False)
        packages = vda(
            serial,
            "shell",
            "vpm",
            "list",
            "packages",
            timeout=30,
            check=False,
        )
        if (
            state.returncode == 0
            and state.stdout.strip() == "device"
            and packages.returncode == 0
            and PACKAGE_ID in packages.stdout
        ):
            return
        time.sleep(5)
    raise RuntimeError(
        f"{PACKAGE_ID} did not become ready on {serial} within {timeout} seconds"
    )


def vega_process_environment():
    environment = os.environ.copy()
    result = subprocess.run(
        [args.vega, "exec", "env"],
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=30,
    )
    if result.returncode:
        raise RuntimeError("could not read the Vega SDK command environment")
    for line in result.stdout.splitlines():
        key, separator, value = line.partition("=")
        if separator and key == "PATH":
            environment["PATH"] = value
            break
    if not shutil.which("vda", path=environment.get("PATH")):
        raise RuntimeError("the Vega SDK environment does not expose the vda command")
    log("Using the Vega SDK command environment for Appium")
    return environment


class Appium:
    def __init__(self, url):
        self.url = url.rstrip("/")
        self.session_id = None

    def request(self, method, path, payload=None, timeout=60):
        data = None if payload is None else json.dumps(payload).encode()
        request = urllib.request.Request(
            self.url + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = response.read().decode()
        except urllib.error.HTTPError as error:
            body = error.read().decode(errors="replace")
            raise RuntimeError(f"Appium request failed: {body}") from error
        result = json.loads(body) if body else {}
        value = result.get("value")
        if isinstance(value, dict) and value.get("error"):
            raise RuntimeError(value.get("message", value["error"]))
        return result

    def wait_ready(self, timeout=60):
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                self.request("GET", "/status", timeout=5)
                return
            except Exception:
                time.sleep(1)
        raise RuntimeError("Appium did not become ready")

    def create(self, serial):
        response = self.request(
            "POST",
            "/session",
            {
                "capabilities": {
                    "alwaysMatch": {
                        "platformName": "Kepler",
                        "appium:automationName": "automation-toolkit/JSON-RPC",
                        "appium:newCommandTimeout": 300,
                        "appium:appURL": COMPONENT_ID,
                        "kepler:device": f"vda://{serial}",
                    },
                    "firstMatch": [{}],
                }
            },
            timeout=120,
        )
        self.session_id = response.get("sessionId")
        if not self.session_id and isinstance(response.get("value"), dict):
            self.session_id = response["value"].get("sessionId")
        if not self.session_id:
            raise RuntimeError("Appium did not return a session id")

    def value(self, method, suffix, payload=None, timeout=60):
        result = self.request(
            method,
            f"/session/{self.session_id}{suffix}",
            payload,
            timeout,
        )
        return result.get("value")

    def source(self):
        return self.value("GET", "/source", timeout=30)

    def screenshot(self):
        return self.value("GET", "/screenshot", timeout=45)

    def close(self):
        if self.session_id:
            try:
                self.request("DELETE", f"/session/{self.session_id}", timeout=30)
            finally:
                self.session_id = None


def decode_screenshot(encoded):
    if encoded.startswith("data:"):
        encoded = encoded.split(",", 1)[1]
    screenshot = base64.b64decode(encoded)
    if not screenshot.startswith(b"\x89PNG\r\n\x1a\n"):
        raise RuntimeError("Appium screenshot is not a PNG")
    return screenshot


def save_evidence(appium, run_name, capture_screenshot, source=None):
    source = source if source is not None else appium.source() or ""
    source_path = args.output / f"session-{run_name}.xml"
    source_path.write_text(source)
    if not capture_screenshot:
        return source, None
    screenshot_path = args.output / f"session-{run_name}.png"
    screenshot_path.write_bytes(decode_screenshot(appium.screenshot()))
    return source, screenshot_path


def wait_for_suite(appium, timeout):
    deadline = time.time() + timeout
    source = ""
    while time.time() < deadline:
        source = appium.source() or ""
        if "Suite: FAIL" in source:
            raise RuntimeError("the application reported a failed regression case")
        if (
            'test_id="fast-image-regression-screen"' in source
            and "Suite: PASS" in source
            and all(f"{name}: PASS" in source for name in CASE_NAMES)
        ):
            return source
        time.sleep(2)
    pending = [name for name in CASE_NAMES if f"{name}: PASS" not in source]
    raise RuntimeError(f"regression suite timed out; incomplete cases: {pending}")


def validate_visible_layout(source):
    document = ET.fromstring(source)
    app = next(
        (element for element in document.findall("app") if element.get("appName") == PACKAGE_ID),
        None,
    )
    if app is None:
        raise RuntimeError("FastImage application is missing from Appium page source")
    window = app.find("window")
    if window is None:
        raise RuntimeError("FastImage application window is missing")
    window_width = int(window.get("width", "0"))
    window_height = int(window.get("height", "0"))
    elements = {
        element.get("test_id"): element
        for element in app.iter()
        if element.get("test_id")
    }
    missing = [test_id for test_id in VISIBLE_IMAGE_IDS if test_id not in elements]
    if missing:
        raise RuntimeError(f"visible image elements are missing: {missing}")
    for test_id in VISIBLE_IMAGE_IDS:
        element = elements[test_id]
        x = int(element.get("x", "-1"))
        y = int(element.get("y", "-1"))
        width = int(element.get("width", "0"))
        height = int(element.get("height", "0"))
        if (
            x < 0
            or y < 0
            or width <= 0
            or height <= 0
            or x + width > window_width
            or y + height > window_height
        ):
            raise RuntimeError(
                f"{test_id} is outside the visible window: "
                f"x={x}, y={y}, width={width}, height={height}"
            )


def compare_golden(actual):
    if args.update_golden:
        args.golden.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(actual, args.golden)
        log(f"UPDATED: {args.golden}")
    if not args.golden.exists():
        raise RuntimeError(
            f"golden screenshot is missing: {args.golden}; "
            "run again with --update-golden"
        )
    diff = args.output / "fastimage-vega.diff.png"
    result = run(
        [
            shutil.which("node") or "node",
            str(ROOT / "scripts" / "compare-screenshot.mjs"),
            str(args.golden),
            str(actual),
            str(diff),
        ],
        timeout=60,
        check=False,
    )
    if result.returncode:
        raise RuntimeError("golden screenshot comparison failed")
    diff.unlink(missing_ok=True)


appium = Appium(args.appium_url)
appium_process = None
appium_log = None
image_server_process = None
image_server_log = None
serial = None

try:
    devices = run([args.vega, "exec", "vda", "devices"]).stdout
    connected = re.findall(r"^(emulator-\d+)\s+device$", devices, re.MULTILINE)
    if args.serial:
        if args.serial not in connected:
            raise RuntimeError(f"requested device is not connected: {args.serial}")
        serial = args.serial
    elif len(connected) == 1:
        serial = connected[0]
    else:
        raise RuntimeError(f"expected one connected VVD, found {connected}")

    packages = sorted(
        ROOT.glob(f"build/**/*_{args.target}.vpkg"),
        key=lambda path: path.stat().st_mtime,
    )
    if not packages:
        raise RuntimeError(
            f"{args.target} VPKG was not found; "
            f"run npm run build:package:{args.target} from "
            "ReactNativeFastImageVegaExample"
        )
    vpkg = packages[-1]

    if not http_ready(IMAGE_SERVER_READY_URL, timeout=1):
        bun = shutil.which("bun")
        if not bun:
            raise RuntimeError("bun is required to start the example image server")
        image_server_log = (args.output / "image-server.log").open("w")
        image_server_process = subprocess.Popen(
            [bun, str(IMAGE_SERVER_SCRIPT)],
            cwd=REPOSITORY_ROOT,
            stdout=image_server_log,
            stderr=subprocess.STDOUT,
            text=True,
        )
        if not http_ready(IMAGE_SERVER_READY_URL):
            raise RuntimeError("the example image server did not become ready")

    remote_vpkg = f"/tmp/{vpkg.name}"
    vda(serial, "push", str(vpkg), remote_vpkg, timeout=240)
    vda(serial, "shell", "vpm", "install", remote_vpkg, "--force", timeout=240)
    wait_for_installed_package(serial)

    try:
        appium.wait_ready(timeout=3)
    except Exception:
        executable = shutil.which("appium")
        if not executable:
            raise RuntimeError("appium is not installed")
        port_match = re.fullmatch(
            r"https?://(?:127\.0\.0\.1|localhost):(\d+)",
            args.appium_url,
        )
        if not port_match:
            raise RuntimeError("automatic Appium startup requires a localhost URL")
        appium_log = (args.output / "appium.log").open("w")
        appium_process = subprocess.Popen(
            [executable, "--port", port_match.group(1)],
            env=vega_process_environment(),
            stdout=appium_log,
            stderr=subprocess.STDOUT,
            text=True,
        )
        appium.wait_ready()

    vda(serial, "shell", "touch", "/tmp/automation-toolkit.enable")

    for run_number in range(1, args.runs + 1):
        appium.create(serial)
        try:
            source = wait_for_suite(appium, args.suite_timeout)
            validate_visible_layout(source)
            _, screenshot_path = save_evidence(
                appium,
                run_number,
                capture_screenshot=not args.skip_golden,
                source=source,
            )
            if run_number == 1 and screenshot_path:
                compare_golden(screenshot_path)
            elif run_number == 1:
                log("SKIP: Appium screenshot and golden comparison")
            log(f"PASS: Appium session {run_number}/{args.runs}")
        except Exception:
            try:
                save_evidence(appium, "failure", capture_screenshot=False)
            except Exception as error:
                log(f"evidence collection warning: {error}")
            raise
        finally:
            appium.close()

    device_log = vda(
        serial,
        "shell",
        "loggingctl",
        "log",
        "--vpkg",
        PACKAGE_ID,
        timeout=60,
    ).stdout
    (args.output / "device.log").write_text(device_log)
    if re.search(
        r"JS Fatal Error|Invariant Violation|SIGSEGV|core dumped",
        device_log,
    ):
        raise RuntimeError("device log contains a fatal application error")

    log("PASS: FastImage Vega Appium regression suite")
finally:
    if appium.session_id:
        try:
            save_evidence(appium, "failure", capture_screenshot=False)
        except Exception as error:
            log(f"evidence collection warning: {error}")
    appium.close()
    if serial:
        try:
            device_log = vda(
                serial,
                "shell",
                "loggingctl",
                "log",
                "--vpkg",
                PACKAGE_ID,
                timeout=60,
            ).stdout
            (args.output / "device.log").write_text(device_log)
        except Exception as error:
            log(f"log collection warning: {error}")
        try:
            vda(serial, "shell", "rm", "-f", "/tmp/automation-toolkit.enable")
        except Exception as error:
            log(f"cleanup warning: {error}")
    if appium_process:
        appium_process.terminate()
        try:
            appium_process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            appium_process.kill()
    if appium_log:
        appium_log.close()
    if image_server_process:
        image_server_process.terminate()
        try:
            image_server_process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            image_server_process.kill()
    if image_server_log:
        image_server_log.close()
