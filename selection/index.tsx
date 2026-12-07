/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { addMessageClickListener, removeMessageClickListener } from "@api/MessageEvents";
import { updateMessage } from "@api/MessageUpdater";
import ErrorBoundary from "@components/ErrorBoundary";
import type { Channel, Message } from "@vencord/discord-types";
import { findGroupChildrenByChildId } from "@api/ContextMenu";
import { ChannelStore, createRoot, Menu, MessageStore, SelectedChannelStore } from "@webpack/common";
import type { Root } from "react-dom/client";

import { settings } from "../settings";
import { isEditableTarget, matchesShortcut } from "../shortcuts";
import { plural, toast } from "../utils";
import { ActionKind, copyLinks, copyText, deleteMessages, forwardMessages, planFor, reactToMessages, Report } from "./actions";
import { confirmAction, pickChannel, pickEmoji, showReport } from "./modals";
import { SelectIcon } from "./SelectIcon";
import { selection, SelectedRef } from "./store";
import { SelectionToolbar } from "./Toolbar";

let root: Root | null = null;
let container: HTMLDivElement | null = null;

const INTERACTIVE = 'a, button, [role="button"], video, audio, input, textarea, [class*="reaction"], [class*="embedWrapper"]';

function refOf(message: Message): SelectedRef {
    return { id: message.id, channelId: message.channel_id };
}

function isSelectable(message: Message) {
    return !message.state || message.state === "SENT";
}

function visibleRefs(channelId: string): SelectedRef[] {
    const prefix = `chat-messages-${channelId}-`;
    const refs: SelectedRef[] = [];
    document.querySelectorAll<HTMLElement>(`[id^="${prefix}"]`).forEach(el => {
        const id = el.id.slice(prefix.length);
        const msg = MessageStore.getMessage(channelId, id);
        if (msg && isSelectable(msg)) refs.push({ id, channelId });
    });
    return refs;
}

function selectRange(channelId: string, from: string, to: string) {
    const list: Message[] = (MessageStore.getMessages(channelId) as any)?.toArray?.() ?? [];
    const a = list.findIndex(m => m.id === from);
    const b = list.findIndex(m => m.id === to);
    if (a === -1 || b === -1) return false;
    const [start, end] = a < b ? [a, b] : [b, a];
    selection.add(list.slice(start, end + 1).filter(isSelectable).map(refOf), { id: to, channelId });
    return true;
}

function onMessageClick(message: Message, channel: Channel, event: MouseEvent) {
    try {
        if (!settings.store.selectionEnabled || event.button !== 0 || !isSelectable(message)) return;

        const mod = event.ctrlKey || event.metaKey;
        if (!selection.isActive() && !(mod && settings.store.ctrlClickToStart)) return;
        if (!mod && !event.shiftKey && (event.target as HTMLElement | null)?.closest?.(INTERACTIVE)) return;

        event.preventDefault();
        window.getSelection()?.removeAllRanges();

        const anchor = selection.getAnchor();
        if (event.shiftKey && anchor && anchor.channelId === channel.id && anchor.id !== message.id) {
            if (selectRange(channel.id, anchor.id, message.id)) return;
        }
        selection.toggle(refOf(message));
    } catch (e) {
        console.error("[MessageTools] click handling failed", e);
    }
}

function selectAllVisible() {
    const channelId = SelectedChannelStore.getChannelId();
    if (!channelId) return;
    const refs = visibleRefs(channelId);
    if (!refs.length) return toast("No messages to select", "failure");
    selection.add(refs, refs[refs.length - 1]);
}

function onKeyDown(e: KeyboardEvent) {
    const s = settings.store;
    if (!s.selectionEnabled) return;

    if (matchesShortcut(e, s.toggleModeShortcut)) {
        e.preventDefault();
        selection.isActive() ? selection.exit() : selection.enter();
        return;
    }
    if (!selection.isActive() || selection.isBusy()) return;

    const modalOpen = !!document.querySelector('[role="dialog"], [aria-modal="true"]');
    if (modalOpen) return;

    if (matchesShortcut(e, s.exitShortcut)) {
        e.preventDefault();
        selection.exit();
    } else if (matchesShortcut(e, s.selectAllShortcut) && !isEditableTarget(e.target)) {
        e.preventDefault();
        selectAllVisible();
    }
}

