/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { React } from "@webpack/common";

export interface SelectedRef {
    id: string;
    channelId: string;
}

const selected = new Map<string, SelectedRef>();
const listeners = new Set<() => void>();
let active = false;
let version = 0;
let anchor: SelectedRef | null = null;
let busy = false;
let onRefresh: ((refs: SelectedRef[]) => void) | null = null;

function emit(changed: SelectedRef[]) {
    version++;
    listeners.forEach(l => l());
    if (changed.length) onRefresh?.(changed);
}

export const selection = {
    isActive: () => active,
    has: (id: string) => selected.has(id),
    size: () => selected.size,
    list: () => [...selected.values()],
    getAnchor: () => anchor,

    // Called with the messages whose highlight changed, so they can re-render
    setRefresher(fn: ((refs: SelectedRef[]) => void) | null) {
        onRefresh = fn;
    },

    subscribe(listener: () => void) {
        listeners.add(listener);
        return () => void listeners.delete(listener);
    },

    getVersion: () => version,

    isBusy: () => busy,
    setBusy(value: boolean) {
        busy = value;
        emit([]);
    },

    enter() {
        if (active) return;
        active = true;
        emit([]);
    },

    toggle(ref: SelectedRef) {
        if (!active) active = true;
        if (selected.has(ref.id)) selected.delete(ref.id);
        else selected.set(ref.id, ref);
        anchor = ref;
        emit([ref]);
    },

    add(refs: SelectedRef[], newAnchor?: SelectedRef) {
        active = true;
        const changed = refs.filter(r => !selected.has(r.id));
        changed.forEach(r => selected.set(r.id, r));
        if (newAnchor) anchor = newAnchor;
        emit(changed);
    },

    remove(ids: string[]) {
        const changed = ids.map(id => selected.get(id)).filter(Boolean) as SelectedRef[];
        changed.forEach(r => selected.delete(r.id));
        if (anchor && ids.includes(anchor.id)) anchor = null;
        emit(changed);
    },

    clear() {
        const changed = [...selected.values()];
        selected.clear();
        anchor = null;
        emit(changed);
    },

    exit() {
        const changed = [...selected.values()];
        selected.clear();
        anchor = null;
        active = false;
        emit(changed);
    }
};

export function useSelection() {
    React.useSyncExternalStore(selection.subscribe, selection.getVersion);
    return { active: selection.isActive(), count: selection.size(), busy: selection.isBusy() };
}
