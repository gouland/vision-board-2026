# Vision Board

Keep a personal vision board, write journal entries, log workouts, and track milestones. Use **Add year** to create another board and the year selector to switch between them. Each year keeps its own goals, journal, workouts, and progress.

Attach a photo from your device when you add a goal, or use **Change photo** on an existing card. Uploads support JPG, PNG, WebP, GIF, and AVIF files up to 8 MB.

## Run locally

```sh
npm ci
npm run dev
```

Run `npm run build` to generate the static site in `dist`. The existing `npm run deploy` command publishes that build to GitHub Pages. Once published, **Share link** gives people a link to the app where they can create their own boards.

## Saving and moving your board

The app saves changes to IndexedDB in the current browser. When you first open the updated app at the same site address and in the same browser profile, it places entries from either earlier version of the app in the 2026 board.

Use **Download backup** to save a JSON file with all your years and uploaded photos. Keep the file somewhere private because it includes your journal and other personal entries. **Restore** accepts older 2026 backups and newer multi-year backups. It replaces the entries for each year in the file after you confirm. Linked images still depend on their original sources.

Each browser profile and site address has its own board. To move between them, download a backup from the original board and restore it at the new address or on the other device.
