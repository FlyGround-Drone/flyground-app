#!/usr/bin/env python3
"""Install the pinned official Emscripten SDK inside the ignored project cache."""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SDK = ROOT / '.cache/emsdk'
COMMIT = '35ff8a6d150541276abbc6bae512ca90bcfbe220'
VERSION = '6.0.12'

def run(args, **kwargs):
    return subprocess.run([str(x) for x in args], check=True, **kwargs)

if not SDK.exists():
    SDK.parent.mkdir(parents=True, exist_ok=True)
    run(['git', 'clone', '--depth', '1', '--branch', VERSION, 'https://github.com/emscripten-core/emsdk.git', SDK])
actual = run(['git', 'rev-parse', 'HEAD'], cwd=SDK, capture_output=True, text=True).stdout.strip()
if actual != COMMIT:
    raise SystemExit(f'Refusing unexpected emsdk checkout: {actual}; expected {COMMIT}')
run([SDK/'emsdk', 'install', VERSION], cwd=SDK)
run([SDK/'emsdk', 'activate', VERSION], cwd=SDK)
run([SDK/'upstream/emscripten/emcc', '--version'])
