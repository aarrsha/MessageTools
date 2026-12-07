/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { copyWithToast } from "@utils/discord";
import { MessageFlags, MessageReferenceType, MessageType } from "@vencord/discord-types/enums";
import type { Channel, Message } from "@vencord/discord-types";
import { AuthenticationStore, ChannelStore, MessageStore, PermissionsBits, PermissionStore, RestAPI } from "@webpack/common";

import { compareSnowflakes, describeError, messageLink, sleep, withRateLimit } from "../utils";
import type { SelectedRef } from "./store";

export type ActionKind = "delete" | "forward" | "react" | "copyText" | "copyLinks";

export interface Skipped {
    message: Message;
    reason: string;
}

export interface Plan {
    eligible: Message[];
    skipped: Skipped[];
}

export interface Report {
    done: number;
    failed: Skipped[];
}

const CONTENT_TYPES = new Set<number>([
    MessageType.DEFAULT,
    MessageType.REPLY,
    MessageType.CHAT_INPUT_COMMAND,
    MessageType.CONTEXT_MENU_COMMAND
]);

const hasFlag = (m: Message, flag: number) => ((m.flags ?? 0) & flag) === flag;

export function resolveMessages(refs: SelectedRef[]) {
    const messages: Message[] = [];
    const missing: SelectedRef[] = [];
    for (const ref of refs) {
        const msg = MessageStore.getMessage(ref.channelId, ref.id);
        if (msg) messages.push(msg);
        else missing.push(ref);
    }
    messages.sort((a, b) => compareSnowflakes(a.id, b.id));
    return { messages, missing };
}

function canDelete(msg: Message, channel: Channel | undefined): string | null {
    if (!channel) return "channel unavailable";
    if (hasFlag(msg, MessageFlags.EPHEMERAL)) return "ephemeral message";
    if (msg.state && msg.state !== "SENT") return "not sent yet";
    if (!CONTENT_TYPES.has(msg.type)) return "system message";
    if (msg.author.id === AuthenticationStore.getId()) return null;
    if (channel.guild_id && PermissionStore.can(PermissionsBits.MANAGE_MESSAGES, channel)) return null;
    return "no permission to delete";
}

function canForward(msg: Message): string | null {
    if (hasFlag(msg, MessageFlags.EPHEMERAL)) return "ephemeral message";
    if (msg.state && msg.state !== "SENT") return "not sent yet";
    if (!CONTENT_TYPES.has(msg.type)) return "system message";
    return null;
}

function canReact(msg: Message, channel: Channel | undefined): string | null {
    if (!channel) return "channel unavailable";
    if (hasFlag(msg, MessageFlags.EPHEMERAL)) return "ephemeral message";
    if (msg.state && msg.state !== "SENT") return "not sent yet";
    if (channel.guild_id && !PermissionStore.can(PermissionsBits.ADD_REACTIONS, channel)) return "no permission to add reactions";
    if (channel.guild_id && !PermissionStore.can(PermissionsBits.READ_MESSAGE_HISTORY, channel)) return "no access to message history";
    return null;
}

export function planFor(kind: ActionKind, refs: SelectedRef[]): Plan & { missing: SelectedRef[]; } {
    const { messages, missing } = resolveMessages(refs);
    const eligible: Message[] = [];
    const skipped: Skipped[] = [];

    for (const message of messages) {
        const channel = ChannelStore.getChannel(message.channel_id);
        const reason =
            kind === "delete" ? canDelete(message, channel) :
                kind === "forward" ? canForward(message) :
                    kind === "react" ? canReact(message, channel) :
                        null;
        if (reason) skipped.push({ message, reason });
        else eligible.push(message);
    }

    return { eligible, skipped, missing };
}

// Runs one request per message, sequentially, honoring server provided rate limit delays
async function runSequential(messages: Message[], task: (m: Message) => Promise<unknown>, gapMs: number, signal?: { cancelled: boolean; }): Promise<Report> {
    const report: Report = { done: 0, failed: [] };
    for (const message of messages) {
        if (signal?.cancelled) {
            report.failed.push({ message, reason: "cancelled" });
            continue;
        }
        try {
            await withRateLimit(() => task(message) as Promise<unknown>);
            report.done++;
        } catch (e) {
            report.failed.push({ message, reason: describeError(e) });
        }
        await sleep(gapMs);
    }
    return report;
}

// Discord only offers bulk-delete to bots, so users' messages are deleted one by one
export const deleteMessages = (messages: Message[]) =>
    runSequential(messages, m => RestAPI.del({ url: `/channels/${m.channel_id}/messages/${m.id}` }), 300);

export const forwardMessages = (messages: Message[], targetChannelId: string) =>
    runSequential(messages, m => RestAPI.post({
        url: `/channels/${targetChannelId}/messages`,
        body: {
            message_reference: {
                type: MessageReferenceType.FORWARD,
                message_id: m.id,
                channel_id: m.channel_id,
                ...(ChannelStore.getChannel(m.channel_id)?.guild_id ? { guild_id: ChannelStore.getChannel(m.channel_id).guild_id } : {})
            },
            flags: 0,
            nonce: String(Date.now() * 4194304 + Math.floor(Math.random() * 4194304))
        }
    }), 600);

export const reactToMessages = (messages: Message[], emoji: { name: string; id?: string | null; }) => {
    const encoded = encodeURIComponent(emoji.id ? `${emoji.name}:${emoji.id}` : emoji.name);
    return runSequential(messages, m => RestAPI.put({
        url: `/channels/${m.channel_id}/messages/${m.id}/reactions/${encoded}/@me`,
        query: { location: "Message Reaction Picker", type: 0 }
    }), 350);
};

export function copyText(messages: Message[]) {
    const text = messages.map(m => {
        const author = (m as any).author?.globalName ?? m.author.username;
        const content = m.content || (m.attachments?.length ? m.attachments.map(a => a.url).join("\n") : "");
        return `${author}: ${content}`;
    }).join("\n");
    return copyWithToast(text, `Copied ${messages.length} message${messages.length === 1 ? "" : "s"}`);
}

export function copyLinks(messages: Message[]) {
    const text = messages.map(m => messageLink(ChannelStore.getChannel(m.channel_id)?.guild_id, m.channel_id, m.id)).join("\n");
    return copyWithToast(text, `Copied ${messages.length} link${messages.length === 1 ? "" : "s"}`);
}
