# @tunasand/sdk

The SDK for [Tunasand](https://tunasand.jp): the typed client for the public API, value helpers shared by sites and apps, the hosted-app runtime, and the `tunasand` CLI.

- ESM only, with bundled type declarations.
- `react` and `react-dom` (`>=19 <20`) are optional peer dependencies, needed only by the screen entry points.
- Versions are `0.x`: a breaking change ships in a minor version.

## Install

```sh
npm install @tunasand/sdk
# or
pnpm add @tunasand/sdk
```

The `tunasand` command is installed with the package (`npx tunasand --help`).

## Supported API contract

| | |
| --- | --- |
| API contract | `@tunasand/spec` `0.14.0` |
| Routes | `/v0` |

The generated client in `@tunasand/sdk/api` is built from the `@tunasand/spec` documents of that contract version, and so are the enumerations and limits the SDK exports (`LABEL_COLORS`, `EMBED_SLOTS`, `REPORT_BUCKETS` and others, in the order of the document). The screen catalog (`CORE_SCREENS`) and the error statuses (`errorStatusOf`, `RETRYABLE_ERRORS`) are read from its `definitions/screens.json` and `definitions/errors.json`. A new contract version is adopted in a new SDK version.

## Entry points

Import only the paths below. `app/*` is for app and site code, a path without a prefix is a client or a value helper usable anywhere, and `site/*` is for site code.

| Entry point | Contents |
| --- | --- |
| `@tunasand/sdk/api` | Typed functions and types for the public API operations, `createApiClient`, wire names and values, the list page `ListPage` and cursor paging (`LIST_START`, `listCursorOf`, `listPagingOf`). Failures are `DataApiError` |
| `@tunasand/sdk/site/delivery` | Delivery API reads: filtered lists, `/bundle`, ETag, GraphQL, image URL parameters (`withImageParams`), body HTML (`richTextToHtml`), the body shape check `isBody` |
| `@tunasand/sdk/site/operations` | `scopedValue` and helpers for the operations of the call being handled |
| `@tunasand/sdk/site/resources` | Site resources for hosted site code (`database`, `storage`, `expiringValues`, `tokenBuckets`) and static files of the deployment |
| `@tunasand/sdk/site/preview` | Extraction of the preview forwarding ticket (`perspectiveTicketOf`) |
| `@tunasand/sdk/site/page-metrics` | Page metrics of a visitor's browser (`reportPageMetrics`) |
| `@tunasand/sdk/site/forms` | Form definitions and submission (`createFormsClient`, `formSubmissionHandler`, bot-token helpers) |
| `@tunasand/sdk/site/end-users` | End-user API clients (`createEndUsersClient`, `createSelfClient`) and entitlement checks (`endUserAccess`, `visibleItem`) |
| `@tunasand/sdk/site/dev` | A local delivery API for developing and testing a site (Node) |
| `@tunasand/sdk/app/server` | Server code of an app: `defineApp`, `AppDefinition`, `AppServer`, route helpers, error responses, `sitePathOf`, the body shape check `isBody`, `heldEventOf` (reads a stored event for the events port) |
| `@tunasand/sdk/app/ports` | Contracts between apps that provide a port and apps that use it (payments, messaging, email, media, calendar, search, hosting, channels, connections) |
| `@tunasand/sdk/app/manifest` | Reading the app manifest document `tunasand-app.json` (Node, build) |
| `@tunasand/sdk/app/code` | Invocation kinds and operation types for hosted code, `defineCode`, `codeErrorOf` |
| `@tunasand/sdk/app/end-user-screen` | Loader and page mounting for end-user screens of apps placed on a site, and the screen-side connection; `screenKit` builds screen parts, with `bodyOf` for body HTML the app server rendered with `richTextToHtml` |
| `@tunasand/sdk/app/screen` | Code for hosted app screens (remote DOM): `startRemoteScreens`, `useBridge`, reads and writes (`useApiRead`, `useApiReads`, `useApiFetch`, `useApiWrite`, `useRead`, `useDisplayNames`, `useCan`, `readsStatusOf`), list pages and cursor paging (`ListPage`, `listPagingOf`, the same as `api`) and the public components (React, browser) |
| `@tunasand/sdk/app/bridge` | Bridge between an embedded screen and the workspace: request, result and event types, limits, message guards |
| `@tunasand/sdk/app/integrations` | Payload types and signature verification for external functions and webhooks |
| `@tunasand/sdk/app/build` | The shape of `tunasand-build.json`, the build output location, and `sitePathOf`, the canonical site page path (segments decoded) |
| `@tunasand/sdk/app/artifact` | `buildArtifact` checks a build output and makes the artifact to publish; `siteDigestOf` (Node, for framework adapters and their tests) |
| `@tunasand/sdk/app/screen-test` | `screenProblems`: opens the `dist/` screens in a browser under the host's document and CSP (Node; the browser comes from `playwright-core` in the app's tests) |
| `@tunasand/sdk/app/server-test` | In-memory ports with the same types as the real ones for testing an app's server code: `memoryRecords<AppCollections>()`, `memoryState`, `memoryNotify`, `memoryEvents`, `memoryFiles`, `serverTestContext(app, ports)` (ports may give a part of the methods), `serverTestRoutes(app.routes, handlers)` and `serverTestDeliveryRoutes(app.deliveryRoutes, handlers)` (call a route by its declared name with typed input and response), `serverTestCode(server, { api, call, fetch })` (call the server through the same conversion as the default entry, with a fake public API: `request`, `deliver`, `provide`, `screen`, `check`), `testScope()` |
| `@tunasand/sdk/app/eslint` | The ESLint configuration `tunasandApp` for apps |
| `@tunasand/sdk/app/tsconfig.json` | The TypeScript configuration for apps (use with `extends`) |
| `@tunasand/sdk/decimal` | Decimal values and arithmetic |
| `@tunasand/sdk/tax` | Money values and tax calculations (`Money`, currencies and countries, `documentTax`, `withholdingTax`, `consumerPriceOf`), the `./tax` entry of `@tunasand/spec` as is |
| `@tunasand/sdk/reports` | Shapes of report tables and chart values; `summaryRequestOf` makes the `summarizeRecords` body from a report definition |
| `@tunasand/sdk/catalog` | The catalog of names and messages shown to people (`CATALOGS`, error and problem labels) |
| `@tunasand/sdk/workspace` | Workspace screen paths and the record pages of apps |
| `@tunasand/sdk/templates` | Reading project template (package) documents and planning the missing apps |
| `@tunasand/sdk/brand` | The product display name `BRAND_NAME`, the logo shapes `BRAND_MARK` and `BRAND_WORDMARK` |
| `@tunasand/sdk/brand/palette.css` | The brand colors as CSS variables (`--brand-*`) |
| `@tunasand/sdk/login` | `loginProjectTokens`: obtains project API access tokens from the `tunasand login` credentials (Node) |
| `@tunasand/sdk/skill` | The `SkillContent` shape and validation |

