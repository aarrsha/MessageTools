/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import ErrorBoundary from "@components/ErrorBoundary";
import type { Message, MessageAttachment } from "@vencord/discord-types";

import { settings } from "../settings";
import { classifyAttachment, formatBytes, NATIVELY_SIZED } from "./format";

const SizeList = ErrorBoundary.wrap(({ attachments }: { attachments: MessageAttachment[]; }) => {
    const { mediaSizeAllFiles } = settings.use(["mediaSizeAllFiles"]);

    const entries: { id: string; name: string; size: string; }[] = [];
    for (const a of attachments) {
        // Discord already labels these kinds with a size
        if (!mediaSizeAllFiles && NATIVELY_SIZED.has(classifyAttachment(a))) continue;
        const size = formatBytes(a.size, { base: 1024, precision: "auto" });
        if (size) entries.push({ id: a.id, name: a.filename, size });
    }
    if (!entries.length) return null;

    const showNames = attachments.length > 1;

    return (
        <div className="vc-msgtools-sizes">
            {entries.map(e => (
                <span key={e.id} className="vc-msgtools-size" title={showNames ? undefined : e.name}>
                    {showNames ? `${e.name} · ${e.size}` : e.size}
                </span>
            ))}
        </div>
    );
}, { noop: true });

// Wraps the result of Discord's renderAttachments so every attachment layout is covered without touching the media components
export function withAttachmentSizes(original: any, message?: Message) {
    try {
        if (original == null || !settings.store.mediaSizeEnabled || !message?.attachments?.length) return original;
        return <>{original}<SizeList attachments={message.attachments} /></>;
    } catch {
        return original;
    }
}
