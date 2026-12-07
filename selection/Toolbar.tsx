/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { classNameFactory } from "@api/Styles";
import { useLayoutEffect, useState } from "@webpack/common";

import { settings } from "../settings";
import type { ActionKind } from "./actions";
import { selection, useSelection } from "./store";

const cl = classNameFactory("vc-msgtools-");

interface Props {
    onAction(kind: ActionKind): void;
    onSelectAll(): void;
    onExit(): void;
}

function useAnchorRect() {
    const [rect, setRect] = useState<{ left: number; bottom: number; top: number; }>();

    useLayoutEffect(() => {
        const measure = () => {
            const chat = document.querySelector<HTMLElement>('[class*="chatContent"]');
            const form = document.querySelector<HTMLElement>('form[class*="form"]');
            if (!chat) return setRect(undefined);
            const c = chat.getBoundingClientRect();
            const f = form?.getBoundingClientRect();
            setRect({
                left: c.left + c.width / 2,
                top: c.top + 56,
                bottom: window.innerHeight - (f?.top ?? window.innerHeight - 80) + 8
            });
        };
        measure();
        window.addEventListener("resize", measure);
        const interval = setInterval(measure, 1000);
        return () => {
            window.removeEventListener("resize", measure);
            clearInterval(interval);
        };
    }, []);

    return rect;
}

export function SelectionToolbar({ onAction, onSelectAll, onExit }: Props) {
    const { active, count, busy } = useSelection();
    const s = settings.use([
        "selectionEnabled", "toolbarPosition", "actionCopyText", "actionCopyLinks", "actionReact", "actionForward", "actionDelete"
    ]);
    const rect = useAnchorRect();

    if (!active || !s.selectionEnabled) return null;

    const top = s.toolbarPosition === "top";
    const style = {
        left: rect?.left ?? "50%",
        ...(top ? { top: rect?.top ?? 64 } : { bottom: rect?.bottom ?? 96 })
    };
    const disabled = busy || count === 0;

    return (
        <div className={cl("toolbar")} style={style} role="toolbar" aria-label="Message selection">
            <span className={cl("count")} aria-live="polite">
                {busy ? "Working…" : count === 0 ? "Select messages" : `${count} selected`}
            </span>
            <span className={cl("sep")} />
            {s.actionCopyText && <button className={cl("btn")} disabled={disabled} onClick={() => onAction("copyText")}>Copy</button>}
            {s.actionCopyLinks && <button className={cl("btn")} disabled={disabled} onClick={() => onAction("copyLinks")}>Links</button>}
            {s.actionReact && <button className={cl("btn")} disabled={disabled} onClick={() => onAction("react")}>React</button>}
            {s.actionForward && <button className={cl("btn")} disabled={disabled} onClick={() => onAction("forward")}>Forward</button>}
            {s.actionDelete && <button className={cl("btn", "danger")} disabled={disabled} onClick={() => onAction("delete")}>Delete</button>}
            <span className={cl("sep")} />
            <button className={cl("btn")} disabled={busy} onClick={onSelectAll} title={`Select all visible (${settings.store.selectAllShortcut || "no shortcut"})`}>All</button>
            <button className={cl("btn")} disabled={busy || count === 0} onClick={() => selection.clear()}>Clear</button>
            <button className={cl("btn")} onClick={onExit} title={`Exit (${settings.store.exitShortcut || "no shortcut"})`}>Done</button>
        </div>
    );
}
