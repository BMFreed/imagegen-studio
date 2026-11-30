"""Run installed Orca with an owned packaged-app Wayland session."""

import argparse
import ast
from contextlib import contextmanager, nullcontext
from hashlib import sha256
import json
import os
from pathlib import Path
from pwd import getpwuid
import re
import subprocess
import time
import wave


ORCA_NAME = 'org.gnome.Orca.Service'
PLAYED_BYTES = re.compile(rb'ALSA: (\d+) bytes to be played')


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


def process_start(pid):
    return (Path('/proc') / str(pid) / 'stat').read_text().rsplit(')', 1)[1].split()[19]


def stop(child):
    if child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=8)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait(timeout=3)
            return True
    return False


@contextmanager
def capture_audio(run, runtime, env):
    capture = run / 'speech-dispatcher'
    capture.mkdir(mode=0o700)
    endpoint = runtime / 'orca-ssip.sock'
    assert not os.path.lexists(endpoint)
    alsa = capture / 'alsa.conf'
    (capture / 'speechd.conf').write_text(
        'AudioOutputMethod "alsa"\nAudioALSADevice "orca_capture"\n'
        'AddModule "espeak-ng" "sd_espeak-ng" '
        '"/usr/share/speech-dispatcher/conf/modules/espeak-ng.conf"\n'
        'DefaultModule espeak-ng\nDefaultLanguage en\nDisableAutoSpawn\n'
    )
    alsa.write_text(
        'pcm.orca_capture {\n'
        '    type file\n    slave.pcm { type null }\n'
        f'    file "{capture}/capture-%r-%c-%b.pcm"\n'
        '    format "raw"\n    truncate false\n}\n'
    )
    speech_env = dict(env, ALSA_CONFIG_PATH=str(alsa), SPEECHD_ADDRESS=f'unix_socket:{endpoint}')
    with (capture / 'process.log').open('xb') as output:
        child = subprocess.Popen(
            ['/usr/bin/speech-dispatcher', '-s', '-c', 'unix_socket', '-S', str(endpoint),
             '-P', str(runtime / 'orca-speechd.pid'), '-C', str(capture), '-L', str(capture),
             '-l', '5', '-t', '0'],
            env=speech_env, stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT,
        )
        try:
            start = process_start(child.pid)
            end = time.monotonic() + 8
            while not endpoint.is_socket():
                if child.poll() is not None or time.monotonic() >= end:
                    raise RuntimeError('The owned Speech Dispatcher socket did not become ready.')
                time.sleep(0.05)
            assert endpoint.stat().st_uid == os.getuid()
            yield endpoint, {'pid': child.pid, 'start': start, 'module': 'espeak-ng', 'output': 'alsa-file'}
        finally:
            forced = stop(child)
            trace = capture / 'speech-dispatcher.log'
            raw = trace.read_bytes() if trace.exists() else b''
            module_pids = sorted(set(map(int, re.findall(rb'Waiting for module pid (\d+)', raw))))
            clean = b'Speech Dispatcher terminated correctly' in raw
            with (run / 'speech-dispatcher-exit.json').open('x') as receipt:
                json.dump({'pid': child.pid, 'exitCode': child.returncode, 'forced': forced,
                           'shutdownComplete': clean, 'modulePids': module_pids}, receipt)
            if forced or child.returncode != 0 or not clean:
                raise RuntimeError('The owned Speech Dispatcher did not exit normally.')


