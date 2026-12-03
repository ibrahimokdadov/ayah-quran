# Ayah — Memorization, revision & listening journal

Three Quran experiences built with React, TypeScript, Vite and `@tilawa/core@2.0.1`. They share Quran text and the V2 listening engine, with separate browser storage and interfaces. The V2 upgrade preserves existing word positions, journal entries and revision progress.

- **`/journal` — Listening journal.** Identify or choose a passage, read its meaning, and save a personal reflection.
- **`/revision` — Revision companion.** Recite, review possible mistakes, practise difficult connections, and return for recall checks. Existing progress is preserved.
- **`/memorize` — V2 hidden-word memorization prototype.** Check a selected surah, ask for one-word hints, review phonemically supported unaided recall, and practise difficult ayahs with their meaning.

Live app: https://ayah.whhite.com (opens memorization practice).

## License

Original Ayah application code is available under the [MIT License](LICENSE). This does not relicense third-party materials. See [Tilawa notices](public/TILAWA-NOTICE.md), [Quran text terms](public/TANZIL-LICENSE.txt), [translation notice](public/translations/NOTICE.md), and the [font licenses](public/fonts/).

## Run locally

Requires Node 22+ and npm.

```sh
npm install
npm run dev
```

Open the localhost URL printed by Vite. For a production build:

```sh
npm run build
npm run preview
```

Serve the `dist/` directory on an HTTPS static host for microphone access. Configure the host to serve `index.html` for `/revision` and `/memorize` (a standard SPA fallback). Localhost also supports the microphone. No experience needs a backend, account, or API key.

## Tests

Run `npm test` for the unit suite. Browser tests use Playwright; real microphone-path tests require local audio fixtures and are opt-in. Do not commit personal recordings, journal exports, or browser storage.
