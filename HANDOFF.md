# Fair Interpreter handoff · 2026-12-12

[Open the meeting lobby](https://fair-voice-bridge.pages.dev/?v=9#talk) · [Read configuration flags](https://fair-voice-bridge.pages.dev/rt/health)

At commit 2fc4db9, production returned true for cloud, qwen, workspace, key and host. The lobby selected Qwen 3.8 Omni Flash Realtime. These flags only verify presence and format. Keep the three secrets on the production fair-interpreter Worker. The host enters only FAIR_ACCESS_CODE. The guest scans the invitation. Never paste credentials into source control, chat, or a URL.

## Continue here

The host code minimum is **8 characters**. An 8-digit PIN or a mix of letters and digits works. Existing longer passwords remain valid. Leave the Cloudflare secret in place unless the owner wants to rotate it. The separate guest invite and internal session tokens keep their original lengths. Five failed host attempts trigger a 10-minute cooldown.

The deployed meeting UI has two participant tiles, active speaker indicators, elapsed time, captions, mute, speaker and leave controls. Use the current link above to avoid older cached pages. The goal is two-way, professional English–Mandarin interpretation with interruptions. Preserve the candidate's facts and render HR questions accurately. Prioritize the live voice checks below before extending follow-up features.

## First acceptance check

1. On the host phone, enter the private PIN and open Audio & connection tests. Test mic & speaker stays local. Check both directions uses no AI. Test both Qwen voices is billable and uses one of 12 daily paired sessions. Listen for English → Mandarin → English using the generated sample and check the captions. The live Alibaba audio test remains outstanding.
2. Create a fresh room, scan with the Mandarin phone and use earbuds on both. Enable Full duplex. Both consent and connect. Ask about a role in English and interrupt in Chinese during playback. Confirm audio keeps flowing, playback softens during speech and each device hears the other language. Check names and numbers. Verify mic mute, sound off, captions, leave, and echo protection with duplex off. Real phones, latency and noise still need field testing.
3. For saving, opt in on both devices before connecting. Check final captions under My résumé & meetings on the host. Test contact permission, draft review and deletion. Attach the user's PDF locally. No résumé is committed. No email or WeChat is sent. The follow-up uses manually confirmed points. Automated summaries and outbound integrations are future work.

## Engineering

Run node --test test/*.test.mjs with Node 24. All 21 passed locally. Browser verification covered two joined Cloudflare clients, concurrent typed questions in both languages, synthetic English speech to Mandarin, PCM transport and teardown. Automated tests use simulated Alibaba endpoints. No real Alibaba call was made during verification.

Main deploys the Worker (worker.mjs, providers.mjs, wrangler.toml), Pages gateway (gateway/build.mjs plus the INTERPRETER service binding), and GitHub Pages (docs). The Pages gateway is the preferred public address. Reuse the same site and browser for local data. An active Worker deployment can interrupt calls. The UI entry point is docs/meeting.mjs, audio is in docs/realtime-client.mjs and docs/pcm-worklet.mjs, diagnostics in docs/voice-check.mjs, and local storage in docs/notebook.mjs. See README.md for limits and privacy.
