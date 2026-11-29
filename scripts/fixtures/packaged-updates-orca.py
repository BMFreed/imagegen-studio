"""Run installed Orca with the owned Wayland session and retain its speech log."""

import argparse
import ast
import json
import os
from pathlib import Path
from pwd import getpwuid
import re
import subprocess
import time


ORCA_NAME = 'org.gnome.Orca.Service'


def call(method, *args):
    return subprocess.check_output(
        ['/usr/bin/gdbus', 'call', '--session', '--dest', 'org.freedesktop.DBus',
         '--object-path', '/org/freedesktop/DBus', '--method', method, *args],
        text=True, stderr=subprocess.DEVNULL, timeout=3,
    ).strip()


def status(name):
    return subprocess.check_output(
        ['/usr/bin/gdbus', 'call', '--session', '--dest', 'org.a11y.Bus',
         '--object-path', '/org/a11y/bus', '--method', 'org.freedesktop.DBus.Properties.Get',
         'org.a11y.Status', name], text=True, timeout=3,
    ).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', nargs=argparse.REMAINDER)
    opts = parser.parse_args()
    assert opts.command == ['--', 'node', '--import', 'tsx', 'scripts/smoke-linux-package.mjs']
    assert os.environ.get('IMAGEGEN_LINUX_PACKAGE_OFFLINE_PROJECT') == 'application-updates-keyboard'
    assert os.environ.get('IMAGEGEN_APPLICATION_UPDATES_ATSPI') in ('orca', 'orca-forced')
    artifact = Path(getpwuid(os.getuid()).pw_dir) / '.codex/artifacts/imagegen-studio'
    run = Path(os.environ['IMAGEGEN_LINUX_PACKAGE_ARTIFACTS']).parent
    runtime = Path(os.environ['XDG_RUNTIME_DIR'])
    home = Path(os.environ['HOME'])
    assert run.parent == artifact / 'runs/packaged-application-updates-keyboard'
    assert run == run.resolve(strict=True) and re.fullmatch(r'\d{8}-r[1-9]\d*', run.name)
    assert runtime.parent == artifact and runtime == runtime.resolve(strict=True)
    assert runtime.stat().st_uid == os.getuid() and runtime.stat().st_mode & 0o777 == 0o700
    assert home.is_relative_to(artifact) and home == home.resolve(strict=True)
    assert os.environ['GSETTINGS_BACKEND'] == 'memory' and os.environ['GDK_BACKEND'] == 'wayland'
    assert all(Path(os.environ[key]).is_relative_to(home) for key in (
        'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME',
    ))
    assert not {'DISPLAY', 'WAYLAND_SOCKET'} & os.environ.keys()
    bus = call('org.freedesktop.DBus.GetConnectionUnixProcessID', 'org.freedesktop.DBus')
    pid = int(re.fullmatch(r'\(uint32 (\d+),\)', bus)[1])
    group = Path('/proc/self/cgroup').read_bytes()
    assert (Path('/proc') / str(pid) / 'cgroup').read_bytes() == group
    address = subprocess.check_output(
        ['/usr/bin/gdbus', 'call', '--session', '--dest', 'org.a11y.Bus',
         '--object-path', '/org/a11y/bus', '--method', 'org.a11y.Bus.GetAddress'],
        text=True, timeout=3,
    )
    (atspi_address,) = ast.literal_eval(address)
    assert atspi_address.startswith('unix:') and atspi_address == os.environ['AT_SPI_BUS_ADDRESS']
    assert call('org.freedesktop.DBus.NameHasOwner', ORCA_NAME) == '(false,)'
    properties = ('IsEnabled', 'ScreenReaderEnabled')
    before = {name: status(name) for name in properties}
    assert before == {name: '(<false>,)' for name in properties}
    blocked = runtime / 'orca-no-ssip.sock'
    no_spawn = runtime / 'orca-no-ssip-server'
    assert not os.path.lexists(blocked) and not os.path.lexists(no_spawn)
    env = dict(os.environ, SPEECHD_ADDRESS=f'unix_socket:{blocked}', SPEECHD_CMD=str(no_spawn),
               PULSE_SERVER=f'unix:{runtime / "orca-no-pulse.sock"}')
    for key in ('NOTIFY_SOCKET', 'WATCHDOG_PID', 'WATCHDOG_USEC', 'PIPEWIRE_REMOTE',
                'DCONF_PROFILE'):
        env.pop(key, None)
    program = '''
from pathlib import Path
import sys
from orca import debug, orca
debug.debugLevel = debug.LEVEL_ALL
with Path(sys.argv[1]).open('x', buffering=1) as debug.debugFile:
    raise SystemExit(orca.main(prefs_dir=sys.argv[2]))
'''
    trace = run / 'orca-debug.log'
    with (run / 'orca-process.log').open('xb') as output:
        child = subprocess.Popen(
            ['/usr/bin/python3', '-IBc', program, str(trace), str(home / 'orca')],
            env=env, stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT,
        )
        start = (Path('/proc') / str(child.pid) / 'stat').read_text().rsplit(')', 1)[1].split()[19]
        forced_exit = False
        try:
            end = time.monotonic() + 16
            while time.monotonic() < end:
                if child.poll() is not None:
                    raise RuntimeError(f'Orca exited before its event loop: {child.returncode}.')
                if (trace.is_file() and 'ORCA: Starting Atspi main event loop' in trace.read_text()
                        and call('org.freedesktop.DBus.GetConnectionUnixProcessID', ORCA_NAME)
                        == f'(uint32 {child.pid},)'):
                    break
                time.sleep(0.1)
            else:
                raise RuntimeError('The owned Orca service did not reach its event loop.')
            after = {name: status(name) for name in properties}
            assert after['IsEnabled'] == '(<true>,)' and not os.path.lexists(blocked)
            with (run / 'orca-ready.json').open('x') as ready:
                json.dump({'pid': child.pid, 'start': start, 'busPid': pid,
                           'statusBefore': before, 'statusAfter': after,
                           'atspiAddress': atspi_address, 'speechSocket': str(blocked),
                           'ssipAutospawn': False}, ready)
            return subprocess.call(opts.command[1:])
        finally:
            if child.poll() is None:
                child.terminate()
                try:
                    child.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    forced_exit = True
                    child.kill()
                    child.wait(timeout=3)
            shutdown = trace.exists() and 'ORCA: Shutdown complete' in trace.read_text()
            released = call('org.freedesktop.DBus.NameHasOwner', ORCA_NAME) == '(false,)'
            socket_absent = not os.path.lexists(blocked)
            with (run / 'orca-exit.json').open('x') as receipt:
                json.dump({'pid': child.pid, 'start': start, 'exitCode': child.returncode,
                           'forced': forced_exit, 'shutdownComplete': shutdown,
                           'busNameReleased': released, 'ssipSocketAbsent': socket_absent}, receipt)
            if forced_exit or child.returncode != 0 or not all((shutdown, released, socket_absent)):
                raise RuntimeError('The owned Orca process did not exit normally.')


if __name__ == '__main__':
    raise SystemExit(main())