async function runAction(kind: ActionKind) {
    if (selection.isBusy()) return;
    const refs = selection.list();
    if (!refs.length) return;

    const plan = planFor(kind, refs);
    if (plan.missing.length) selection.remove(plan.missing.map(m => m.id));

    const missingNote = plan.missing.length ? ` ${plural(plan.missing.length, "selected message")} no longer available and ${plan.missing.length === 1 ? "was" : "were"} dropped.` : "";

    if (!plan.eligible.length) {
        const reasons = [...new Set(plan.skipped.map(s => s.reason))].join(", ");
        toast(`Nothing to ${kind === "delete" ? "delete" : kind === "forward" ? "forward" : "react to"}${reasons ? `: ${reasons}` : ""}.${missingNote}`, "failure");
        return;
    }

    const n = plan.eligible.length;
    const s = settings.store;

    if (kind === "copyText" || kind === "copyLinks") {
        kind === "copyText" ? copyText(plan.eligible) : copyLinks(plan.eligible);
        return;
    }

    selection.setBusy(true);
    try {
        let report: Report;
        let title: string;

        if (kind === "delete") {
            if (s.confirmDelete) {
                const ok = await confirmAction({
                    header: `Delete ${plural(n, "message")}`,
                    confirmText: `Delete ${n}`,
                    body: `Delete ${plural(n, "message")}? This cannot be undone.`,
                    skipped: plan.skipped
                });
                if (!ok) return;
            }
            title = "Delete";
            report = await deleteMessages(plan.eligible);
        } else if (kind === "forward") {
            const target = await pickChannel();
            if (!target) return;
            title = "Forward";
            report = await forwardMessages(plan.eligible, target.id);
        } else {
            const emoji = await pickEmoji();
            if (!emoji) return;
            title = "React";
            report = await reactToMessages(plan.eligible, emoji);
        }

        const done = new Set(plan.eligible.map(m => m.id));
        report.failed.forEach(f => done.delete(f.message.id));
        if (kind === "delete") selection.remove([...done]);

        const problems = [...plan.skipped, ...report.failed];
        if (!problems.length && !missingNote) {
            toast(`${title}: ${plural(report.done, "message")} done`, "success");
        } else {
            const lines = [`${report.done} of ${refs.length} processed.${missingNote}`];
            for (const p of problems.slice(0, 12)) {
                const author = (p.message as any).author?.globalName ?? p.message.author?.username ?? "unknown";
                lines.push(`Message by ${author}: ${p.reason}`);
            }
            if (problems.length > 12) lines.push(`…and ${problems.length - 12} more.`);
            await showReport(`${title} finished with issues`, lines);
        }
    } catch (e) {
        console.error("[MessageTools] action failed", e);
        toast("Action failed unexpectedly. Check the console.", "failure");
    } finally {
        selection.setBusy(false);
    }
}

export const SelectionController = {
    getMessageClass(message?: Message) {
        try {
            if (!message || !selection.isActive() || !selection.has(message.id)) return "";
            const style = settings.store.highlightStyle;
            return `vc-msgtools-selected vc-msgtools-hl-${style} `;
        } catch {
            return "";
        }
    },

    contextMenuPatch(children: any[], props: { message?: Message; }) {
        const { message } = props;
        if (!settings.store.selectionEnabled || !message || !isSelectable(message)) return;
        const picked = selection.has(message.id);
        const item = (
            <Menu.MenuItem
                id="vc-msgtools-select"
                label={picked ? "Deselect message" : "Select message"}
                icon={SelectIcon}
                leadingAccessory={{ type: "icon", icon: SelectIcon }}
                action={() => selection.toggle(refOf(message))}
            />
        );

        // Right below Forward; if Discord's menu has no Forward entry, fall back to the nearest related entry
        for (const anchorId of ["forward", "reply", "copy-link"]) {
            const group = findGroupChildrenByChildId(anchorId, children as any[]);
            if (!group) continue;
            const index = group.findIndex(c => c?.props?.id === anchorId);
            group.splice(index + 1, 0, item);
            return;
        }
        children.push(<Menu.MenuGroup>{item}</Menu.MenuGroup>);
    },

    flux: {
        CHANNEL_SELECT() {
            if (selection.isActive()) selection.exit();
        },
        MESSAGE_DELETE({ id }: { id: string; }) {
            if (selection.has(id)) selection.remove([id]);
        },
        MESSAGE_DELETE_BULK({ ids }: { ids: string[]; }) {
            selection.remove(ids.filter(id => selection.has(id)));
        }
    },

    start() {
        selection.setRefresher(refs => refs.forEach(r => {
            try {
                if (ChannelStore.getChannel(r.channelId)) updateMessage(r.channelId, r.id);
            } catch { /* message not loaded */ }
        }));
        addMessageClickListener(onMessageClick);
        document.addEventListener("keydown", onKeyDown, true);

        container = document.createElement("div");
        container.className = "vc-msgtools-root";
        document.body.append(container);
        root = createRoot(container);
        root.render(
            <ErrorBoundary noop>
                <SelectionToolbar onAction={runAction} onSelectAll={selectAllVisible} onExit={() => selection.exit()} />
            </ErrorBoundary>
        );
    },

    stop() {
        removeMessageClickListener(onMessageClick);
        document.removeEventListener("keydown", onKeyDown, true);
        selection.exit();
        selection.setRefresher(null);
        root?.unmount();
        root = null;
        container?.remove();
        container = null;
    }
};
