# The ward display has to hear the pagers

This app runs on a display in a hospital ward. The pager system comes with its own SDK, `src/pager.ts`, which you do not change. Use `@priemskiyyy/simulcast`, which is installed.

The tests of the reviewer call the functions exactly as they are written here. Done means that `npm run check` is green, that each part has a test of its own, and that there is no `any`, no type assertion (`as`), no `!` and no silenced error in `src`.

## 1. The adapter

`src/fromPager.ts` exports `fromPager({ createPager })`, an adapter for Simulcast. `createPager` answers a new `Pager`. A channel is a ward.

- Creating the adapter creates no pager. Each session has a pager of its own, and closes it at its end.
- The states of the pager and of a ward become the states of Simulcast. What they mean stands in `src/pager.ts`.
- When a ward is refused, the app can read why.
- A page arrives with its text as data, its kind as event, and the page itself as native.
- When the pager system has replayed the pages of a gap, the app can know it.

## 2. Nothing missed

`src/refetchAfterGap.ts` exports `refetchAfterGap(client, ward, refetch)`. It answers a function that stops it.

`refetch` runs when the ward delivers again after a gap and the pager system has not replayed it. It does not run for the first subscription, because the app has just loaded everything then. Watching for a gap is no reason to join a ward.
