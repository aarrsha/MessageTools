/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { AuthenticationStore, ChannelStore, MessageActions, PermissionsBits, PermissionStore } from "@webpack/common";

import { COOLDOWN_DEFAULTS as CD, settings } from "../settings";
import { describeError, getRetryAfterMs, logger, plural, toast } from "../utils";

export type QueueStatus = "waiting" | "sending" | "failed";
type SendFn = "sendMessage" | "_sendMessage";

export interface QueueItem {
    id: string;
    fn: SendFn;
    args: any[];
    channelId: string;
    preview: string;
    hasAttachments: boolean;
    queuedAt: number;
    attempts: number;
    retryAt: number;
    status: QueueStatus;
    error?: string;
    restored?: boolean;
}

const STORE_KEY = "MessageTools_cooldownQueue";
// Marks calls we replay ourselves, so inner wrapper layers never queue them a second time
const REPLAY = Symbol("MessageTools.replay");

let items: QueueItem[] = [];
let paused = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let version = 0;
let nextId = 1;
const listeners = new Set<() => void>();
const lastSent = new Map<string, number>();
const blockedUntil = new Map<string, number>();
let globalUntil = 0;
const sendTimes = new Map<string, number[]>();
let burstLimit = CD.burstLimit;
const originals: Partial<Record<SendFn, any>> = {};
const wrappers: Partial<Record<SendFn, any>> = {};

function notifyChange() {
    version++;
    listeners.forEach(l => l());
    persist();
}

export const queue = {
    getVersion: () => version,
    subscribe(l: () => void) {
        listeners.add(l);
        return () => void listeners.delete(l);
    },
    list: () => items,
    isPaused: () => paused,
    size: () => items.length,
    nextReadyIn(item: QueueItem) {
        return item.status === "sending" ? 0 : waitFor(item.channelId, item);
    },

    pause() {
        paused = true;
        clearTimeout(timer);
        notifyChange();
    },
    resume() {
        paused = false;
        notifyChange();
        schedule();
    },
    clear() {
        const removable = items.filter(i => i.status !== "sending");
        items = items.filter(i => i.status === "sending");
        notifyChange();
        return removable.length;
    },
    discard(id: string) {
        const item = items.find(i => i.id === id);
        if (!item || item.status === "sending") return;
        items = items.filter(i => i !== item);
        notifyChange();
        schedule();
    },
    retry(id: string) {
        const item = items.find(i => i.id === id);
        if (!item || item.status !== "failed") return;
        item.status = "waiting";
        item.attempts = 0;
        item.error = undefined;
        item.retryAt = 0;
        notifyChange();
        schedule();
    }
};

function slowmodeMs(channelId: string): number {
    const channel = ChannelStore.getChannel(channelId);
    const seconds = channel?.rateLimitPerUser ?? 0;
    if (!seconds) return 0;
    if (channel.guild_id && (
        PermissionStore.can(PermissionsBits.BYPASS_SLOWMODE, channel) ||
        PermissionStore.can(PermissionsBits.MANAGE_MESSAGES, channel) ||
        PermissionStore.can(PermissionsBits.MANAGE_CHANNELS, channel)
    )) return 0;
    return seconds * 1000;
}

// Milliseconds until a message for this channel may be sent, based on slowmode and what the server told us
function waitFor(channelId: string, item?: QueueItem): number {
    const now = Date.now();
    let readyAt = Math.max(blockedUntil.get(channelId) ?? 0, globalUntil, item?.retryAt ?? 0);
    const slow = slowmodeMs(channelId);
    if (slow) readyAt = Math.max(readyAt, (lastSent.get(channelId) ?? 0) + slow);

    // Keep within the per-channel burst budget so the server never has to reject a send
    const recent = (sendTimes.get(channelId) ?? []).filter(t => t > now - CD.burstWindowMs);
    sendTimes.set(channelId, recent);
    if (recent.length >= burstLimit) readyAt = Math.max(readyAt, recent[recent.length - burstLimit] + CD.burstWindowMs);

    return readyAt > now ? readyAt - now + CD.safetyMarginMs : 0;
}

function noteSend(channelId: string) {
    const list = sendTimes.get(channelId) ?? [];
    list.push(Date.now());
    sendTimes.set(channelId, list);
}

