#!/usr/bin/env python3
"""Restore the reviewed PX4 subset from a checksum-pinned official source archive."""
import argparse
import hashlib
import json
from pathlib import Path
import tarfile
ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--archive', type=Path, required=True, help='Local official archive identified in vendor/px4-source.json')
args = parser.parse_args()
lock = json.loads((ROOT / 'vendor/px4-source.json').read_text())
if hashlib.sha256(args.archive.read_bytes()).hexdigest() != lock['archiveSha256']:
    raise SystemExit('Archive checksum does not match the pinned source')
with tarfile.open(args.archive) as archive:
    prefix = 'PX4-Autopilot-' + lock['commit'] + '/'
    for name, digest in lock['files'].items():
        member = archive.getmember(prefix + name)
        if not member.isfile() or member.size > 1_000_000:
            raise SystemExit('Unexpected source archive member: ' + name)
        data = archive.extractfile(member).read()
        if hashlib.sha256(data).hexdigest() != digest:
            raise SystemExit('Source checksum mismatch: ' + name)
        path = ROOT / 'vendor/px4' / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
print('Restored the reviewed PX4 control-library subset without modifying upstream code.')
