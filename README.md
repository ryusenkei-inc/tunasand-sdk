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
| API contract | `@tunasand/openapi` `0.1.0` |
| Routes | `/v0` |

The generated client in `@tunasand/sdk/api` is built from the `@tunasand/openapi` documents of that contract version. A new contract version is adopted in a new SDK version.

## Entry points

Import only the paths below. `app/*` is for app and site code, a path without a prefix is a client or a value helper usable anywhere, and `site/*` is for site code.

| Entry point | Contents |
| --- | --- |
| `@tunasand/sdk/api` | Typed functions and types for the public API operations, `createApiClient`, wire names and values. Failures are `DataApiError` |
| `@tunasand/sdk/site/delivery` | Delivery API reads: filtered lists, `/bundle`, ETag, GraphQL, image URL parameters (`withImageParams`) |
| `@tunasand/sdk/site/operations` | `scopedValue` and helpers for the operations of the call being handled |
| `@tunasand/sdk/site/resources` | Site resources for hosted site code (`database`, `storage`, `expiringValues`, `tokenBuckets`) and static files of the deployment |
| `@tunasand/sdk/site/preview` | Extraction of the preview forwarding ticket (`perspectiveTicketOf`) |
| `@tunasand/sdk/site/page-metrics` | Page metrics of a visitor's browser (`reportPageMetrics`) |
| `@tunasand/sdk/site/forms` | Form definitions and submission (`createFormsClient`, `formSubmissionHandler`, bot-token helpers) |
| `@tunasand/sdk/site/end-users` | End-user API clients (`createEndUsersClient`, `createSelfClient`) and entitlement checks (`endUserAccess`, `visibleItem`) |
| `@tunasand/sdk/site/dev` | A local delivery API for developing and testing a site (Node) |
| `@tunasand/sdk/app/server` | Server code of an app: `AppDefinition`, `AppServer`, route helpers, error responses |
| `@tunasand/sdk/app/ports` | Contracts between apps that provide a port and apps that use it (payments, messaging, email, media, calendar, search, hosting, channels, connections) |
| `@tunasand/sdk/app/manifest` | Reading the app manifest document `tunasand-app.json` (Node, build) |
| `@tunasand/sdk/app/code` | Invocation kinds and operation types for hosted code, `defineCode`, `codeErrorOf` |
| `@tunasand/sdk/app/end-user-screen` | Loader and page mounting for end-user screens of apps placed on a site, and the screen-side connection |
| `@tunasand/sdk/app/screen` | Code for hosted app screens (remote DOM): `startRemoteScreens`, `useBridge` and the public components (React, browser) |
| `@tunasand/sdk/app/bridge` | Bridge between an embedded screen and the workspace: request, result and event types, limits, message guards |
| `@tunasand/sdk/app/integrations` | Payload types and signature verification for external functions and webhooks |
| `@tunasand/sdk/app/build` | The shape of `tunasand-build.json`, the build output location |
| `@tunasand/sdk/app/artifact` | `buildArtifact` checks a build output and makes the artifact to publish; `siteDigestOf` (Node, for framework adapters and their tests) |
| `@tunasand/sdk/app/screen-test` | `screenProblems`: opens the `dist/` screens in a browser under the host's document and CSP (Node; the browser comes from `playwright-core` in the app's tests) |
| `@tunasand/sdk/app/eslint` | The ESLint configuration `tunasandApp` for apps |
| `@tunasand/sdk/app/tsconfig.json` | The TypeScript configuration for apps (use with `extends`) |
| `@tunasand/sdk/schema` | Content schema types, page paths, image crops, value display, screen settings, tax |
| `@tunasand/sdk/rich-text` | Body blocks, body profiles and component types, rendering helpers, Markdown conversion |
| `@tunasand/sdk/money` | Currency and amount values, rounding and sums, display formats, input parsing, countries |
| `@tunasand/sdk/decimal` | Decimal values and arithmetic |
| `@tunasand/sdk/datetime` | Date and time values, strict and input parsing, time zones, clocks, calendar and period arithmetic, display formats |
| `@tunasand/sdk/i18n` | Message tables (ICU MessageFormat) and `createTranslator`; a missing key or argument is a type error |
| `@tunasand/sdk/reports` | Shapes of report tables and chart values |
| `@tunasand/sdk/catalog` | The catalog of names and messages shown to people (`CATALOGS`, error and problem labels) |
| `@tunasand/sdk/workspace` | Workspace screen paths and the record pages of apps |
| `@tunasand/sdk/templates` | Reading project template (package) documents and planning the missing apps |
| `@tunasand/sdk/brand` | The product display name `BRAND_NAME`, the logo shapes `BRAND_MARK` and `BRAND_WORDMARK` |
| `@tunasand/sdk/brand/palette.css` | The brand colors as CSS variables (`--brand-*`) |
| `@tunasand/sdk/search-text` | Search normalization shared by server and client (`searchTextOf`, `searchMatcherOf`) |
| `@tunasand/sdk/login` | `loginProjectTokens`: obtains project API access tokens from the `tunasand login` credentials (Node) |
| `@tunasand/sdk/skill` | The `SkillContent` shape and validation |
| `@tunasand/sdk/seo` | Effective page head values (`pageHeadOf`: title, description, canonical, robots, OG, JSON-LD) |
| `@tunasand/sdk/analytics` | Page view judgment and recording (`viewOf`, `recordView`) |

The detailed guide (Japanese) is [docs/guide.ja.md](docs/guide.ja.md).

## Development

Tools are declared in `mise.toml`; the package manager is pinned by `packageManager`.

```sh
mise install
pnpm install        # also generates src/gen from @tunasand/openapi (not tracked)
pnpm typecheck
pnpm test
pnpm build          # tsdown, then scripts/check-dist.ts
pnpm check:pack     # inspects the tarball made by pnpm pack
```

A release is a tag `v<version>` on `main` whose version equals `package.json`; the workflow publishes with npm trusted publishing and provenance.

## License

MIT