Dates and times use `Temporal` (`temporal-polyfill` where the runtime has none), number, money and date display use `Intl`, and message tables use `intl-messageformat` (ICU MessageFormat, with the message argument types of `use-intl`). The money and tax calculations are `@tunasand/sdk/tax`.

The detailed guide (Japanese) is [docs/guide.ja.md](docs/guide.ja.md).

## Screen reads

Hosted app screens read and write through the bridge with the hooks of `@tunasand/sdk/app/screen`. TanStack Query runs inside the SDK; its names and types are not exported. Each screen session has its own cache, cleared when the screen ends.

- A read returns `Read<T>`: `data` (the last value read, kept after a failure), `error` (`DataApiError` for a non-2xx response), `status` (`loading`, `ready`, `error`; pass it to the component's `status`), `fetching`, `refetch` and `set` (optimistic update).
- The SDK builds the key of a bridge read from the path segments, the method, `query` and `body`. A changed key cancels the old request and drops its late response.
- `useApiFetch()` returns a function that reads once on a press and awaits the result: `const fetch = useApiFetch(); const value = await fetch<T>({ method?, path, query?, body?, cached? })`. It takes the same request as `useApiRead` and shares its cache by key, so a `useApiRead` of the same key shows the value read. It always reads unless `cached: true`, which returns a value already held for the key. A non-2xx response rejects with `DataApiError`; ending the screen session rejects a pending read. Use `useApiRead` for what the screen shows while it is open, and `useApiFetch` for a read whose result an event handler needs before its next step.
- `useApiWrite` re-reads every read of the session after a success, or only the reads under `invalidates` paths, and stays `pending` until they are read again. `pending` is true while any `run` of the write is running (runs started side by side count together); `pendingOf(input)` is true while a `run` with an equal input (same structure) is running, for a per-row busy state (`write.pendingOf({ id })`); `error` is the last failure. Without `body`, the input is the request body, except for `DELETE`, which sends none.
- `readsStatusOf(reads)` combines the `status` of several reads: `error` if any failed, else `loading` if any is loading, else `ready`.

| Read shape | How to write it |
| --- | --- |
| A load re-run on a key change and on `reload`, keeping the previous value | `useApiRead({ path, query, keepPrevious: true })`; writes re-read with `useApiWrite` |
| A load skipped while its input is missing | `useApiRead({ ..., enabled })` |
| A `forbidden` failure state | `read.error instanceof DataApiError && read.error.code === 'forbidden'` |
| Display names and allowed areas | `useDisplayNames(ids, { kind })`, `useCan(areas)` |
| A read that depends on another read | `enabled` from the other read |
| A read in an event handler whose result decides the next step (a check, then a write) | `const fetch = useApiFetch()`, `await fetch<T>({ path })` |
| One read per record (`Promise.all`) | `useApiReads(ids.map((id) => ({ path })))` |
| A read outside the bridge API | `useRead([resource, ...args], (signal) => load(signal))` |
| Polling with `setTimeout` or `setInterval` | `refetchInterval` (milliseconds) |
| Cursor paging | `useState(LIST_START)`, `query: { cursor: listCursorOf(position) ?? undefined }`, `paging={listPagingOf(position, read.data, setPosition)}` |
| Optimistic update | `read.set((current) => next)` before `write.run(input)`; `read.refetch()` on failure |
| Appending older messages | `useApiReads` over the cursors read, joining the pages' `data` |
| `pending` or `busy` state of a write | `write.pending` |
| One `status` for several reads | `readsStatusOf([a, b])` |

## Site helpers

`@tunasand/sdk/site/delivery` exports the types and helpers a site needs to render bodies and link to record pages on its own.

| Need | Function or type |
| --- | --- |
| Parts of a body | `Block`, `RichText` (a run of pieces), `Inline`, `InlineComponent`, `Mark`, `Link`, `List`, `ListItem` |
| Table cells | `Cell`, `TableCell` (a cell with paragraphs and attributes), `isTableCell(cell)`, `cellParagraphs(cell)` (a cell of pieces only is one paragraph) |
| A link target safe to render | `isSafeHref(href, origin)`: `http`, `https` and `mailto` URLs, and relative values that resolve inside `origin` (`//host` and `/\host` do not) |
| The focus point of an image | `Hotspot` (`Media['hotspot']`) |
| The content schema of `GET /collections` | `CollectionSchema` |
| The page path of a record | `pagePath(schema, collection, values)`: the first page declaration of the collection whose `when` matches and whose path has variables, with the values filled in (URI-encoded); `undefined` if a value is missing |
| The page path of a public record | `publicRecordPathOf(schema, collection, values, now?)`: `pagePath` only when every `public` rule of that declaration holds |

Records from the delivery API already carry `_path` and `_public_path`. The two functions read the same page declarations, for values delivered without them (references, selected fields).

`tunasand types --out <file> --project <id|host>` generates the delivery value types of a project the `tunasand login` credentials can reach, without `tunasand project use`. Unknown or misplaced arguments fail with `invalid_argument`.

## Development

Tools are declared in `mise.toml`; the package manager is pinned by `packageManager`.

```sh
mise install
pnpm install        # also generates src/gen from @tunasand/spec (not tracked)
pnpm typecheck
pnpm test
pnpm build          # tsdown, then scripts/check-dist.ts
pnpm check:pack     # inspects the tarball made by pnpm pack
```

A release is a tag `v<version>` on `main` whose version equals `package.json`; the workflow publishes with npm trusted publishing and provenance.

## License

MIT
