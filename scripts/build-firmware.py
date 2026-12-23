#!/usr/bin/env python3
"""Build the same pinned PX4 control libraries natively and as bounded WebAssembly."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

ROOT = Path.cwd()
SOURCE = Path(__file__).resolve().parents[1]
UPSTREAM = SOURCE / 'vendor/px4'
PORT = SOURCE / 'firmware'
SDK = ROOT / '.cache/emsdk/upstream'
SDK_COMMIT = '35ff8a6d150541276abbc6bae512ca90bcfbe220'
EMSCRIPTEN_VERSION = '6.0.12'


def run(args, **kwargs):
    return subprocess.run([str(x) for x in args], check=True, **kwargs)


def verify():
    lock = json.loads((SOURCE / 'vendor/px4-source.json').read_text())
    actual = {p.relative_to(UPSTREAM).as_posix() for p in UPSTREAM.rglob('*') if p.is_file()}
    if actual != set(lock['files']):
        raise RuntimeError('PX4 source inventory differs from the reviewed subset')
    for name, digest in lock['files'].items():
        if hashlib.sha256((UPSTREAM / name).read_bytes()).hexdigest() != digest:
            raise RuntimeError(f'PX4 source changed: {name}')
    return lock


def build(target, lock):
    destination = ROOT / 'build/firmware' / target
    destination.mkdir(parents=True, exist_ok=True)
    parameters = json.loads((PORT / 'parameters.json').read_text())
    header = 'enum Parameter { ' + ', '.join(p['name'].upper() for p in parameters) + ', PARAMETER_COUNT };\n'
    header += 'struct ParameterSpec { float min, max, initial; };\nstatic constexpr ParameterSpec parameters[] = {\n'
    header += ',\n'.join('{' + ', '.join(str(float(p[k])) + 'f' for k in ['min', 'max', 'default']) + '}' for p in parameters) + '\n};\n'
    (destination / 'parameters.generated.hpp').write_text(header)
    compiler = SDK / 'emscripten/em++' if target == 'wasm' else 'g++'
    sources = [PORT / 'controller.cpp', UPSTREAM / 'src/lib/rate_control/rate_control.cpp', UPSTREAM / 'src/modules/mc_att_control/AttitudeControl/AttitudeControl.cpp']
    includes = [destination, PORT / 'include', UPSTREAM / 'src/lib', UPSTREAM / 'src/lib/matrix', UPSTREAM / 'src/modules/mc_att_control/AttitudeControl']
    flags = ['-std=c++17', '-O2', '-ffp-contract=off', '-fno-fast-math', '-Wall', '-Wextra', '-Werror', '-Wno-unused-parameter', *['-I' + str(p) for p in includes]]
    if target == 'wasm':
        sdk_commit = run(['git', '-C', SDK.parent, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
        banner = run([compiler, '--version'], capture_output=True, text=True).stdout.splitlines()[0]
        version_match = re.search(r'\b(\d+\.\d+\.\d+)\b', banner)
        compiler_version = version_match.group(1) if version_match else None
        if sdk_commit != SDK_COMMIT or compiler_version != EMSCRIPTEN_VERSION:
            raise RuntimeError('Unexpected Emscripten toolchain; run npm run setup:toolchain')
        output = ROOT / 'public/firmware/controller.mjs'
        output.parent.mkdir(parents=True, exist_ok=True)
        exports = ['fg_init', 'fg_step', 'fg_motor', 'fg_armed', 'fg_flags', 'fg_modes', 'fg_clock_us', 'fg_attitude', 'fg_set_param', 'fg_get_param', 'fg_apply_config', 'fg_version', 'fg_loop_us', 'fg_set_model', 'fg_set_motor', 'fg_apply_model', 'fg_rates', 'fg_rate_setting', 'fg_lift', 'fg_flight']
        run([compiler, *flags, *sources, '--no-entry', '-sMODULARIZE=1', '-sEXPORT_ES6=1', '-sENVIRONMENT=web,worker,node', '-sFILESYSTEM=0', '-sALLOW_MEMORY_GROWTH=0', '-sINITIAL_MEMORY=16777216', '-sASSERTIONS=1', '-sEXPORTED_FUNCTIONS=' + json.dumps(['_' + x for x in exports]), '-o', output])
        wasm = output.with_suffix('.wasm')
        report = {'controller': 'PX4', 'version': lock['version'], 'commit': lock['commit'], 'emscripten': compiler_version, 'emsdkCommit': sdk_commit, 'abi': 4, 'simulationStepUs': 1000, 'sha256': hashlib.sha256(wasm.read_bytes()).hexdigest(), 'bytes': wasm.stat().st_size, 'parameters': len(parameters), 'scope': 'Unmodified RateControl, AttitudeControl and math libraries with a standalone simulation adapter; not the full autopilot.'}
        (output.parent / 'build.json').write_text(json.dumps(report, indent=2) + '\n')
        # Remove obsolete generated firmware so a later deployment cannot serve it.
        for name in ['betaflight.mjs', 'betaflight.wasm']:
            (output.parent / name).unlink(missing_ok=True)
    else:
        run([compiler, *flags, *sources, PORT / 'native-runner.cpp', '-o', destination / 'controller-reference'])
        run([compiler, *flags, *sources[1:], PORT / 'upstream-check.cpp', '-o', destination / 'upstream-check'])
        run([destination / 'upstream-check'])
    print(f'{target}: PX4 {lock["version"]}, ABI 4, {len(parameters)} settings', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--target', choices=['native', 'wasm', 'all'], default='all')
    args = parser.parse_args()
    lock = verify()
    for target in ['native', 'wasm'] if args.target == 'all' else [args.target]:
        build(target, lock)
