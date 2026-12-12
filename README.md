# Fair Interpreter · 招聘会口译

[Open two phones](https://fair-voice-bridge.pages.dev/#talk) · [Direct Worker](https://fair-interpreter.123040005.workers.dev/#talk) · [GitHub Pages](https://yashwant-bhyri.github.io/Voice-agent/?v=21#talk) · [Offline phrases](docs/mandarin-phrase-card.pdf)

Use an up-to-date Safari or Chrome with the screen awake. The separate practice screen uses fixed examples.

1. The English speaker selects **Host**, chooses an interpreter in the meeting lobby and taps **New meeting**.
2. The Mandarin speaker scans the QR in the phone camera and taps **加入会议**. Alternatively, open the same page, select **Join** and enter the 20-character invitation. The first guest claims the seat. Invitations expire after three minutes.
3. Both use earbuds for Full duplex (the default on Omni), consent and tap **Connect / 连接**. Allow microphone access when prompted. Speak in short sentences and pause. With Full duplex on you can interrupt while hearing the other voice. Incoming Qwen audio gets softer during local speech. If either phone echoes, turn Full duplex off before connecting to pause its microphone during playback.
4. **Leave / 离开** closes both streams. Live rooms have no fixed timer. End the meeting explicitly to stop billable streaming. Provider errors, quota exhaustion, disconnects and restarts can still interrupt calls. If the connection drops, stay on the same page. Both phones pause forwarding while the affected phone retries the two relay routes for up to 60 seconds. Repeat anything missed once connected. Start a fresh room if the room expired. Confirm names and numbers with the speaker.

If another app interrupts sound, return to this tab and tap **Resume audio · 恢复音频** on the affected phone. Text and captions remain available while connected. Repeat anything missed. If audio is still blocked, finish the other call and tap again. Closing the tab, losing the microphone track or losing the connection may require a new room.

**Audio connection** shows the route, microphone frames sent and audio queued for playback. Counts do not confirm what the other person heard. Phone reconnection reuses the same seat without requesting another microphone or starting a new model session. Audio and messages sent during a network failure can be lost. Provider sessions may remain billable during recovery.

### In-meeting messages

Open your private setup link once to load Parts 1–3. The link carries only your introduction in its fragment. Anyone with it can read the words. Keep the link private. The app removes the fragment and remembers your introduction on this browser and site. A previously saved profile takes priority. Use **My introduction & résumés** to remove a local copy or optionally add PDFs. The separate notebook PDF is unaffected.

To use the introduction on other devices, enter your host code and choose **Save Parts 1–3 for future host sign-ins**. This optional action saves only the bilingual text to the meeting service. A successful Qwen room creation or connection check loads the saved parts automatically on a new browser. Anyone with your host code can access that text. Use **Delete synced copy** to clear the server copy. Remove saved local copies separately.

Before connecting, tap a numbered part to preview or copy it. During the meeting, tap **Send Part 1**, **Send Part 2** or **Send Part 3** under the participant tiles to send that message immediately. This preserves the draft in the composer. The guest sees Mandarin first and can expand the English text. A checkmark confirms that the guest app added the message to the conversation. It cannot tell whether the recipient read it. Sending the same part again requires confirmation. Contact prompts still open editable drafts. Each send is one message, including both languages when provided. Typed messages are displayed verbatim and silently. Cloudflare mode also offers **Translate & send** for short text up to 300 characters. Both participants must opt in to save finalized captions and messages in the host’s notebook. The live view shows the latest 40 rows. Open **Review meeting summary → Full transcript** after leaving. Ask permission before recording contact details.

**Check both directions** verifies 150 numbered synthetic audio frames each way through separate WebSockets. Each side sends 125 frames together to simulate delayed delivery, then 25 at normal speed. The check verifies the contents, order and destination. It never records, calls a model or plays sound. It only tests the connection on the device running the check.

If a Qwen voice stream drops, the app tries to restore that direction automatically, up to twice per direction during the meeting. Pause when your microphone is affected. The other person can still speak if their connection is healthy. Repeat the interrupted sentence after the recovery notice. No speech is replayed and the new Qwen stream starts with fresh context. Replacement connections may incur provider charges. The room timer and the daily paired-meeting count stay unchanged.

## Engines

- **Cloudflare AI** uses automatic phrase detection, Whisper Large v3 Turbo, Qwen3.8 27B (M2M100 backup) and the receiving browser's speech synthesis. Enable system voices in English and Mandarin. Some browsers require a tap for playback. Captions and typing work even without a voice. Choose Keyboard only on either phone to avoid microphone access. The app caps this shared public fallback at 240 attempts per UTC day. Other Workers share the account allowance. Keep the Free plan to avoid overages.
- **Qwen Omni Flash Realtime** uses two continuous streams with semantic turn detection and professional interpreter instructions tailored to each direction. A generative model may answer instead of translating.
- **Qwen LiveTranslate** uses Alibaba's dedicated streaming translation protocol. Both Qwen modes use Beijing, 16 kHz microphone audio, 24 kHz playback and fixed voices. Only the other participant receives translated sound. Both see captions. Alibaba usage can incur charges. The two modes share a cap of 12 paired sessions per UTC day, each with two upstream connections.

### Enabling Qwen

In the fair-interpreter Worker, open Settings → Runtime variables and secrets → Production. Save each of these as a **Secret** and deploy together. Keep the API key outside the app and GitHub.

| Name | Value |
| --- | --- |
| DASHSCOPE_WORKSPACE_ID | First label of your Beijing Model Studio API Host, including the exact ws- or llm- prefix |
| DASHSCOPE_API_KEY | Key for that workspace with the chosen model enabled |
| FAIR_ACCESS_CODE | Separate random host code of at least 8 characters (8–128 printable ASCII characters without spaces). Never share this with attendees. |

Choose Qwen 3.8 Omni Flash Realtime and click Check again, or reload. The lobby defaults to Omni once configured. The public /rt/health endpoint reports format and presence flags only. Enter only FAIR_ACCESS_CODE in the host field. Keep it private and separate from the 20-character guest invitation.

Open Audio & connection tests → Test both Qwen voices to send generated speech through a billable session without turning on the mic. This test feeds the generated Mandarin response back through the English path once. Both directions must provide final captions and non-silent audio, which you can listen to locally. Verify the translation and try both phones to check playback, latency and mic quality.

During a meeting the participant tiles indicate voice activity from mic frames. Mute switches off input, Speaker silences local playback, Captions toggles the transcript and Leave ends the room. No video or original voice is sent to the other participant.

## Deployment and privacy

The main branch serves docs/ as Worker assets and GitHub Pages. Cloudflare Builds runs `node --test test/*.test.mjs` before `npx wrangler deploy`. Use Node 22 or later. The production URL is set in docs/index.html and the Pages origin in worker.mjs. Use a separate test account for remote development. AI bindings can call real models during development.

The Durable Object keeps rooms and short audio buffers in memory. SQLite holds daily usage counts and the host failure count and expiry. Five wrong host codes trigger a shared ten-minute cooldown on new Alibaba rooms. Existing rooms and Cloudflare AI stay available. Deployments or restarts can interrupt active rooms. This is a small event service, limited to 12 rooms, including at most five per mode. Anyone with access to the public site can consume the limited fallback quota. The guest link is bearer access. Share it privately. Room tokens are sent inside TLS connections and never put into invite links. Transport is encrypted, but the relay and selected providers process content. Device speech services may process translated text. Download the phrase card before travel. Test both mobile networks at the venue.

**Test sample speech** streams a fixed synthetic voice through the Cloudflare translator and shows the transcript and Mandarin result. It uses the same quota as a conversation. No microphone is opened. The pages.dev address serves the same assets and uses a service binding to the production Worker. Both addresses reach the same rooms.

## Meeting notebook

Notes, summaries & résumé stores a PDF, consented transcripts and optional contact details locally in IndexedDB. Use the same browser profile, device and site address for each visit. Anyone with access to that profile can view saved records. Removing site data, using private browsing or losing the device may erase them. Use Delete meeting or Remove résumé to delete individual items. Each call starts with retention off. Only if both opt in does the host app store finalized captions as they arrive. No raw mic audio is saved. A participant could still independently copy visible captions.

Enter confirmed discussion points to make an editable follow-up draft. The app does not automatically send email, WeChat messages, or your résumé. The four-second microphone check uses a temporary local clip until the test panel is closed.

## Meeting Buddy

In the host lobby, enter the private host code and choose **Check Qwen connection** first. To verify the deployed workspace as well, use **Audio & connection tests** → **Compare & check Qwen** with the Beijing Base URL. Only its workspace label is compared after host authentication. It never selects the destination. A mismatch stops before contacting Alibaba. The check opens one provider socket, configures the selected model and closes after confirmation, without sending audio. The check has a separate cap of 12 per UTC day. Provider terms apply. Only the billable two-way sample checks synthesized audio. Neither check enables the microphone.

The bell controls local arrival and departure tones. They play when the other phone connects and when the joined session ends. In a call the host can use **Notes** to write private notes even without retaining captions. Both people must agree to save captions for automatic highlights. The notebook selects speaker quotes and possible follow-up items locally, without sending the transcript to another model. Review wording against the full transcript. Only confirmed points enter the draft. Save edited summaries with **Save notes**.

When a Beijing API Host is supplied, the host check and New meeting both compare it with the Worker configuration. A mismatch stops before opening a room. The value is cleared on successful room creation. Only the Worker selects the upstream URL. A matching host confirms the workspace setting alone. Key access, model access and audio remain separate checks.