function recordRateLimit(channelId: string, source: any) {
    const advertised = Number(source?.headers?.["x-ratelimit-limit"]);
    if (advertised > 0 && source?.status !== 429) burstLimit = Math.max(1, Math.min(CD.burstLimit, advertised));

    const retryAfter = getRetryAfterMs(source);
    if (retryAfter != null) {
        // Rejected even though we were at our budget: the real limit is lower, so be one step stricter
        const inWindow = (sendTimes.get(channelId) ?? []).filter(t => t > Date.now() - CD.burstWindowMs).length;
        if (!source?.body?.global && inWindow >= burstLimit) burstLimit = Math.max(1, burstLimit - 1);
        const until = Date.now() + retryAfter;
        if (source?.body?.global) globalUntil = Math.max(globalUntil, until);
        else blockedUntil.set(channelId, Math.max(blockedUntil.get(channelId) ?? 0, until));
        return;
    }
    const headers = source?.headers ?? {};
    const remaining = Number(headers["x-ratelimit-remaining"]);
    const resetAfter = Number(headers["x-ratelimit-reset-after"]);
    if (remaining === 0 && resetAfter > 0) {
        blockedUntil.set(channelId, Math.max(blockedUntil.get(channelId) ?? 0, Date.now() + resetAfter * 1000));
    }
}

function shouldNotify(level: "queued" | "sent" | "problem") {
    const mode = CD.notifications;
    if (mode === "none") return false;
    if (level === "problem") return true;
    if (mode === "problems") return false;
    return level === "queued" || mode === "all";
}

function previewOf(message: any, options: any) {
    const text = String(message?.content ?? "").replace(/\s+/g, " ").trim();
    const extras = [options?.attachmentsToUpload?.length ? "attachment" : "", options?.stickerIds?.length ? "sticker" : ""].filter(Boolean).join(", ");
    return (text || `(${extras || "empty"})`).slice(0, 120) + (text && extras ? ` [${extras}]` : "");
}

function enqueue(fn: SendFn, args: any[]): Promise<any> {
    const [channelId, message, , options] = args;
    if (items.length >= CD.maxQueueSize) {
        toast(`Message queue is full (${CD.maxQueueSize}). Message was not sent.`, "failure");
        return Promise.reject(new Error("MessageTools: queue full"));
    }

    items.push({
        id: String(nextId++),
        fn,
        args,
        channelId,
        preview: previewOf(message, options),
        hasAttachments: !!options?.attachmentsToUpload?.length,
        queuedAt: Date.now(),
        attempts: 0,
        retryAt: 0,
        status: "waiting"
    });
    notifyChange();

    if (shouldNotify("queued")) {
        const wait = paused ? 0 : Math.max(waitFor(channelId, items[items.length - 1]), 0);
        toast(paused ? `Queued (queue is paused) · ${items.length} waiting` : `Queued, sending in ${Math.ceil(wait / 1000)}s · ${items.length} waiting`);
    }
    schedule();

    // Resolve like a successful send so Discord clears the message box; the queue owns delivery from here
    return Promise.resolve({ ok: true, status: 202, body: null, queued: true });
}

function observe(channelId: string, promise: Promise<any>) {
    Promise.resolve(promise).then(
        res => recordRateLimit(channelId, res),
        err => recordRateLimit(channelId, err)
    ).catch(() => { });
}

function makeWrapper(fn: SendFn) {
    return function (this: any, ...args: any[]) {
        const original = originals[fn];
        const [channelId, message, , options] = args;
        const isReplay = message?.[REPLAY] || options?.[REPLAY];

        if (isReplay || !settings.store.cooldownEnabled || typeof channelId !== "string") {
            return original.apply(this, args);
        }

        const hasQueued = items.some(i => i.channelId === channelId);
        if (!hasQueued && !paused && waitFor(channelId) <= 0) {
            noteSend(channelId);
            const result = original.apply(this, args);
            if (result && typeof result.then === "function") observe(channelId, result);
            return result;
        }

        return enqueue(fn, args);
    };
}

function markReplay(args: any[]) {
    const copy = [...args];
    for (const i of [1, 3]) {
        if (copy[i] && typeof copy[i] === "object") {
            copy[i] = { ...copy[i] };
            Object.defineProperty(copy[i], REPLAY, { value: true, enumerable: true });
        } else if (i === 3) {
            copy[3] = { [REPLAY]: true };
        }
    }
    return copy;
}

