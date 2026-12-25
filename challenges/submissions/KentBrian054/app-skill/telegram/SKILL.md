---
name: telegram
description: Read and navigate Telegram on Android. Use to open the chat list, search for a chat or contact, open a conversation and read recent messages. Read only. Does not send messages, join groups or delete anything without asking the user first.
keywords: [telegram, chat, message, read, search, contact, channel, group, inbox]
platform: android
app_package: org.telegram.messenger
author: KentBrian054
---

# Telegram (Android): read a conversation

Core workflow: find a chat by name and read its latest messages.

## Steps

1. Launch Telegram (package `org.telegram.messenger`). If a passcode or login screen shows, stop and ask the user to unlock it. Never enter codes or passwords.
2. You land on the chat list. Confirm the bottom bar shows the tabs **Chats**, **Contacts**, **Settings** and **Profile**, with **Chats** selected.
3. Tap the search field labeled **Search Chats** near the top of the chat list. It is a text field, not an icon.
4. Type the chat or contact name. Wait for results to load before tapping.
5. Pick the result under the chats section whose name matches exactly. If several match, ask the user which one.
6. The conversation opens at the newest message. Confirm the header (content-desc starts with the chat name) matches the requested chat. The bottom bar shows a message box, `Attach media` and `Record voice message`. Leave them alone. Read visible messages top to bottom, then scroll up to read older ones.
7. Report sender, text and time for each message. Describe media as "photo", "voice message", "file" and so on without opening it.
8. Go back with the system Back action to leave the chat. Do not leave a draft in the message box.

## Before finishing

- Confirm the chat title matches the requested chat.
- Confirm the message box is empty and nothing was sent.

## Avoid

- Do not tap the message box, attach, microphone or send buttons.
- Do not send, forward, delete, pin or react without asking the user first.
- Do not join links, invite links or channels shown in messages.
- Do not open the Secret Chat or Settings screens unless the user asks.

See NOTES.md for UI traps and safety gates.
