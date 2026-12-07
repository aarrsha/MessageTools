/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Logger } from "@utils/Logger";
import { showToast } from "@webpack/common";

export const logger = new Logger("MessageTools", "#8aadf4");

export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export const compareSnowflakes = (a: string, b: string) => {
    const x = BigInt(a), y = BigInt(b);
    return x < y ? -1 : x > y ? 1 : 0;
};

export const toast = (message: string, type: "message" | "success" | "failure" = "message") =>
    showToast({ text: message, variant: type === "success" ? "success" : type === "failure" ? "critical" : "default" });

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function getRetryAfterMs(e: any): number | null {
    const seconds = e?.body?.retry_after ?? Number(e?.headers?.["retry-after"] ?? e?.headers?.["Retry-After"]);
    if (e?.status !== 429 && !(seconds > 0)) return null;
    return Math.ceil((seconds > 0 ? seconds : 1) * 1000);
}

export function describeError(e: any): string {
    if (e?.status === 403) return "missing permissions";
    if (e?.status === 404) return "not found";
    return e?.body?.message ?? e?.message ?? (e?.status ? `HTTP ${e.status}` : "unknown error");
}

// Retries only when the server asked us to wait (429), using the server provided delay
export async function withRateLimit<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
    for (let attempt = 0; ; attempt++) {
        try {
            return await fn();
        } catch (e) {
            const wait = getRetryAfterMs(e);
            if (wait == null || attempt >= retries) throw e;
            await sleep(wait);
        }
    }
}

export const messageLink = (guildId: string | null | undefined, channelId: string, messageId: string) =>
    `https://discord.com/channels/${guildId ?? "@me"}/${channelId}/${messageId}`;