def retain_announcement(run):
    capture = run / 'speech-dispatcher'
    events = run / 'application-updates-keyboard/application-updates-keyboard.ndjson'
    records = [json.loads(line) for line in events.read_text().splitlines()]
    index, = [i for i, item in enumerate(records) if item.get('phase') == 'updates-orca-speech']
    probe = next(i for i, item in enumerate(records) if item.get('phase') == 'updates-atspi')
    event = records[index]
    assert index < probe and event['line']
    raw = (capture / 'speech-dispatcher.log').read_bytes()
    dispatched = event['playback']['command'].encode()
    begin = raw.index(dispatched, event['playback']['offset'])
    end = raw.index(b'ALSA: End of playback on ALSA', begin)
    segment = raw[begin:end]
    assert segment.count(b'Command sent to output module: |<speak>') == 1
    assert b'Event from output module while speaking: |702 END' in segment
    assert b'Event from output module while speaking: |703 STOP' not in segment
    before = sum(map(int, PLAYED_BYTES.findall(raw[:begin])))
    count = sum(map(int, PLAYED_BYTES.findall(segment)))
    files = sorted(capture.glob('capture-*.pcm'))
    assert len(files) == 1 and files[0].name == 'capture-22050-1-16.pcm'
    samples = files[0].read_bytes()
    assert len(samples) == sum(map(int, PLAYED_BYTES.findall(raw)))
    pcm = samples[before:before + count]
    assert len(pcm) == count and count > 22_050 * 2 and count % 2 == 0 and any(pcm)
    target = run / 'updates-announcement.wav'
    with target.open('xb') as stream, wave.open(stream, 'wb') as wav:
        wav.setparams((1, 2, 22_050, 0, 'NONE', 'not compressed'))
        wav.writeframes(pcm)
    with (run / 'orca-audio-proof.json').open('x') as receipt:
        json.dump({'streamBytes': len(samples), 'pcmOffset': before, 'pcmBytes': count,
                   'pcmSha256': sha256(pcm).hexdigest(), 'wavSha256': sha256(target.read_bytes()).hexdigest(),
                   'format': 'mono S16LE 22050 Hz', 'seconds': count / 2 / 22_050,
                   'orcaSpeechRecord': index, 'firstAtspiProbeRecord': probe,
                   'dispatchLogStart': begin, 'dispatchLogEnd': end}, receipt)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', nargs=argparse.REMAINDER)
    opts = parser.parse_args()
    assert opts.command == ['--', 'node', '--import', 'tsx', 'scripts/smoke-linux-package.mjs']
    artifact = Path(getpwuid(os.getuid()).pw_dir) / '.codex/artifacts/imagegen-studio'
    root = Path(os.environ['IMAGEGEN_LINUX_PACKAGE_ARTIFACTS'])
    run = root.parent
    runtime = Path(os.environ['XDG_RUNTIME_DIR'])
    home = Path(os.environ['HOME'])
    project = os.environ.get('IMAGEGEN_LINUX_PACKAGE_OFFLINE_PROJECT')
    if project == 'application-updates-keyboard':
        mode = os.environ.get('IMAGEGEN_APPLICATION_UPDATES_ATSPI')
        assert mode in ('orca', 'orca-forced', 'orca-audio')
        assert run.parent == artifact / 'runs/packaged-application-updates-keyboard'
        assert re.fullmatch(r'\d{8}-r[1-9]\d*', run.name)
    else:
        assert project is None and os.environ.get('IMAGEGEN_LINUX_PACKAGE_RUNTIME_SETUP_CONTROL') == 'cancel-keyboard'
        mode = os.environ.get('IMAGEGEN_RUNTIME_SETUP_ATSPI')
        assert mode == 'orca' and root.name == 'cancel-keyboard'
        assert run.parent == artifact / 'runs/packaged-runtime-setup'
        assert re.fullmatch(r'\d{8}-setup-orca-r[1-9]\d*', run.name)
    assert run == run.resolve(strict=True)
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
    env['PIPEWIRE_REMOTE'] = str(runtime / 'orca-no-pipewire.sock')
    for key in ('NOTIFY_SOCKET', 'WATCHDOG_PID', 'WATCHDOG_USEC', 'DCONF_PROFILE'):
        env.pop(key, None)
    audio = capture_audio(run, runtime, env) if mode == 'orca-audio' else nullcontext((blocked, None))
    with audio as (endpoint, capture):
        orca_env = dict(env, SPEECHD_ADDRESS=f'unix_socket:{endpoint}')
        code = run_orca(opts.command[1:], run, home, pid, atspi_address, before, properties,
                        endpoint, capture, orca_env)
    if code == 0 and mode == 'orca-audio':
        retain_announcement(run)
    return code


def run_orca(command, run, home, pid, atspi_address, before, properties, endpoint, capture, env):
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
        start = None
        try:
            start = process_start(child.pid)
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
            assert after['IsEnabled'] == '(<true>,)'
            assert endpoint.is_socket() if capture else not os.path.lexists(endpoint)
            with (run / 'orca-ready.json').open('x') as ready:
                json.dump({'pid': child.pid, 'start': start, 'busPid': pid,
                           'statusBefore': before, 'statusAfter': after,
                           'atspiAddress': atspi_address, 'speechSocket': str(endpoint),
                           'ssipAutospawn': False, 'capture': capture}, ready)
            return subprocess.call(command)
        finally:
            forced_exit = stop(child)
            shutdown = trace.exists() and 'ORCA: Shutdown complete' in trace.read_text()
            released = call('org.freedesktop.DBus.NameHasOwner', ORCA_NAME) == '(false,)'
            socket_absent = not os.path.lexists(endpoint)
            with (run / 'orca-exit.json').open('x') as receipt:
                json.dump({'pid': child.pid, 'start': start, 'exitCode': child.returncode,
                           'forced': forced_exit, 'shutdownComplete': shutdown,
                           'busNameReleased': released, 'ssipSocketAbsent': socket_absent}, receipt)
            if forced_exit or child.returncode != 0 or not (shutdown and released) or (not capture and not socket_absent):
                raise RuntimeError('The owned Orca process did not exit normally.')


if __name__ == '__main__':
    raise SystemExit(main())
