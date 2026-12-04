#!/usr/bin/python3
"""Release the exact orphaned installer enrolled by the private AppImage fixture."""

import hashlib
import json
import os
from pathlib import Path
import re
import signal
import stat
import sys


def process_fields(pid):
    return (Path('/proc') / str(pid) / 'stat').read_text().rsplit(')', 1)[1].split()


def verify_process_record(witness, expected):
    record = Path(witness['path'])
    with os.fdopen(os.open(record, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as stream:
        info = os.fstat(stream.fileno())
        assert stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
        assert str(info.st_dev) == witness['device'] and str(info.st_ino) == witness['inode']
        body = stream.read(16385)
    assert 0 < len(body) == info.st_size <= 16384
    assert hashlib.sha256(body).hexdigest() == witness['sha256']
    assert json.loads(body) == expected


def main():
    receipt, scope = sys.argv[1:]
    assert re.fullmatch(r'/[A-Za-z0-9/._@-]+/igs-runtime-live-refusal-\d{8}-r[1-9]\d*\.scope', scope)
    assert Path('/proc/self/cgroup').read_text().strip() == f'0::{scope}'
    cut = json.loads(receipt)
    owner = cut['owner']
    record = cut['processRecordValue']
    group = record['group']
    uv = cut['wheelSyncWitness']
    pid = group['pid']
    assert cut['phase'] == 'preparing' and cut['wheelSyncStarted'] is True
    assert type(pid) is int and pid > 1 and pid == uv['pid'] and pid != owner['pid']
    assert record['owner'] == owner
    assert group['bootId'] == owner['bootId'] == Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    namespace = os.readlink('/proc/self/ns/pid')
    assert group['namespace'] == record['namespace'] == uv['namespace'] == namespace

    descriptor = os.pidfd_open(pid)
    try:
        proc = Path('/proc') / str(pid)
        assert proc.stat().st_uid == os.getuid()
        fields = process_fields(pid)
        assert fields[0] not in ('Z', 'X', 'x') and fields[19] == group['startTicks'] == uv['startTicks']
        assert int(fields[1]) != owner['pid'] and int(fields[2]) == int(fields[3]) == pid
        assert os.readlink(proc / 'ns/pid') == namespace
        assert (proc / 'cgroup').read_text().strip() == f'0::{scope}'
        assert os.readlink(proc / 'exe') == uv['executable'] and os.readlink(proc / 'cwd') == uv['cwd']
        assert (proc / 'cmdline').read_bytes().decode().rstrip('\0').split('\0') == uv['argv']
        try:
            owner_fields = process_fields(owner['pid'])
        except FileNotFoundError:
            owner_fields = None
        assert owner_fields is None or owner_fields[19] != owner['startTicks']
        verify_process_record(cut['processRecord'], record)
        signal.pidfd_send_signal(descriptor, signal.SIGTERM)
    finally:
        os.close(descriptor)
    print(json.dumps({'signal': 'SIGTERM', 'pidfd': True, 'group': group, 'scope': scope}))


if __name__ == '__main__':
    main()
