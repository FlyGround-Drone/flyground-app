#!/usr/bin/env bash
set -euo pipefail

# Use the same interpreter in the SDK launchers and the project scripts.
export EMSDK_PYTHON="$(command -v "${EMSDK_PYTHON:-python3}")"
"$EMSDK_PYTHON" "$(dirname "$0")"/setup-toolchain.py
"$EMSDK_PYTHON" "$(dirname "$0")"/build-firmware.py --target wasm
