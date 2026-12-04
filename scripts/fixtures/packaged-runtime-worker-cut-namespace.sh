#!/usr/bin/env bash
set -euo pipefail

# The caller enters a private user/mount namespace. Keep the original absolute
# Python paths while giving Main an empty writable profile for Repair.
run=$1
mode=$2
shift 2
(( $# > 0 ))
[[ "$mode" == worker-cpu-cut || "$mode" == worker-cuda-cut ]]
artifacts="$(getent passwd "$(id -u)" | cut -d: -f6)/.codex/artifacts/imagegen-studio"
[[ "$(dirname "$run")" == "$artifacts/runs/packaged-runtime-setup" ]]
[[ "$(basename "$run")" =~ ^[A-Za-z0-9][A-Za-z0-9-]*$ && "$(id -u)" != 0 ]]

owned_directory() {
  [[ -d "$1" && -O "$1" && "$(realpath -e "$1")" == "$1" ]]
}

empty_owned_directory() {
  owned_directory "$1"
  [[ -z "$(find "$1" -mindepth 1 -maxdepth 1 -print -quit)" ]]
}

read_only_bind() {
  local source=$1 target=$2 point
  mount --rbind "$source" "$target"
  while IFS= read -r point; do
    mount -o remount,bind,ro "$point"
  done < <(findmnt -Rrn --mountpoint "$target" -o TARGET)
  findmnt -Rrn --mountpoint "$target" -o VFS-OPTIONS | awk -F, '
    $1 != "ro" {bad=1} END {exit bad || NR==0}
  '
}

verify_pin() {
  local field=$1 file=$2
  [[ -f "$file" && -O "$file" && "$(realpath -e "$file")" == "$file" ]]
  [[ "$(stat -c %h "$file")" == 1 ]]
  [[ "$(stat -c %s "$file")" == "$(jq -er --arg field "$field" '.[$field].sizeBytes' "$profile")" ]]
  [[ "$(sha256sum "$file" | cut -d' ' -f1)" == "$(jq -er --arg field "$field" '.[$field].sha256' "$profile")" ]]
}

owned_directory "$run"
inputs="$run/$mode-inputs"
state="$run/$mode-state"
profile="$inputs/profile.json"
[[ ! -e "$run/$mode" && ! -L "$run/$mode" ]]
owned_directory "$inputs"
owned_directory "$state"
[[ "$(stat -c %a "$state")" == 700 && "$(stat -c %a "$inputs")" == 700 ]]
[[ -f "$profile" && -O "$profile" && "$(realpath -e "$profile")" == "$profile" ]]
[[ "$(stat -c '%h:%a' "$profile")" == '1:600' ]]
jq -e --arg mode "$mode" '.schemaVersion == 1 and .mode == $mode' "$profile" >/dev/null
[[ "$(readlink /proc/self/ns/mnt)" != "$(jq -er .hostNamespace.mount "$profile")" ]]
[[ "$(readlink /proc/self/ns/user)" != "$(jq -er .hostNamespace.user "$profile")" ]]

engine="$artifacts/runs/packaged-installed-engine/20261118"
data="$engine/payloads/native-runtime-offline-VzNDka/data/imagegen-studio"
report="$engine/installed-engine.json"
slot=release-c12dcb5f-8741-4d0d-8df0-ff9a67a072a9
[[ "$(jq -er .runtimeId "$profile")" == "$slot" ]]
[[ "$(jq -er .appData "$profile")" == "$data" ]]
[[ "$(jq -er .sourceReport.path "$profile")" == "$report" ]]
verify_pin sourceReport "$report"
[[ "$(jq -er .roots.appDataDir "$report")" == "$data" ]]
[[ "$(jq -er .activatedPointer.runtimeId "$report")" == "$slot" ]]
python="$data/runtime/python/$slot"
environment="$data/runtime/environments/$slot"
worker="$environment/lib/python3.12/site-packages/imagegen_worker"
module="$worker/__init__.py"
pointer="$data/runtime/current-runtime.json"
journal="$data/runtime/runtime-installation.json"
[[ "$(jq -er .workerRoot "$profile")" == "$worker" ]]
[[ "$(jq -er .installedInspection.workerRoot "$report")" == "$worker" ]]
[[ "$(jq -er .pythonExecutable "$profile")" == "$environment/bin/python" ]]
[[ "$(jq -er .originalModule.path "$profile")" == "$module" ]]
[[ "$(jq -er .pointer.path "$profile")" == "$pointer" ]]
[[ "$(jq -er .journal.path "$profile")" == "$journal" ]]

for path in "$data" "$python" "$environment"; do
  owned_directory "$path"
  [[ "$(findmnt -n -o PROPAGATION --target "$path")" == private ]]
done
[[ "$(findmnt -n -o PROPAGATION --target "$inputs")" == private ]]
[[ "$(findmnt -n -o PROPAGATION --target "$state")" == private ]]
[[ "$(find "$state" -mindepth 1 -maxdepth 1 -printf '%f\n' | sort)" == $'inference-resources\nruntime' ]]
for path in "$inputs/mounts/python" "$inputs/mounts/environment" \
  "$state/runtime/python/$slot" "$state/runtime/environments/$slot" "$state/inference-resources"; do
  empty_owned_directory "$path"
done
verify_pin pointer "$pointer"
verify_pin pointer "$state/runtime/current-runtime.json"
verify_pin journal "$journal"
verify_pin journal "$state/runtime/runtime-installation.json"
verify_pin originalModule "$module"
[[ "$(readlink "$environment/bin/python")" == "$python/bin/python3.12" ]]

read_only_bind "$python" "$inputs/mounts/python"
read_only_bind "$environment" "$inputs/mounts/environment"
mount --bind "$state" "$data"
[[ "$(stat -c %d:%i "$state")" == "$(stat -c %d:%i "$data")" ]]
read_only_bind "$inputs/mounts/python" "$python"
read_only_bind "$inputs/mounts/environment" "$environment"
verify_pin pointer "$pointer"
verify_pin journal "$journal"
verify_pin originalModule "$module"
[[ "$(readlink "$environment/bin/python")" == "$python/bin/python3.12" && -x "$environment/bin/python" ]]
[[ "$(stat -c %d:%i "$inputs/mounts/environment")" == "$(stat -c %d:%i "$environment")" ]]
[[ "$(stat -c %d:%i "$inputs/mounts/python")" == "$(stat -c %d:%i "$python")" ]]
for path in "$data/runtime/python" "$data/runtime/environments" "$data/inference-resources"; do
  [[ "$(findmnt -n -o TARGET --target "$path")" == "$data" ]]
  [[ "$(findmnt -n -o VFS-OPTIONS --target "$path" | cut -d, -f1)" == rw ]]
done
findmnt -Rrn --mountpoint "$data" -o TARGET,VFS-OPTIONS

exec /usr/bin/setpriv --ambient-caps=-all --inh-caps=-all /bin/bash -c '
  set -e
  awk '\''/^Cap(Eff|Amb):/ && $2 !~ /^0+$/ {exit 1}'\'' /proc/self/status
  unshare -Ur true
  exec "$@"
' worker-cut "$@"
