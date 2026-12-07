/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export type AttachmentKind = "image" | "video" | "audio" | "document" | "archive" | "other";

const UNITS = ["B", "KB", "MB", "GB", "TB"];

const ARCHIVE_EXT = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|zst|iso|cab)$/i;
const ARCHIVE_MIME = /zip|rar|7z|tar|gzip|bzip|x-xz|zstd/;
const DOCUMENT_EXT = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|txt|md|csv|epub|log|json)$/i;
const DOCUMENT_MIME = /^text\/|pdf|msword|officedocument|opendocument|rtf|epub/;

// Kinds Discord already labels with a file size in its own attachment UI
export const NATIVELY_SIZED: ReadonlySet<AttachmentKind> = new Set(["audio", "document", "archive", "other"]);

export interface SizeFormatOptions {
    base: 1000 | 1024;
    precision: "auto" | "1" | "2";
}

export function classifyAttachment(a: { filename?: string; content_type?: string; }): AttachmentKind {
    const mime = (a.content_type ?? "").split(";")[0].trim().toLowerCase();
    const name = a.filename ?? "";

    if (mime.startsWith("image/")) return "image";
    if (mime.startsWith("video/")) return "video";
    if (mime.startsWith("audio/")) return "audio";
    if (ARCHIVE_MIME.test(mime) || ARCHIVE_EXT.test(name)) return "archive";
    if (DOCUMENT_MIME.test(mime) || DOCUMENT_EXT.test(name)) return "document";
    return "other";
}

// Returns null unless bytes is a real, positive number from the attachment metadata
export function formatBytes(bytes: unknown, { base, precision }: SizeFormatOptions): string | null {
    if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return null;
    if (bytes < base) return `${Math.round(bytes)} B`;

    const decimals = (value: number) => precision === "auto" ? (value < 10 ? 1 : 0) : Number(precision);
    let unit = Math.min(Math.floor(Math.log(bytes) / Math.log(base)), UNITS.length - 1);
    let value = bytes / base ** unit;
    let text = value.toFixed(decimals(value));

    // Rounding can reach the next unit (e.g. 1023.9 KB -> 1024 KB)
    if (Number(text) >= base && unit < UNITS.length - 1) {
        unit++;
        value = bytes / base ** unit;
        text = value.toFixed(decimals(value));
    }

    return `${text.includes(".") ? text.replace(/\.?0+$/, "") : text} ${UNITS[unit]}`;
}
