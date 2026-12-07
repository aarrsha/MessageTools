/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { IconComponent } from "@utils/types";

// Rounded checkbox with a tick, drawn to match the 20px glyphs in Discord's context menus
export const SelectIcon: IconComponent = ({ height = 20, width = 20, className }) => (
    <svg viewBox="0 0 20 20" width={width} height={height} className={className} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="14" height="14" rx="3.5" />
        <path d="m6.75 10.25 2.25 2.25 4.25-4.5" />
    </svg>
);
