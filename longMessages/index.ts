/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { settings } from "../settings";

const GENERATED_NAME = /^messages?\.txt$/i;

// Only the file name changes; the content, type and upload flow stay Discord's own
export function longMessageFileName(original: string) {
    return settings.store.longMessagesEnabled ? "messages.md" : original;
}

// Covers the "Upload as file" button, where the name is not a literal in the code we patch:
// the upload object is renamed right before Discord uploads it
export function renameLongMessageUpload(upload: { filename?: string; item?: { file?: { type?: string; }; }; }) {
    try {
        if (!settings.store.longMessagesEnabled || !upload?.filename || !GENERATED_NAME.test(upload.filename)) return;
        const type = upload.item?.file?.type;
        if (type && !type.startsWith("text/")) return;
        upload.filename = "messages.md";
    } catch { /* leave the upload untouched */ }
}
