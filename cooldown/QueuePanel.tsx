/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import type { IconComponent } from "@utils/types";
import { openModal } from "@utils/modal";
import { ChannelStore, Modal, React, useEffect, useState, UserStore } from "@webpack/common";

import { COOLDOWN_DEFAULTS as CD, settings } from "../settings";
import { plural } from "../utils";
import { queue, QueueItem } from "./queue";

function useQueue() {
    React.useSyncExternalStore(queue.subscribe, queue.getVersion);
    // Re-render every second so countdowns stay current
    const [, tick] = useState(0);
    useEffect(() => {
        const id = setInterval(() => tick(t => t + 1), 1000);
        return () => clearInterval(id);
    }, []);
    return queue.list();
}

function channelLabel(channelId: string) {
    const c = ChannelStore.getChannel(channelId);
    if (!c) return "Unknown channel";
    if (c.name) return `#${c.name}`;
    const names = c.recipients?.map(id => UserStore.getUser(id)?.globalName ?? UserStore.getUser(id)?.username).filter(Boolean);
    return names?.length ? `@${names.join(", ")}` : "Direct message";
}

function statusText(item: QueueItem) {
    if (item.status === "sending") return "Sending…";
    if (item.status === "failed") return `Failed: ${item.error ?? "unknown error"}`;
    if (queue.isPaused()) return "Paused";
    const wait = queue.nextReadyIn(item);
    return wait > 0 ? `Sends in ${Math.ceil(wait / 1000)}s` : "Next up";
}

function Panel({ rootProps }: { rootProps: any; }) {
    const items = useQueue();
    const paused = queue.isPaused();

    return (
        <Modal {...rootProps} size="md" title={`Outgoing queue · ${items.length}`}>
            <div className="vc-msgtools-picker">
                <div className="vc-msgtools-queue-actions">
                    <Button size="small" variant="secondary" onClick={() => (paused ? queue.resume() : queue.pause())}>{paused ? "Resume" : "Pause"}</Button>
                    <Button size="small" variant="dangerSecondary" disabled={!items.length} onClick={() => queue.clear()}>Clear all</Button>
                </div>
                {!items.length && <Paragraph className="vc-msgtools-muted">Nothing is waiting to be sent.</Paragraph>}
                <div className="vc-msgtools-list">
                    {items.map((item, i) => (
                        <div key={item.id} className="vc-msgtools-queue-row" data-status={item.status}>
                            <div className="vc-msgtools-queue-main">
                                <span className="vc-msgtools-muted">{i + 1}. {channelLabel(item.channelId)} · {statusText(item)}{item.restored ? " · restored" : ""}</span>
                                <span className="vc-msgtools-queue-preview">{item.preview}</span>
                            </div>
                            {item.status === "failed" && <Button size="small" variant="secondary" onClick={() => queue.retry(item.id)}>Retry</Button>}
                            {item.status !== "sending" && <Button size="small" variant="dangerSecondary" onClick={() => queue.discard(item.id)}>Discard</Button>}
                        </div>
                    ))}
                </div>
                <Paragraph className="vc-msgtools-muted">
                    Messages are sent in order as soon as slowmode and server rate limits allow. Queued messages with attachments are not kept across restarts.
                </Paragraph>
            </div>
        </Modal>
    );
}

export const openQueuePanel = () => openModal(props => <Panel rootProps={props} />);

export const QueueIcon: IconComponent = ({ height = 20, width = 20, className }) => (
    <svg width={width} height={height} viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
        <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm-1 3v6l4.5 2.7.8-1.3-3.8-2.2V7h-1.5Z" />
    </svg>
);

export const QueueButton: ChatBarButtonFactory = ({ isMainChat }) => {
    React.useSyncExternalStore(queue.subscribe, queue.getVersion);
    const s = settings.use(["cooldownEnabled"]);
    const count = queue.size();

    if (!isMainChat || !s.cooldownEnabled || !CD.showIndicator || !count) return null;

    return (
        <ChatBarButton tooltip={`Outgoing queue (${plural(count, "message")}${queue.isPaused() ? ", paused" : ""})`} onClick={openQueuePanel}>
            <span className="vc-msgtools-queue-button">
                <QueueIcon />
                <span className="vc-msgtools-badge">{count}</span>
            </span>
        </ChatBarButton>
    );
};
