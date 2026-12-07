/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import definePlugin from "@utils/types";

import { queueFlux, startQueue, stopQueue } from "./cooldown/queue";
import { QueueButton, QueueIcon } from "./cooldown/QueuePanel";
import { longMessageFileName, renameLongMessageUpload } from "./longMessages";
import { withAttachmentSizes } from "./mediaSize";
import { SelectionController } from "./selection";
import { settings } from "./settings";

export default definePlugin({
    name: "MessageTools",
    description: "Select multiple messages to delete, forward, react to or copy them. Also: cooldown queue, attachment sizes, .md long messages",
    tags: ["Chat", "Utility"],
    authors: [{ name: "MessageTools", id: 1114853614024917103n }],

    settings,

    patches: [
        {
            // Base message component: add a class to the message element while it is selected
            find: "Message must not be a thread starter message",
            replacement: {
                match: /\)\("li",\{(.+?),className:/,
                replace: ")(\"li\",{$1,className:$self.getMessageClass(arguments[0].message)+"
            }
        },
        {
            // Media Size: wrap renderAttachments by renaming the original method, so call sites and other plugins' patches stay untouched
            find: /(?<![.\w$])renderAttachments\(\i\)\{/,
            replacement: {
                match: /(?<![.\w$])renderAttachments\((\i)\)\{/,
                replace: "renderAttachments($1){return $self.withAttachmentSizes(this.__vcRenderAttachments($1),$1)}__vcRenderAttachments($1){"
            }
        },
        {
            // Name of the file Discord generates when a message is too long to send
            find: /"messages?\.txt"/,
            replacement: {
                match: /"(messages?\.txt)"/g,
                replace: "$self.longMessageFileName(\"$1\")"
            }
        },
        {
            // "Upload as file" and any other path that hands upload objects to Discord's uploader
            find: "async uploadFiles(",
            replacement: {
                match: /async uploadFiles\((\i)\){/,
                replace: "$&$1.forEach($self.renameLongMessageUpload);"
            }
        }
    ],

    contextMenus: {
        message: SelectionController.contextMenuPatch
    },

    chatBarButton: {
        render: QueueButton,
        icon: QueueIcon
    },

    flux: {
        ...SelectionController.flux,
        ...queueFlux
    },

    getMessageClass: SelectionController.getMessageClass,
    longMessageFileName,
    renameLongMessageUpload,
    withAttachmentSizes,

    start() {
        SelectionController.start();
        startQueue();
    },

    stop() {
        stopQueue();
        SelectionController.stop();
    }
});
