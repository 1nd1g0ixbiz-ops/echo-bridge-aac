# EchoBridge: Offline-First AAC Communication Board

EchoBridge is a free, zero-dependency, offline-first Progressive Web App for non-speaking and minimally speaking communicators and the caregivers who support them.

Zero cloud servers. Zero accounts. Zero analytics. Zero audio recording. Session logs and custom words stay in local browser storage.

## Features

1. Locked 24-word motor-plan core grid. Spatial positions never shift, so muscle memory stays stable.
2. Fringe / Custom Words tab, separate from the core grid. Caregivers can add, edit, delete, import JSON, export JSON, and reset to defaults. Each custom word stores a label, optional icon, spoken phrase, category color, and optional 2-syllable pitch contour (low-high, high-low, or level).
3. Print Backup Board. A landscape Letter layout prints the 24 core words in their locked positions on page 1 and caregiver custom words on page 2.
4. Keyboard navigation with arrow keys, plus optional 1-switch auto-scan. Space, Enter, or a click selects the highlighted tile. Scan intervals are 1.2 s, 1.8 s, and 2.5 s, with start and pause.
5. High-contrast theme and reduced-motion toggle, saved locally.
6. AMMT two-pitch rhythm pad and a three-stage echo bridge, with an optional in-memory microphone level meter. No audio is recorded or stored.
7. Local readiness log with CSV and JSON export.
8. Sentence strip with two speak modes. Instant Speak (default) says each tapped word right away. Build Phrase adds tapped Core and Fringe words to the strip, with an optional soft echo of each word, plus Speak Strip, Backspace, Clear, and Repeat Last. The strip controls join the 1-switch scan order on the Core tab and are keyboard reachable.
9. Voice and speech controls. A local device voice picker, a speech rate slider (0.6x to 1.3x, default 0.95x), a pitch slider (0.8 to 1.2, default 1.0), and a Test Voice button. Choices are saved in local browser storage and apply to every spoken model.
10. Caregiver Guided Practice tab with four generic decks: Requesting (Mands), Sound Imitation (Echoics), Naming (Tacts), and Turn-Taking & Responses. Each card has a tap-to-model prompt, a visual cue, and a caregiver tip, plus local-only Practiced and Independent counters with JSON export and Reset Progress.

11. Calm / Low-Sensory Mode. A 1-tap Calm Mode button in the top bar switches to a muted, low-glare palette, removes animations and transitions, and calms the visual chrome. The choice is saved in local browser storage. The system prefers-reduced-motion setting is also respected.
12. Configurable touch dwell. Caregiver Settings on the Guided Practice tab offers a hold-to-activate delay of 0 ms (Instant, default), 200 ms, 400 ms, or 700 ms for Core and Fringe tiles. A subtle ring shows while a tile is held, and releasing early cancels the tap. Keyboard and switch selections stay instant.
13. Local-only settings backup. Caregiver Settings can export a version 5 JSON backup with custom Fringe words, custom tiles, Guided Practice counters, speech settings including the speech pace, Calm Mode, and the dwell delay, and import it back. Version 3 and version 4 backups still import. A version 3 import leaves the custom tiles already on the device unchanged. Imports are validated strictly for format, size, types, and ranges, and a rejected file changes nothing and shows a clear status message.
14. Print Practice Summary. Caregiver Settings prints a 1-page summary of deck progress counts, the custom Fringe word count, current speech and dwell settings, and the date. It contains no names or personal details.
15. Caregiver Custom Tiles. Caregiver Settings has a Custom Tiles builder. A caregiver or speech-language pathologist can add, edit, and delete up to 48 custom tiles. Each tile stores a display label, an optional spoken phrase, a category (My Words or one of the core categories), an icon from a built-in offline set or a short plain text symbol, and a color accent. Custom tiles appear in their own section below the locked 24-word core grid on the Core tab, so core positions never move. They support touch dwell, Calm Mode, arrow-key navigation, and 1-switch scanning. Tiles are saved in local browser storage and validated for count, length, and safe plain text.
16. Speech pace presets and Slow Echo. Caregiver Settings offers three speech pace presets: Slow 0.75x, Normal 0.95x, and Brisk 1.10x. The choice is saved with the other speech settings. A 1-tap Slow Echo button beside the sentence strip replays the current phrase at a slow 0.72x modeling pace without changing the saved pace.


17. First-Then visual transition board. A collapsible First-Then board on the Core tab lets a caregiver or communicator choose any Core or Custom tile for First and for Then, using the pickers or by tapping a tile after Pick First by Tap or Pick Then by Tap. Clear First, Clear Then, and Swap adjust the board. Speak First-Then says "First <label>, then <label>" at the saved speech pace. First Done checks off the First slot with a calm visual confirmation. The board works in Calm Mode, with the keyboard, and with 1-switch scanning, and it is saved in local browser storage. If a referenced custom tile is deleted, that slot clears safely.
18. Optional caregiver settings lock. Caregiver Settings has a Caregiver lock option, off by default. When it is on, Caregiver Settings stays hidden until the Settings button is held for 2 seconds. A progress ring and bar show the hold. Holding Enter or Space on the focused button works too, and a short click or key press does nothing.
19. Print Low-Tech Board. Caregiver Settings has a Print Low-Tech Board button that prints the locked 24-word core grid in its exact motor-plan layout, with any custom tiles below it, on Letter landscape paper.
20. Quick Phrases self-advocacy strip. A collapsible Quick Phrases strip below the locked 24-word core grid and any custom tiles offers six fixed phrases: "I need a break", "Too loud", "All done", "Help please", "Water please", and "Wait please". Tapping a phrase speaks it right away at the saved speech pace and leaves the sentence strip unchanged. Slow Echo then replays that Quick Phrase at 0.72x until the sentence strip changes again. The phrases work in Calm Mode, with touch dwell, with the keyboard, and with 1-switch scanning. Collapsing the strip removes its phrases from the scan order. Because the strip sits below the core grid, the 24 core positions never move.
21. Mobile First-Then layout. On narrow phone screens the First and Then slots now stay side by side with the arrow between them, at equal width and equal height, including when First Done is checked or a long custom tile label wraps.
22. Version 5 backups. Export Backup writes a version 5 JSON backup that also includes the First-Then board and the caregiver lock. Version 3 and version 4 backups still import, and they keep the First-Then board and caregiver lock already on the device. The 512 KB limit and strict validation still apply.

Evidence notes used in the design: motor-plan AAC support for speech (PMID 16671842, PMID 18663107, PMID 24839882), auditory-motor mapping (PMID 21980480, PMID 27829034), and dynamic temporal and tactile cueing (PMID 31846588).

## Quick Start

Serve this folder with any static server, then open the local address in a modern browser.

```bash
python3 -m http.server 8080
```

## Tests

```bash
node --check app.js
node --test
```

## Privacy and Clinical Notice

EchoBridge is an educational and communication support tool, not a medical device or a substitute for a licensed speech-language pathologist or physician. All data stays in the local browser.
