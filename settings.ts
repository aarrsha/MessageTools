/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

// Side features are intentionally not configurable beyond on/off; these are the tuned defaults
export const COOLDOWN_DEFAULTS = {
    safetyMarginMs: 100,
    // Per-channel send budget; the limit is lowered automatically if the server rejects a send anyway
    burstLimit: 5,
    burstWindowMs: 5000,
    maxQueueSize: 50,
    maxAttempts: 3,
    persistQueue: true,
    notifications: "important" as "important" | "all" | "problems" | "none",
    showIndicator: true
};

export const settings = definePluginSettings({
    // Message selection (main feature)
    selectionEnabled: {
        type: OptionType.BOOLEAN,
        description: "Message Selection",
        default: true
    },
    ctrlClickToStart: {
        type: OptionType.BOOLEAN,
        description: "Selection: Ctrl/Cmd+click a message to start selecting",
        default: true
    },
    toggleModeShortcut: {
        type: OptionType.STRING,
        description: "Selection: shortcut to enter/exit selection mode (e.g. Ctrl+Alt+S, empty to disable)",
        default: "Ctrl+Alt+S"
    },
    selectAllShortcut: {
        type: OptionType.STRING,
        description: "Selection: shortcut to select all visible messages",
        default: "Ctrl+A"
    },
    exitShortcut: {
        type: OptionType.STRING,
        description: "Selection: shortcut to exit selection mode",
        default: "Escape"
    },
    highlightStyle: {
        type: OptionType.SELECT,
        description: "Selection: highlight style",
        options: [
            { label: "Background tint", value: "background", default: true },
            { label: "Side bar", value: "bar" },
            { label: "Both", value: "both" }
        ]
    },
    toolbarPosition: {
        type: OptionType.SELECT,
        description: "Selection: toolbar position",
        options: [
            { label: "Bottom (above message box)", value: "bottom", default: true },
            { label: "Top of chat", value: "top" }
        ]
    },
    actionCopyText: { type: OptionType.BOOLEAN, description: "Toolbar: Copy text", default: true },
    actionCopyLinks: { type: OptionType.BOOLEAN, description: "Toolbar: Copy links", default: true },
    actionReact: { type: OptionType.BOOLEAN, description: "Toolbar: React", default: true },
    actionForward: { type: OptionType.BOOLEAN, description: "Toolbar: Forward", default: true },
    actionDelete: { type: OptionType.BOOLEAN, description: "Toolbar: Delete", default: true },
    confirmDelete: {
        type: OptionType.BOOLEAN,
        description: "Ask for confirmation before deleting messages",
        default: true
    },

    // Side features
    cooldownEnabled: {
        type: OptionType.BOOLEAN,
        description: "Cooldown Fixer: queue messages sent during slowmode or rate limits and send them in order",
        default: true
    },
    mediaSizeEnabled: {
        type: OptionType.BOOLEAN,
        description: "Media Size: show file sizes under attachments",
        default: true
    },
    mediaSizeAllFiles: {
        type: OptionType.BOOLEAN,
        description: "Media Size: also show sizes for files Discord already labels (audio, documents, archives)",
        default: false
    },
    longMessagesEnabled: {
        type: OptionType.BOOLEAN,
        description: "Markdown Long Messages: long text uploaded as a file becomes messages.md instead of .txt",
        default: true
    }
});
