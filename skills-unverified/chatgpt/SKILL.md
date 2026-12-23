---
name: chatgpt
description: Use when interacting with the ChatGPT Android app (com.openai.chatgpt) to start new or temporary chats, submit text prompts, attach files or images, switch conversation modes, or read assistant replies.
keywords: [chatgpt, openai, ai assistant, chat, prompt, voice, temporary chat]
platform: android
app_package: com.openai.chatgpt
author: rajveersciai-web
---

# ChatGPT (Android)

## Launch and Address Rules
- Open the app using the root address `app://chatgpt` (`com.openai.chatgpt`).
- Do not append `/home` to the address (`app://chatgpt/home`), as ChatGPT has no tab or control labeled `Home` and path resolution fails after scrolling.

## Main Composer Layout
- Top bar:
  - Left: `Navigation menu` (opens chat history sidebar and model or workspace controls).
  - Right: `Temporary chat` toggle (starts a session that stays out of chat history unless saved; OpenAI's Temporary Chat FAQ notes a copy may be kept for up to 30 days for safety) and `Start a voice chat`.
- Center quick-action chips (shown on an empty chat):
  - `Create an image or sticker`, `Write or edit`, and `Start a voice conversation`.
- Bottom composer bar:
  - Left: `Attachment` button (`+` / paperclip) for uploading photos, camera captures, or files.
  - Center: `Ask ChatGPT` / `Message` text input field.
  - Right: `Dictation` microphone button and `Start a voice chat` waveform button when the input field is empty.

## Core Workflows

### 1. Send a Text Prompt
1. Confirm with the user before sending a prompt unless the user has already authorized that specific action.
2. Tap the `Ask ChatGPT` (`Message`) input field at the bottom of the screen.
3. Enter the prompt text.
4. Wait for the right-side waveform icon (`Start a voice chat`) to transition into the upward-arrow `Send` button once non-empty text is present.
5. Tap `Send` and wait for streaming generation to finish (`Stop` button reverts back to `Start a voice chat` and `Dictation`).
6. Read the assistant response directly below the user prompt bubble.

### 2. Start a New or Temporary Chat
- For a standard new chat: open `Navigation menu` at the top left and tap `New chat`.
- For a temporary session: tap `Temporary chat` at the top right before entering a prompt (`stays out of chat history unless saved`).

### 3. Attach Files or Images
1. Confirm with the user before attaching a photo or file unless the user has already authorized that specific action.
2. Tap `Attachment` to the left of the `Ask ChatGPT` input box.
3. Choose camera, photos, or files from the attachment sheet, verify the attachment preview chip appears above the input field, then enter the accompanying prompt and tap `Send`.

## Guardrails and Edge Cases
- Authorization before action: Always ask the user before sending a prompt, attaching a photo or file, sharing chat links publicly, or deleting chat history unless that specific action was already authorized.
- Voice button trap: Never tap the right-side composer button while the input box is empty unless voice mode is explicitly requested, because it launches full-screen voice chat instead of submitting text.
- Streaming completion: Do not read the final answer while the `Stop` generation button is still visible; wait until streaming completes.

