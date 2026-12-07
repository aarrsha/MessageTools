# MessageTools

Select several messages at once and act on them together. A few small quality-of-life features ride along, with sensible built-in defaults.

## Message Selection (main feature)

- **Start:** Ctrl/Cmd+click a message, use "Select message" in a message's context menu, or press `Ctrl+Alt+S`.
- **Select:** click toggles a message, Shift+click selects a range, `Ctrl+A` selects everything visible.
- **Exit:** `Esc` or the Done button.
- **Toolbar actions:** Copy text, Copy links, React, Forward, Delete.
  - Delete only touches messages you may delete, asks for confirmation (with the count) and lists anything skipped or failed. Discord's bulk-delete endpoint is bot-only, so messages are deleted one by one.
  - Forward uses Discord's native forward, in chronological order.
  - React opens a small emoji picker and reacts on every eligible message.
- Selection is cleared when you switch channels.

### Settings
Shortcuts, highlight style, toolbar position (bottom/top), which toolbar actions are shown, and whether deletes ask for confirmation.

## Side features (on/off only)

| Feature | What it does | Setting |
| --- | --- | --- |
| **Cooldown Fixer** | If a message can't go out yet (slowmode, a server rate limit), it is queued and sent in order the moment it's allowed. Nothing is queued when no cooldown applies. A queue button appears next to the message box to pause, resume, clear, retry or discard. Failed messages block later ones in that channel until you decide. Text-only queued messages survive a restart but come back paused. | on/off |
| **Media Size** | Shows the real size (from Discord's attachment data) under attachments that Discord doesn't label, i.e. images and videos. Nothing is shown if the size is unknown. | on/off, plus "also show for audio/documents/archives" (off) |
| **Markdown Long Messages** | Long text that Discord turns into a file, automatically or via "Upload as file", is named `messages.md` instead of `.txt`. Content is unchanged. | on/off |

Built-in defaults: 100 ms safety margin, 50 queued messages max, 3 attempts after network errors, binary units (KB = 1024 B), one decimal below 10 (`3.2 MB`, `450 MB`).

## Install

Copy this folder to `src/userplugins/messageTools`, then `pnpm build --dev` and inject.

## Known limits

- Slowmode: Discord's own input may block sending before the queue sees the message.
- Media Size sits below the attachments (one line per message, with file names when there are several) rather than on each media item.
- With "Upload as file", the preview may still say `.txt`; the file is renamed when it is sent. A file you attach yourself that is literally named `message.txt` is renamed too.
- Forwarded messages' attachments are not covered by Media Size.
