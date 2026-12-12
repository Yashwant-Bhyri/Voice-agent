# Fair Interpreter handoff · 2026-12-12

[Open the meeting lobby](https://fair-voice-bridge.pages.dev/?v=21#talk) · [Read configuration flags](https://fair-voice-bridge.pages.dev/rt/health)

At commit 0e911bd, production returned true for cloud, qwen, workspace, key and host. The lobby selected Qwen 3.8 Omni Flash Realtime. These flags only verify presence and format. Keep the three secrets on the production fair-interpreter Worker. The host enters only FAIR_ACCESS_CODE. The guest scans the invitation. Never paste credentials into source control, chat, or a URL.

## Current status · v21

The three active host buttons send immediately. Preview and copy remain available before connecting. Guest display receipts require both clients and the Worker to support them. Older clients receive plain bilingual messages. An unconfirmed send is never automatically repeated. Test in two separate browser profiles with a custom message between parts and captions off on the guest.

## Previous status · v20

The public code contains no personal messages or PDFs. The private setup link supplies three bilingual messages as a gzip-compressed fragment, cleared on page load. Local profiles have priority. Optional sync is behind host authentication. SQLite stores only the three text pairs if the host requests it. Guest, free and test rooms never receive those parts automatically. Verify by reloading a fresh host browser and inspecting Quick messages before starting a meeting. Keep all personal setup links and profiles out of GitHub.

## Previous status · v19.1

The first live switch during rollout ended with peer_closed. The next switched routes but exposed a duplicate mic_ready signal that caused invalid_control. The relay now accepts repeat confirmations. Check phoneResumeVersion 2 in health. The new integration test runs two real client state machines through the hub and switches each in turn.

A phone socket failure formerly ended both seats immediately. Its original trigger is unknown. Both production routes passed 1,000 numbered frames per direction on v18. Qwen and actual device microphones require separate testing. On v19 check phoneGraceMs 60000. The same browser tab retries via the two fixed entry points. Both mics stop forwarding during recovery. The relay requires the original seat token, preserves consent and never starts a second provider session for a returning phone. Leave ends the call when connected. A closed tab cannot restore a seat. Provider errors and Worker restarts can still terminate a session.

The host can preview stock messages while disconnected and load the private profile in a call. Audio connection shows in-memory counts and a socket event category. No raw socket reasons, credentials or message contents are included. Test a mobile network switch, phone interruption, muted recovery and both English and Mandarin audio.

## Previous status · v18

Temporary audio suspension now pauses the local mic and clears queued playback. The same room continues. Resume audio must be tapped on the affected phone. The relay sees a muted participant until recovery. Existing mute choices are preserved. No Worker or credential change.

54 Node tests passed. A 375 px Chromium session with a simulated microphone and relay suspended and resumed a real AudioContext twice, with chat available, one handshake and no microphone frames during pause. Still verify on physical phones, including Safari after an incoming call.

## Previous status · v17

Single private profile import supports three cues and two matching bilingual résumé PDFs. Keep the profile JSON and PDFs off GitHub. A profile object holds cues and pdfs with EN and ZH base64 strings. Each encoded PDF is capped at 1.5 million characters. The array-only v16 format still works. Both PDF links survived reload with verified sizes in a simulated mobile browser. All 50 Node tests passed. The v16 deployed relay passed 150 frames each way.

## Previous status · v16

The relay reports meetingSeconds 0 for open-ended meetings. The 30-second diagnostic and join/setup timeouts remain. Keep both screens awake and press Leave to stop billing. Real provider, network and quota failures can still end a call. Refresh both phones for message support. See README for three private cues, direct messages and transcript retention. No personal cue file or résumé is bundled.

49 Node tests passed. Two isolated mobile Chromium sessions with simulated Omni sockets and microphones sent six interleaved messages and checked order on both screens and in the saved notebook. Still verify real phones, provider audio and long-call behavior. No new authenticated provider test.

## Previous status · v15

On v14, a provider close or session.finished on either socket terminated both participants. The specific cause of the reported close is unknown. v15 retries the affected upstream only, at most twice per direction over the whole meeting. Check qwenRetries in /rt/health. Both screens now show the affected direction and when to repeat speech. The other direction can continue. Reconnection starts fresh provider context, preserves the same room deadline, and never replays audio. A failed replacement or explicit rejection can still end the call. The existing credentials and model selection are unchanged.

The tests simulate transport loss, failed writes, simultaneous failures, startup and timeout races, mute, stale events, policy rejection, quota rejection and user exit. The previous live Qwen sample predates these changes. Verify a fresh authenticated Qwen session and run a real two-phone conversation. Keep the exact on-screen error, direction and elapsed time if it fails. Never share the PIN, invite or credentials.

## Previous checks · v14

The production Beijing workspace was corrected to the ws- label from the API Host. On v13, the authenticated session check succeeded, then the paid Qwen Omni voice sample produced non-silent audio in both directions with the captions “We are hiring three engineers.” → “我们正在招聘三名工程师。” → “We're hiring three engineers.” Keep the existing host, key and PIN. When convenient, move any plaintext Worker credentials to encrypted secret bindings without changing their values.

The later input_limit came from worker.mjs before the provider. The old per-phone allowance failed in a simulation with a 2.5-second batch or 1% faster capture. No timing trace was collected from the affected phone. v14 allows 150 frames of burst capacity and refills at 53 frames/sec per phone (50 nominal). Temporary excess is skipped without queuing or disconnecting. A separate 500-frame allowance refills at 75/sec and ends extreme or sustained overload. The public health flag audioBurstMs should show 3000. No provider or credential change in v14.

Run Check both directions from the lobby first. Look for 150 frames each way. The diagnostic now checks ordered bursts and paced delivery through both WebSockets without billing. A simulated 25-minute dual stream passed locally. A real two-phone call with live microphones, interruptions, echo, and mobile network jitter remains the next field test. If the failure recurs, note the time since connection, OS/browser, network switches and whether either screen was locked. Keep the PIN and room invite private.

## Continue here

The host code minimum is **8 characters**. An 8-digit PIN or a mix of letters and digits works. Existing longer passwords remain valid. Leave the Cloudflare secret in place unless the owner wants to rotate it. The separate guest invite and internal session tokens keep their original lengths. Five failed host attempts trigger a 10-minute cooldown.

The deployed meeting UI has two participant tiles, active speaker indicators, elapsed time, captions, mute, speaker and leave controls. Use the current link above to avoid older cached pages. The goal is two-way, professional English–Mandarin interpretation with interruptions. Preserve the candidate's facts and render HR questions accurately. Prioritize the live voice checks below before extending follow-up features.

## First acceptance check

1. On the host phone, enter the private PIN and open Audio & connection tests. Test mic & speaker stays local. Check both directions uses no AI. Test both Qwen voices is billable and uses one of 12 daily paired sessions. Listen for English → Mandarin → English using the generated sample and check the captions. The paid sample already passed on v13. Repeat only when provider verification is needed.
2. Create a fresh room, scan with the Mandarin phone and use earbuds on both. Enable Full duplex. Both consent and connect. Ask about a role in English and interrupt in Chinese during playback. Confirm audio keeps flowing, playback softens during speech and each device hears the other language. Check names and numbers. Verify mic mute, sound off, captions, leave, and echo protection with duplex off. Real phones, latency and noise still need field testing.
3. For saving, opt in on both devices before connecting. Check final captions under Notes, summaries & résumé on the host. Test contact permission, draft review and deletion. Attach the user's PDF locally. No résumé is committed. No email or WeChat is sent. The follow-up uses manually confirmed points. Summaries select caption excerpts locally. Outbound integrations are future work.

## Engineering

Run node --test test/*.test.mjs with Node 24. All 46 passed locally. Browser verification covered two joined Cloudflare clients, concurrent typed questions in both languages, synthetic English speech to Mandarin, PCM transport and teardown. Automated tests use simulated Alibaba endpoints. The separate live v13 checks are recorded above.

Main deploys the Worker (worker.mjs, providers.mjs, wrangler.toml), Pages gateway (gateway/build.mjs plus the INTERPRETER service binding), and GitHub Pages (docs). The Pages gateway is the preferred public address. Reuse the same site and browser for local data. An active Worker deployment can interrupt calls. The UI entry point is docs/meeting.mjs, audio is in docs/realtime-client.mjs and docs/pcm-worklet.mjs, diagnostics in docs/voice-check.mjs, and local storage in docs/notebook.mjs. See README.md for limits and privacy.

## Historical checkpoints through v13

The current status above supersedes outstanding checks in these release notes.

### Meeting Buddy release · v10

- Before v16 the Worker and client allowed 25 minutes from readiness. The invitation, relay test and host-code cooldown retain independent deadlines. Check the final two-minute reminder, notification bell, both devices and long-call behavior in the field. Actual provider limits and network conditions may shorten a meeting.
- The former provider_unavailable message hid the failure stage. The Beijing console displayed a ws- host. Never substitute a prefix or assume the saved secret is wrong. Run Audio & connection tests → Check Qwen connection with the private host code. The optional comparison field accepts the Beijing API Host or Base URL. A mismatch exits before a provider call. A successful check proves session.updated for one direction, not speech or duplex. Report only the sanitized result. The real provider diagnosis, audio test and two-phone run are still outstanding at this checkpoint.
- docs/buddy.mjs handles local summaries and chimes. docs/notebook.mjs reuses the existing IndexedDB. Private notes work independently. Only both-party consent turns on saved captions. Summaries use direct excerpts. No auto-send. Test permission combinations and review the saved notes on the original browser.

### Verification after rollout · v11 polish

Production v10 reported meetingSeconds 1500 with qwenCheck enabled. The two-way relay passed. Two Cloudflare keyboard-only tabs joined, reached live, opened host notes and ended together. No microphone, AI sample or actual phone was used. Checked host, guest and notebook layouts at 390 px. v11 aligns the clock with relay readiness, improves the Notes and CC toggle, and protects notebook edits when switching entries or replacing the résumé.

### v12 · HTTP 400 before WebSocket upgrade

The failing browser showed v9 UI with a newer relay error. The upstream HTTP 400 precedes session.created, model instructions and microphones. The exact cause is unconfirmed. The Worker uses the dedicated Beijing host for routing, omits the redundant workspace header and identifies the client with User-Agent. It categorizes bounded rejection bodies without exposing their contents. The lobby has a direct Check Qwen connection button. Under Audio & connection tests, the host can compare the exact Beijing Base URL from their console with the stored setting. Only the first host label goes to the relay, following host authentication. No change to the saved secrets or automatic fallback. Confirm a successful private check before attempting a paid paired session.

### v13 · Workspace comparison

The v12 error “Alibaba rejected this workspace” came from a live meeting. It did not prove the configured ID differed from the console. v13 separates explicit workspace, endpoint and model failures from a generic mention of a workspace. Compare the actual Beijing API Host in the host lobby. An optional comparison now also runs at room creation when this field is populated. A mismatch stops after host authentication and before any room, quota or provider use. Avoid changing keys based on an ambiguous message. Live provider verification requires a successful authenticated check and a separate two-way voice trial.
