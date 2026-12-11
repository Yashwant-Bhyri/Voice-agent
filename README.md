# Fair Interpreter · 招聘会口译

[Open two phones](https://fair-voice-bridge.pages.dev/#talk) · [Direct Worker](https://fair-interpreter.123040005.workers.dev/#talk) · [GitHub Pages](https://yashwant-bhyri.github.io/Voice-agent/?v=4#talk) · [Offline phrases](docs/mandarin-phrase-card.pdf)

Use an up-to-date Safari or Chrome with the screen awake. The separate practice screen uses fixed examples.

1. The English speaker opens **Two phones**, chooses an engine and taps **Create room**.
2. The Mandarin speaker scans the QR in the phone camera and taps **加入房间**. Alternatively, open the same page and enter the 20-character invitation. The first guest claims the seat. Invitations expire after three minutes.
3. Both choose headphones only if each has a headset, consent and tap **Connect / 连接**. Allow microphone access when prompted. Speak in short sentences and pause. In speaker mode, the microphone pauses during translated playback to reduce feedback.
4. **End / 结束** closes both streams. Rooms end after 10 minutes. If a device loses connection, start a fresh room. Confirm names and numbers with the speaker.

**Check both directions** sends two distinct artificial audio frames through separate WebSockets and verifies their contents. It never records, calls a model or plays sound. It only tests the connection on the device running the check.

## Engines

- **Cloudflare AI** uses automatic phrase detection, Whisper Large v3 Turbo, Qwen3.8 27B (M2M100 backup) and the receiving browser's speech synthesis. Enable system voices in English and Mandarin. Some browsers require a tap for playback. Captions and typing work even without a voice. Choose Keyboard only on either phone to avoid microphone access. The app caps this shared public fallback at 240 attempts per UTC day. Other Workers share the account allowance. Keep the Free plan to avoid overages.
- **Qwen Omni Flash Realtime** uses two continuous streams with automatic turn detection and a translation instruction. A generative model may answer instead of translating.
- **Qwen LiveTranslate** uses Alibaba's dedicated streaming translation protocol. Both Qwen modes use Beijing, 16 kHz microphone audio, 24 kHz playback and fixed voices. Only the other participant receives translated sound. Both see captions. Alibaba usage can incur charges. The two modes share a cap of 12 paired sessions per UTC day, each with two upstream connections.

### Enabling Qwen

In the fair-interpreter Worker, open Settings → Variables and Secrets. Save each of these as a **Secret** and deploy together. Keep the first two outside the app and GitHub.

| Name | Value |
| --- | --- |
| DASHSCOPE_WORKSPACE_ID | Mainland China (Beijing) Model Studio workspace ID |
| DASHSCOPE_API_KEY | Key for that workspace with the chosen model enabled |
| FAIR_ACCESS_CODE | Separate random host password, 24–128 characters from letters, digits, underscore or hyphen. Generate with a password manager or openssl rand -hex 24. |

Reload the page. Select Qwen and enter only the host password. The public /rt/health endpoint reports configuration presence. A real two-person conversation is required to verify permissions, billing and live latency.

## Deployment and privacy

The main branch serves docs/ as Worker assets and GitHub Pages. Cloudflare Builds runs `node --test test/*.test.mjs` before `npx wrangler deploy`. Use Node 22 or later. The production URL is set in docs/index.html and the Pages origin in worker.mjs. Use a separate test account for remote development. AI bindings can call real models during development.

The Durable Object keeps rooms and short audio buffers in memory. Only daily usage counters go into SQLite. Deployments or restarts can interrupt active rooms. This is a small event service, limited to 12 rooms, including at most five per mode. Anyone with access to the public site can consume the limited fallback quota. The guest link is bearer access. Share it privately. Room tokens are sent inside TLS connections and never put into invite links. Transport is encrypted, but the relay and selected providers process content. Device speech services may process translated text. Download the phrase card before travel. Test both mobile networks at the venue.

**Test AI with sample speech** streams a fixed synthetic voice through the Cloudflare translator and shows the transcript and Mandarin result. It uses the same quota as a conversation. No microphone is opened. The pages.dev address serves the same assets and uses a service binding to the production Worker. Both addresses reach the same rooms.
