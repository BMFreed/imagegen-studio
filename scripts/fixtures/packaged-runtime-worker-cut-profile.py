"""Prepare private Repair state around the retained installed engine fixture.

Source check: InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7,
invokeai/app/services/model_install/{install_staging_ledger,model_install_default}.py,
invokeai/app/services/model_manager/model_manager_default.py,
invokeai/app/api/dependencies.py, invokeai/app/run_app.py and
invokeai/app/util/startup_utils.py. Launcher c267bdb439519216b277a7a8c6ad408b9d79efce,
src/renderer/features/InstallFlow/state.ts and src/main/install-manager.ts.
Invoke restores model staging and checks CUDA at startup. Launcher Repair
recreates its environment. This test needs a separate immutable predecessor
and reuses Studio's packaged protocol Repair namespace layout for that fixture.
"""

import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys


MODES = {"worker-cpu-cut", "worker-cuda-cut"}
RUNTIME_ID = "release-c12dcb5f-8741-4d0d-8df0-ff9a67a072a9"
SOURCE_REPORT_SHA256 = "7380c4246e76c4acd9107422caf92755677d5bc96e98a21be6ddd092e885c09b"
POINTER_SHA256 = "d1c834cc92592f4585d077d8ee998fa9034a33a78c3958abc5ea585fa9982daf"
JOURNAL_SHA256 = "9fc7806a3d475cdc5a0a40bddbc1fbc43c606d5d2b511f8affa1466d99820333"
PROTOCOL_LINE = b'PROTOCOL_VERSION = "1"\n'


def owned_directory(path):
    info = path.lstat()
    assert path.resolve(strict=True) == path, path
    assert stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid(), path
    return path


def pinned_file(path, maximum_size, keep_body=False):
    assert path.resolve(strict=True) == path, path
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), "rb") as stream:
        before = os.fstat(stream.fileno())
        assert stat.S_ISREG(before.st_mode) and before.st_nlink == 1, path
        assert before.st_uid == os.getuid() and 0 < before.st_size <= maximum_size, path
        if keep_body:
            body = stream.read(maximum_size + 1)
            assert len(body) == before.st_size, path
            sha256 = hashlib.sha256(body).hexdigest()
        else:
            body = None
            sha256 = hashlib.file_digest(stream, "sha256").hexdigest()
        after = os.fstat(stream.fileno())
        named = path.lstat()
        assert (after.st_mtime_ns, after.st_ctime_ns, after.st_size) == (
            before.st_mtime_ns, before.st_ctime_ns, before.st_size
        ), path
        assert (named.st_dev, named.st_ino) == (before.st_dev, before.st_ino), path
    return {"path": str(path), "sizeBytes": before.st_size, "sha256": sha256}, body


def write_exclusive(path, body):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as stream:
        stream.write(body)


def prepare(run, mode):
    assert os.getuid() != 0 and mode in MODES
    assert re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]*", run.name), run
    owned_directory(run)
    artifacts = owned_directory(Path.home() / ".codex/artifacts/imagegen-studio")
    assert run.parent == artifacts / "runs/packaged-runtime-setup"
    smoke = run / mode
    state = run / f"{mode}-state"
    inputs = run / f"{mode}-inputs"
    assert all(not os.path.lexists(path) for path in (smoke, state, inputs))

    _, package_body = pinned_file(run / "package.json", 1024**2, keep_body=True)
    package_identity = json.loads(package_body)["package"]
    package_path = Path(package_identity["path"])
    assert package_path.parent == run / "package-work/output" and package_path.suffix == ".AppImage"
    assert pinned_file(package_path, 512 * 1024**2)[0] == package_identity

    engine = owned_directory(artifacts / "runs/packaged-installed-engine/20261118")
    source_report, report_body = pinned_file(engine / "installed-engine.json", 8 * 1024**2, keep_body=True)
    assert source_report["sha256"] == SOURCE_REPORT_SHA256
    report = json.loads(report_body)
    assert report["outcome"] == "PASS" and report["exitConfirmed"] is True
    assert report["qualification"] == "actual-signed-full-engine-install-native-qualification"
    assert report["reopenedStatus"]["kind"] == "ready"
    app_data = owned_directory(engine / "payloads/native-runtime-offline-VzNDka/data/imagegen-studio")
    assert str(app_data) == report["roots"]["appDataDir"]
    runtime = owned_directory(app_data / "runtime")
    assert str(runtime) == report["roots"]["runtimeDir"]
    environment = owned_directory(runtime / "environments" / RUNTIME_ID)
    python = owned_directory(runtime / "python" / RUNTIME_ID)
    worker = owned_directory(environment / "lib/python3.12/site-packages/imagegen_worker")
    assert str(worker) == report["installedInspection"]["workerRoot"]
    executable = environment / "bin/python"
    base_executable = python / "bin/python3.12"
    assert executable.is_symlink() and os.readlink(executable) == str(base_executable)
    assert base_executable.resolve(strict=True) == base_executable and base_executable.is_file()
    assert os.access(base_executable, os.X_OK) and base_executable.lstat().st_uid == os.getuid()

    original_module, module_body = pinned_file(worker / "__init__.py", 1024, keep_body=True)
    signed_module = report["installedInspection"]["workerFiles"]["__init__.py"]
    assert original_module["sha256"] == signed_module["sha256"]
    assert original_module["sizeBytes"] == signed_module["bytes"] and module_body.count(PROTOCOL_LINE) == 1
    pointer, pointer_body = pinned_file(runtime / "current-runtime.json", 4096, keep_body=True)
    journal, journal_body = pinned_file(runtime / "runtime-installation.json", 16 * 1024, keep_body=True)
    assert pointer["sha256"] == POINTER_SHA256 and journal["sha256"] == JOURNAL_SHA256
    assert json.loads(pointer_body) == report["activatedPointer"] == {
        "pythonExecutable": str(executable), "runtimeId": RUNTIME_ID, "schemaVersion": 1,
    }
    completed = json.loads(journal_body)
    assert completed == report["completedJournal"] and completed["phase"] == "complete"

    state.mkdir()
    inputs.mkdir()
    for path in (
        state / "runtime/python" / RUNTIME_ID,
        state / "runtime/environments" / RUNTIME_ID,
        state / "inference-resources",
        inputs / "mounts/environment",
        inputs / "mounts/python",
    ):
        path.mkdir(parents=True)
    write_exclusive(state / "runtime/current-runtime.json", pointer_body)
    write_exclusive(state / "runtime/runtime-installation.json", journal_body)
    # LaMa is absent in this profile so the ordinary outpaint status offers Repair.
    profile = inputs / "profile.json"
    write_exclusive(profile, (json.dumps({
        "schemaVersion": 1,
        "mode": mode,
        "appData": str(app_data),
        "runtimeId": RUNTIME_ID,
        "workerRoot": str(worker),
        "pythonExecutable": str(executable),
        "sourceReport": source_report,
        "packageIdentity": package_identity,
        "pointer": pointer,
        "journal": journal,
        "originalModule": original_module,
        "hostNamespace": {
            "mount": os.readlink("/proc/self/ns/mnt"),
            "user": os.readlink("/proc/self/ns/user"),
        },
    }, indent=2) + "\n").encode())
    print(profile)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Fixture guards require Python assertions")
    os.umask(0o077)
    assert len(sys.argv) == 3, "Supply the fresh packaged-runtime-setup run and a worker cut mode"
    prepare(Path(sys.argv[1]), sys.argv[2])
