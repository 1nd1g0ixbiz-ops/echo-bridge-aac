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

Evidence notes used in the design: motor-plan AAC support for speech (PMID 16671842, PMID 18663107, PMID 24839882), auditory-motor mapping (PMID 21980480, PMID 27829034), and dynamic temporal and tactile cueing (PMID 31846588).

## Quick Start

Serve this folder with any static server, then open the local address in a modern browser.

```bash
python3 -m http.server 8080
```

## Tests

```bash
node --check app.js
node test.mjs
```

## Privacy and Clinical Notice

EchoBridge is an educational and communication support tool, not a medical device or a substitute for a licensed speech-language pathologist or physician. All data stays in the local browser.
