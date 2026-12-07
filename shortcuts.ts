/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const KEY_ALIASES: Record<string, string> = { esc: "escape", space: " ", del: "delete" };

// "Ctrl+Shift+S", "Mod+A" (Mod = Cmd on macOS, Ctrl elsewhere), "Escape"
export function matchesShortcut(e: KeyboardEvent, combo: string | undefined): boolean {
    if (!combo?.trim()) return false;
    const parts = combo.split("+").map(p => p.trim().toLowerCase()).filter(Boolean);
    const rawKey = parts.pop();
    if (!rawKey) return false;
    const key = KEY_ALIASES[rawKey] ?? rawKey;
    const isMac = /mac/i.test(navigator.platform);

    let ctrl = false, meta = false, alt = false, shift = false;
    for (const mod of parts) {
        if (mod === "ctrl" || mod === "control") ctrl = true;
        else if (mod === "cmd" || mod === "meta" || mod === "win") meta = true;
        else if (mod === "mod") isMac ? (meta = true) : (ctrl = true);
        else if (mod === "alt" || mod === "option") alt = true;
        else if (mod === "shift") shift = true;
    }

    return e.ctrlKey === ctrl && e.metaKey === meta && e.altKey === alt && e.shiftKey === shift
        && (e.key.toLowerCase() === key || e.code.toLowerCase() === `key${key}`);
}

export function isEditableTarget(target: EventTarget | null) {
    const el = target as HTMLElement | null;
    return !!el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName) || !!el.closest?.('[role="textbox"]'));
}
