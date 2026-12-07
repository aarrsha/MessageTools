/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ConfirmModal } from "@components/ConfirmModal";
import { Paragraph } from "@components/Paragraph";
import type { Channel, Emoji } from "@vencord/discord-types";
import { ChannelStore, EmojiStore, GuildChannelStore, GuildStore, Modal, PermissionsBits, PermissionStore, React, SelectedGuildStore, TextInput, UserStore, useMemo, useState } from "@webpack/common";
import { openModal } from "@utils/modal";

import type { Skipped } from "./actions";

export interface ConfirmOptions {
    header: string;
    confirmText: string;
    body: string;
    skipped?: Skipped[];
    variant?: "critical" | "primary";
}

function skippedSummary(skipped: Skipped[]) {
    const byReason = new Map<string, number>();
    skipped.forEach(s => byReason.set(s.reason, (byReason.get(s.reason) ?? 0) + 1));
    return [...byReason].map(([reason, n]) => `${n} × ${reason}`).join(", ");
}

export function confirmAction({ header, confirmText, body, skipped = [], variant = "critical" }: ConfirmOptions) {
    return new Promise<boolean>(resolve => {
        let confirmed = false;
        openModal(props => (
            <ConfirmModal
                {...props}
                title={header}
                confirmText={confirmText}
                cancelText="Cancel"
                variant={variant}
                onConfirm={() => { confirmed = true; }}
                onCloseCallback={() => resolve(confirmed)}
            >
                <Paragraph>{body}</Paragraph>
                {skipped.length > 0 && (
                    <Paragraph className="vc-msgtools-modal-note">
                        {skipped.length} selected {skipped.length === 1 ? "message" : "messages"} will be skipped: {skippedSummary(skipped)}.
                    </Paragraph>
                )}
            </ConfirmModal>
        ));
    });
}

export function showReport(header: string, lines: string[]) {
    return new Promise<void>(resolve => {
        openModal(props => (
            <ConfirmModal
                {...props}
                title={header}
                confirmText="Close"
                variant="primary"
                onCloseCallback={() => resolve()}
            >
                {lines.map((l, i) => <Paragraph key={i}>{l}</Paragraph>)}
            </ConfirmModal>
        ));
    });
}

interface Target {
    channel: Channel;
    label: string;
    group: string;
}

function collectTargets(): Target[] {
    const targets: Target[] = [];

    for (const channel of ChannelStore.getSortedPrivateChannels()) {
        const label = channel.name || channel.recipients.map(id => UserStore.getUser(id)?.globalName ?? UserStore.getUser(id)?.username).filter(Boolean).join(", ");
        if (label) targets.push({ channel, label, group: "Direct messages" });
    }

    for (const guild of GuildStore.getGuildsArray()) {
        for (const { channel } of GuildChannelStore.getSelectableChannels(guild.id) as any[]) {
            if (!channel || channel.isGuildVocal?.() || channel.isForumLikeChannel?.()) continue;
            if (!PermissionStore.can(PermissionsBits.SEND_MESSAGES, channel)) continue;
            targets.push({ channel, label: `#${channel.name}`, group: guild.name });
        }
    }

    return targets;
}

function ChannelPicker({ rootProps, onPick }: { rootProps: any; onPick(c: Channel | null): void; }) {
    const [query, setQuery] = useState("");
    const targets = useMemo(collectTargets, []);
    const q = query.trim().toLowerCase();
    const results = (q ? targets.filter(t => t.label.toLowerCase().includes(q) || t.group.toLowerCase().includes(q)) : targets).slice(0, 60);

    return (
        <Modal {...rootProps} size="sm" title="Forward to…">
            <div className="vc-msgtools-picker">
                <TextInput autoFocus value={query} onChange={setQuery} placeholder="Search channels and conversations" />
                <div className="vc-msgtools-list" role="listbox">
                    {results.map(t => (
                        <button
                            key={t.channel.id}
                            className="vc-msgtools-row"
                            role="option"
                            onClick={() => { onPick(t.channel); rootProps.onClose(); }}
                        >
                            <span>{t.label}</span>
                            <span className="vc-msgtools-muted">{t.group}</span>
                        </button>
                    ))}
                    {!results.length && <Paragraph className="vc-msgtools-muted">No matching channels you can send messages in.</Paragraph>}
                </div>
            </div>
        </Modal>
    );
}

export function pickChannel() {
    return new Promise<Channel | null>(resolve => {
        let picked: Channel | null = null;
        openModal(props => (
            <ChannelPicker rootProps={{ ...props, onClose: props.onClose }} onPick={c => { picked = c; }} />
        ), { onCloseCallback: () => resolve(picked) });
    });
}

export interface PickedEmoji {
    name: string;
    id?: string | null;
    display: string;
}

const toPicked = (e: Emoji): PickedEmoji =>
    e.type === 1 ? { name: e.name, id: e.id, display: e.name } : { name: e.surrogates, display: e.surrogates };

function EmojiPicker({ rootProps, onPick }: { rootProps: any; onPick(e: PickedEmoji): void; }) {
    const [query, setQuery] = useState("");
    const context = useMemo(() => EmojiStore.getDisambiguatedEmojiContext(SelectedGuildStore.getGuildId()), []);
    const all = context.disambiguatedEmoji;
    const frequent = (context.frequentlyUsedReactionEmojis ?? []).slice(0, 16);
    const q = query.trim().toLowerCase().replace(/:/g, "");

    const results = q
        ? all.filter(e => (e.type === 1 ? e.name : e.allNamesString ?? e.uniqueName).toLowerCase().includes(q)).slice(0, 160)
        : [...frequent, ...all.filter(e => e.type === 0)].slice(0, 160);

    return (
        <Modal {...rootProps} size="sm" title="React with…">
            <div className="vc-msgtools-picker">
                <TextInput autoFocus value={query} onChange={setQuery} placeholder="Search emoji" />
                <div className="vc-msgtools-emoji-grid">
                    {results.map((e, i) => {
                        const picked = toPicked(e);
                        return (
                            <button
                                key={`${picked.id ?? picked.name}-${i}`}
                                className="vc-msgtools-emoji"
                                title={e.type === 1 ? `:${e.name}:` : e.uniqueName}
                                onClick={() => { onPick(picked); rootProps.onClose(); }}
                            >
                                {e.type === 1
                                    ? <img src={`https://cdn.discordapp.com/emojis/${e.id}.${e.animated ? "gif" : "webp"}?size=32`} alt={e.name} width={24} height={24} />
                                    : e.surrogates}
                            </button>
                        );
                    })}
                </div>
                {!results.length && <Paragraph className="vc-msgtools-muted">No emoji found.</Paragraph>}
            </div>
        </Modal>
    );
}

export function pickEmoji() {
    return new Promise<PickedEmoji | null>(resolve => {
        let picked: PickedEmoji | null = null;
        openModal(props => (
            <EmojiPicker rootProps={{ ...props, onClose: props.onClose }} onPick={e => { picked = e; }} />
        ), { onCloseCallback: () => resolve(picked) });
    });
}

void React;
