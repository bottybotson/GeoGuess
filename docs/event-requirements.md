# Birthday event requirements

Status: implementation baseline, 2026-10-26. Updated with the organizer's direction: venue-first is optional, and separate admin/presentation pages are preferred. See [gap analysis](current-state-gap-analysis.md) and [roadmap](implementation-roadmap.md).

## Purpose and format

A single, live, host-led GeoGuessr-style game at a birthday celebration. Locations are personally significant to the birthday person. Guests use their own phone/browser; an organizer controls play and can project round results and rankings. This is **not** a join-anytime/asynchronous challenge.

## Priorities

- **P0 — event must work:** minimum viable experience, including operating safely with up to **50 concurrent participants** (planning maximum, not an expected attendance count).
- **P1 — convenience:** useful setup improvements that are not essential to conduct the event.
- **P2 — optional:** enhancement only if the core event is ready.

## Requirements

| ID | Priority | Requirement | Observable acceptance condition |
| --- | --- | --- | --- |
| R00 | P0 | Swiss Standard German by default | The player, host, setup and presenter screens default to standard written German for Switzerland (`de-CH`), using Swiss spelling with `ss` in place of `ß`. Include prompts, controls, validation, connection messages, map labels and standings. Offer **Deutsch (Schweiz)** and **English** through an accessible language control that does not cover the map, timer or game controls. Apply the choice immediately, remember it on that device, and preserve the current round, pin and login while switching. |
| R01 | P0 | Host-led single session | Organizer can open a lobby, start a common game, reveal each result, and move everyone through the same ordered rounds. No arbitrary drop-in game mode is required. |
| R02 | P0 | Phone/browser joining | Guest scans a QR code or opens its URL, enters a nickname, and joins without creating an account. Lobby clearly shows who is present; max 50 playing guests. |
| R03 | P0 | Accessible first round | The first curated round allows a gentle introduction with no forced fast progression; host can explain how to play. Using the real-world event venue is optional and must not block development or rehearsal. |
| R04 | P0 | Curated exact locations | Organizer chooses every round's location and order, plus initial Street View **heading and pitch** (and a stable panorama identifier where feasible). In the admin round editor, the organizer can move through Street View, frame the scene, and confirm the current panorama, its coordinates, and camera angle together. Guests open that saved view when the round starts. Manual entry is also available. |
| R05 | P0 | Adjustable pacing during play | Host can change remaining round time **while a round is in progress** (at least extend time, ideally pause/resume), end a round, and choose when to advance. All players see consistent status. |
| R06 | P0 | Simple guessing | Players inspect Street View, place a pin on a map, and submit one guess per round. Clear confirmation, readable controls, and a reasonable timeout/no-answer outcome. |
| R07 | P0 | Results and leaderboard | After the host reveals the round, show each player their distance from the answer, points earned, and standing in a personal summary above the leaderboard. Show zero points for a missed guess, and show cumulative points and rank in multi-round games. Reveal the correct location and provide a readable, read-only **projector/presenter view** for spectators. It must not expose admin controls or private setup. Other players' guesses must not reveal the answer during an active round. |
| R07a | P0 | Finish event screen | When the host selects **Finish event**, show a dedicated **Final standings** screen to players, the host, and the presenter. Place the final cumulative leaderboard at the top, ahead of any last-round map, guess, or result details. Use totals across all rounds. Opening or refreshing a completed event should show the same final standings. |
| R08 | P0 | Robust event operation | Support up to 50 joined players; short network interruptions or page refreshes should not destroy the session or duplicate scores. Organizing and testing should not require guest accounts. |
| R08a | P0 | Reconnect-safe guesses | Preserve the player's pin for the current round through a brief disconnect or same-tab refresh. While a submission is awaiting acknowledgement, show that it is still saving. Show a saved guess only after the server acknowledges it or returns the stored guess after reconnection. A retry must preserve an already accepted guess. A pin from a previous round must never become a guess for the next round. |
| R09 | P0 | Cost-aware deployability | Document Google Maps/Street View and Firebase requirements, protect API keys using provider restrictions, review quotas/billing, and rehearse real-device access before the event. Do not assume the event is automatically free. |
| R10 | P0 | Low-friction accessibility | Designed for inexperienced and older guests: readable text, large tap targets, minimal navigation, visible instructions, obvious feedback, and no need to interact quickly. |
| R11 | P1 | Convenient event setup | Prefer a reproducible way to save, validate, and edit the ordered round configuration without code changes; a simple configuration file is acceptable for an initial event. |
| R12 | P2 | Optional personal media | Host may show personal/historical photos or stories **after** guesses are locked. Not required for the guessing phase, because such imagery may make the location too obvious. |
| R13 | P1 | Separate admin and presentation pages | Prefer a dedicated host/admin page for settings and live controls plus a separate spectator/presentation URL. Changing admin settings or navigating the admin page must not disrupt the projected view. Role/access boundaries remain required by R01/R07 even before this convenience is delivered. |
| R14 | P2 | Optional host passkey sign-in | Let an authorized host enrol a passkey for a trusted device, keep the event tied to the same host identity, and provide a recovery method. The private key stays under the device or passkey manager’s control. Guests continue to join without an account. |

## P0 product verification for the next private release

Use a fresh browser profile, a narrow phone viewport, and a two-round rehearsal with one submitted guess and one missed guess. Record the build revision, viewport, language, and result for each check.

- **R00, event language.** A fresh profile shows Swiss Standard German on the guest, host, setup and presenter routes. The language selector is keyboard accessible and leaves the map, timer and primary actions usable on a phone. Switch to English during a round and verify that app text changes immediately while the round, unsent pin and host login are preserved. Reload and verify that English persists. Check app-owned map labels separately from Google’s built-in map controls, which retain their startup language. [Issue #94](https://github.com/bottybotson/GeoGuess/issues/94)
- **R07 and R10, reveal map.** Before the host reveals, the answer is hidden. After reveal, the player with a saved guess sees both locations in view, with a dotted connector and readable, localized **Your guess** and **Actual location** labels. The marker shapes distinguish the two without colour. A player who missed the round sees only the labeled actual location. Advance to the next round and verify that the previous line, markers and answer disappear. [Issue #91](https://github.com/bottybotson/GeoGuess/issues/91)

## Explicit boundaries

- Live synchronized session only; **no join-anytime game mode** is needed.
- Players’ phones are the primary usability target, especially for older/inexperienced guests. Host/admin controls must be usable on phone and desktop but do not need a mobile-first redesign. Preserve the approved presenter appearance.
- Street View is acceptable and preferred over building a custom photo viewer for the core game.
- A full Google Maps replacement, user accounts, ongoing public tournaments, and elaborate anti-cheat mechanisms are **not** MVP requirements.
- No personal/historical photos should be shown *as clues during guessing* by default.
- "Up to 50" is a functional test target, not evidence that the current fork supports 50.

## Questions intentionally deferred until implementation

These are **not blockers for development**: exact round coordinates (optionally the venue first); number of rounds; initial/default duration and whether the tutorial round is initially untimed; movement/zoom policy; whether timing needs pause plus extend or extend only; preferred deployment host and data-retention policy. Resolve the smallest relevant decision when implementing that feature.

## MVP acceptance scenario

Host opens a joinable lobby and projects its QR code; up to 50 guests enter nicknames on phones. Host starts a curated introductory round with the selected panorama orientation, gives newcomers time to orient themselves, and adjusts the live timer if needed. Guests pin and submit guesses. Host ends the round, reveals the location, discusses its significance, and displays the live cumulative standings to players and spectators. Subsequent curated rounds proceed in order. Temporary guest disconnections do not end the event.
