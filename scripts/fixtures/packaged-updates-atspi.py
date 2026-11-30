"""Read a qualification dialog on the owned private Wayland accessibility bus."""

import argparse
from collections import deque
import json
import os
from pathlib import Path

import gi

gi.require_version('Atspi', '2.0')
from gi.repository import Atspi


def children(node):
    for index in range(node.get_child_count()):
        child = node.get_child_at_index(index)
        if child is not None:
            yield child


def describe(node):
    states = node.get_state_set()
    return {
        'name': node.get_name(),
        'role': node.get_role_name(),
        'enabled': states.contains(Atspi.StateType.ENABLED),
        'focusable': states.contains(Atspi.StateType.FOCUSABLE),
        'focused': states.contains(Atspi.StateType.FOCUSED),
        'modal': states.contains(Atspi.StateType.MODAL),
    }


def read_owned_tree(app, dialog_title):
    queue = deque([(app, False)])
    examined = 0
    buttons = []
    dialog = None
    focused = []
    exposed = []
    progress = []
    status = []
    setup = dialog_title == 'Set up image generation'
    while queue:
        node, inside = queue.popleft()
        examined += 1
        if examined > 2048:
            raise RuntimeError('The owned accessibility tree exceeded its observation bound.')
        role = node.get_role()
        name = (
            (node.get_name() or '')
            if examined <= 24 or role == Atspi.Role.DIALOG or (setup and inside) else ''
        )
        if examined <= 24:
            exposed.append({'name': name[:120], 'role': node.get_role_name()})
        if role == Atspi.Role.DIALOG and name == dialog_title:
            if dialog is not None:
                raise RuntimeError(f'{dialog_title} appears twice on the owned accessibility tree.')
            dialog = describe(node)
            inside = True
        if role == Atspi.Role.PUSH_BUTTON and inside:
            buttons.append(describe(node))
        if setup and inside:
            if role == Atspi.Role.PROGRESS_BAR or name == 'Current download progress':
                progress.append(describe(node))
            if role == Atspi.Role.STATUS_BAR or name in (
                'Image generation setup status', 'Downloading image engine',
            ):
                attributes = node.get_attributes() or {}
                status.append({**describe(node), 'live': attributes.get('live'),
                               'containerLive': attributes.get('container-live')})
        if node.get_state_set().contains(Atspi.StateType.FOCUSED):
            focused.append({**describe(node), 'insideDialog': inside})
        queue.extend((child, inside) for child in children(node))
    tree = {'dialog': dialog, 'buttons': buttons, 'focused': focused,
            'examined': examined, 'exposed': exposed}
    if setup:
        tree.update(progress=progress, status=status)
    return tree


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pid', required=True, type=int)
    parser.add_argument('--dialog-title', default='Application Updates',
                        choices=('Application Updates', 'Set up image generation'))
    args = parser.parse_args()
    if args.pid <= 1 or not os.environ.get('AT_SPI_BUS_ADDRESS', '').startswith('unix:'):
        parser.error('Use the owned AppImage Main and private accessibility bus.')
    if Path('/proc/self/cgroup').read_bytes() != Path(f'/proc/{args.pid}/cgroup').read_bytes():
        parser.error('The AppImage must belong to the enclosing test scope.')
    Atspi.init()
    listener = Atspi.EventListener.new(lambda *_event: None)
    event_type = 'object:state-changed:focused'
    if not listener.register(event_type):
        raise RuntimeError('The private bus rejected the AT-SPI focus subscription.')
    try:
        apps = [app for app in children(Atspi.get_desktop(0)) if app.get_process_id() == args.pid]
        if len(apps) > 1:
            raise RuntimeError('The owned AppImage has duplicate AT-SPI registrations.')
        tree = read_owned_tree(apps[0], args.dialog_title) if apps else None
    finally:
        listener.deregister(event_type)
    print(json.dumps({'pid': args.pid, 'tree': tree}))


if __name__ == '__main__':
    main()