async function sendItem(item: QueueItem) {
    item.status = "sending";
    noteSend(item.channelId);
    notifyChange();

    try {
        const result = await originals[item.fn].apply(MessageActions, markReplay(item.args));
        if (result?.ok === false) throw result;

        recordRateLimit(item.channelId, result);
        lastSent.set(item.channelId, Date.now());
        items = items.filter(i => i !== item);
        notifyChange();
        if (shouldNotify("sent")) toast(items.length ? `Sent · ${items.length} still queued` : "Sent", "success");
    } catch (e: any) {
        const retryAfter = getRetryAfterMs(e);
        if (retryAfter != null) {
            recordRateLimit(item.channelId, e);
            item.status = "waiting";
            item.retryAt = Date.now() + retryAfter;
        } else if (!e?.status || e.status >= 500) {
            item.attempts++;
            if (item.attempts >= CD.maxAttempts) {
                fail(item, `${describeError(e)} after ${plural(item.attempts, "attempt")}`);
            } else {
                item.status = "waiting";
                item.retryAt = Date.now() + Math.min(1000 * 2 ** item.attempts, 8000);
            }
        } else {
            fail(item, describeError(e));
        }
        notifyChange();
    }
    schedule();
}

function fail(item: QueueItem, reason: string) {
    item.status = "failed";
    item.error = reason;
    logger.warn("Queued message failed", reason);
    if (shouldNotify("problem")) toast(`A queued message was not sent: ${reason}. Later messages in that channel are held; open the queue to retry or discard.`, "failure");
}

function schedule() {
    clearTimeout(timer);
    if (paused) return;

    let next = Infinity;
    const seen = new Set<string>();
    for (const item of [...items]) {
        // Only the oldest item per channel may go out, which keeps per-channel order
        if (seen.has(item.channelId)) continue;
        seen.add(item.channelId);
        if (item.status !== "waiting") continue;

        const wait = waitFor(item.channelId, item);
        if (wait <= 0) void sendItem(item);
        else next = Math.min(next, wait);
    }
    if (next !== Infinity) timer = setTimeout(schedule, Math.max(next, 25));
}

type Persisted = Pick<QueueItem, "id" | "fn" | "channelId" | "preview" | "queuedAt"> & { args: any[]; };

function persist() {
    if (!CD.persistQueue) return;
    try {
        const data: Persisted[] = items
            .filter(i => !i.hasAttachments && i.status !== "sending")
            .map(i => JSON.parse(JSON.stringify({ id: i.id, fn: i.fn, channelId: i.channelId, preview: i.preview, queuedAt: i.queuedAt, args: i.args })));
        if (data.length) void DataStore.set(STORE_KEY, data).catch(e => logger.error("Failed to persist queue", e));
        else void DataStore.del(STORE_KEY).catch(() => { });
    } catch (e) {
        logger.error("Failed to serialize queue", e);
    }
}

async function restore() {
    if (!CD.persistQueue) return;
    try {
        const saved = await DataStore.get<Persisted[]>(STORE_KEY);
        if (!saved?.length) return;
        const me = AuthenticationStore.getId();
        if (!me) return;
        items.unshift(...saved.map(s => ({
            ...s,
            hasAttachments: false,
            attempts: 0,
            retryAt: 0,
            status: "waiting" as const,
            restored: true
        })));
        paused = true;
        notifyChange();
        toast(`${plural(saved.length, "unsent message")} restored from your last session. Open the queue to resume or clear.`);
    } catch (e) {
        logger.error("Failed to restore queue", e);
    }
}

export const queueFlux = {
    MESSAGE_CREATE({ message, optimistic }: { message: { author?: { id: string; }; channel_id: string; }; optimistic?: boolean; }) {
        if (optimistic || message?.author?.id !== AuthenticationStore.getId()) return;
        lastSent.set(message.channel_id, Date.now());
    }
};

export function startQueue() {
    for (const fn of ["sendMessage", "_sendMessage"] as const) {
        const original = MessageActions[fn];
        if (typeof original !== "function") continue;
        originals[fn] = original;
        wrappers[fn] = MessageActions[fn] = makeWrapper(fn);
    }
    void restore();
}

export function stopQueue() {
    clearTimeout(timer);
    for (const fn of ["sendMessage", "_sendMessage"] as const) {
        if (wrappers[fn] && MessageActions[fn] === wrappers[fn]) MessageActions[fn] = originals[fn];
        delete originals[fn];
        delete wrappers[fn];
    }
    const pending = items.filter(i => i.status !== "sending");
    const lost = pending.filter(i => i.hasAttachments || !CD.persistQueue).length;
    if (CD.persistQueue) persist();
    if (lost) toast(`${plural(lost, "queued message")} could not be kept and ${lost === 1 ? "was" : "were"} discarded because the Cooldown Fixer stopped.`, "failure");
    items = [];
    paused = false;
    sendTimes.clear();
    burstLimit = CD.burstLimit;
    listeners.clear();
}
