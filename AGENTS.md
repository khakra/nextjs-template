# Repository Guidelines

Guidance for coding agents and human contributors working in this repository.
This is the single source of truth — `CLAUDE.md` imports this file, so Claude Code
loads it at session start. Add new guidance here, not there.

## Project Structure & Module Organization

- `src/app`: Next.js App Router pages, layouts, and metadata endpoints (`sitemap.ts`, `robots.ts`, RSS, OG image route).
- `src/components`: shared UI and feature components. Base UI primitives live in `src/components/ui`.
- `src/lib`: integrations and helpers (auth, Prisma, Stripe, SES, plans, utilities).
- `src/emails`: transactional email templates.
- `prisma`: database schema, migrations, and the seed script.
- `public`: static assets.
- `generated`: generated artifacts; avoid manual edits unless regeneration is not possible.

### Route groups

- `(auth)`: auth routes, including the catch-all auth API route.
- `(legal)`: privacy policy and terms pages.
- Protected routes (for example `/dashboard`) rely on a server-side session check in the segment layout.

### Path aliases

- `@/*` → `./src/*`
- `@/prisma/*` → `./prisma/*`
- `@/generated/*` → `./generated/*`

## Build, Test, and Development Commands

### Core

- `pnpm dev`: start the local development server with Turbopack.
- `pnpm build`: production build. Runs `prisma generate` first, and is the primary compile check.
- `pnpm start`: run the production build locally.
- `pnpm typecheck`: `tsc --noEmit` (also runs `prisma generate` first).
- `pnpm test`: runs `src/**/*.test.ts` with Node's test runner through `tsx` (see "Testing Guidelines").
- `pnpm auth:generate`: writes the Prisma schema BetterAuth expects to `/tmp/ba.prisma`, to diff against `prisma/schema.prisma` (see "Schema drift").
- `pnpm lint`: Ultracite/Biome checks.
- `pnpm format`: apply automatic formatting and safe fixes.

CI (`.github/workflows/ci.yml`) runs lint → typecheck → test → build on every push to `main` and every pull request.

### Dependency upgrades

- Dependabot opens weekly PRs for minor/patch bumps; those are safe to merge when CI is green.
- `pnpm upgrade:deps [pkg...]`: hands breaking upgrades to `claude -p` (`scripts/upgrade-deps.ts`). With no arguments it targets every new major (or 0.x minor). It skips prereleases and expands each package to its family (better-auth + stripe, next + react, prisma, tailwind, react-email, biome + ultracite). The agent reads each package's llms.txt and release notes, migrates the code, runs lint/typecheck/build, and makes one commit per group on the current branch without pushing. `--dry-run` prints the prompt. Runs use Sonnet by default; pass `--model <name>` to override.
- Requires a clean working tree and an authenticated `claude` CLI. Review the commits before pushing. For auth/billing upgrades, also run the manual test steps the agent reports.
- To add docs for a package, extend `LLMS_TXT` in the script. To add packages that must move together, extend `FAMILIES`.

### Database (Prisma + PostgreSQL)

- `pnpm postinstall`: generates the Prisma client (runs automatically on install).
- `pnpm db:migrate` / `pnpm db:migrate:prod`: run migrations using `.env.development` / `.env.production`.
- `pnpm dbpush:dev`: push schema to the dev database without a migration.
- `pnpm db:seed`: seed development data (`prisma/seed.ts` upserts a demo user).
- The db scripts load their env file via dotenv-cli — create `.env.development` and `.env.production` from `.env.sample`.
- `prisma.config.ts` defines schema path, migration path, seed command, and the datasource URL.
- Avoid `pnpm dbpush:prod`: `prisma db push` bypasses migration history and can leave `migrate deploy` unable to run.

### Stripe

- `pnpm stripe:listen`: forward Stripe webhooks to the local auth webhook endpoint. Uses `STRIPE_SECRET_KEY` from `.env.development`, and forwards only the events the app handles; when you handle a new one, add it to `--events` in `package.json`.

### Email

- `pnpm email:dev`: preview React Email templates. Note it currently defaults to `./emails` and port 3000; pass `--dir src/emails --port 3001` to avoid an empty list and a clash with the dev server.

## Architecture

### Authentication (BetterAuth)

- **Server config**: `src/lib/auth.ts` — BetterAuth setup with the Prisma adapter.
- **Client config**: `src/lib/auth-client.ts` — React client, exports `authClient`, the `useSubscription()` hook, and `Session` / `User` types.
- **API routes**: `src/app/(auth)/api/auth/[...all]/route.ts` — catch-all auth endpoints.
- **Plugins**: Email OTP (via AWS SES), Stripe subscriptions, Email Harmony, Google OAuth, Admin.
- **User model**: extended with `credits` (default `FREE_PLAN_CREDITS` from `src/lib/plans.ts`) and `usage` (default 0). Both are `input: false` — server-controlled, never writable through the public update-user endpoint.

Server-side usage: in server components, use the helpers in `src/lib/session.ts`. `getSession()` is wrapped in React `cache()`, so a layout and its page share one database lookup per request. `requireSession()` redirects to `/login` when signed out, and `requireAdmin()` returns a 404 for non-admins. `src/app/dashboard/layout.tsx` protects the dashboard with `requireSession()`. Layouts do **not** run for route handlers, and `cache()` doesn't cover route handlers or server actions, so call `auth.api.getSession({ headers: await headers() })` directly there.

Client-side usage: import `authClient` from `@/lib/auth-client`.

### Admin & impersonation

- **Plugin**: BetterAuth `admin()` with defaults. It adds `role`, `banned`, `banReason` and `banExpires` to User, and `impersonatedBy` to Session. New users get `role = "user"`.
- **Granting admin**: there is no env var or UI for this. Set the role in the database: `UPDATE "user" SET role = 'admin' WHERE email = '...';`. `role` is `input: false`, so users can't promote themselves.
- **Dashboard**: `/dashboard/admin` lists users (email search, pagination) and impersonates them. Non-admins get a 404. The page does its own role check with `requireAdmin()`, because the dashboard layout only checks for a session.
- **Impersonation**: sessions last 1 hour. Admins can't impersonate other admins, which is the plugin default. While impersonating, the dashboard layout shows a banner with "Stop impersonating", which restores the admin's original session.

### Database (Prisma + PostgreSQL)

- **Schema**: `prisma/schema.prisma`. Models: User, Session, Account, Verification, Subscription.
- **Client**: generated to `./generated/prisma`, imported via `@/lib/prisma`.
- **Adapter**: BetterAuth's Prisma adapter, configured for PostgreSQL.
- The auth models are generated by the BetterAuth CLI. See "Schema drift" below before editing them by hand.

### Stripe & subscriptions

- **Plans**: defined once in `src/lib/plans.ts` (name, display copy, price, features, credit allowance). Both the pricing UI and the BetterAuth Stripe config read from it — do not redefine plans anywhere else.
- **Config**: `src/lib/auth.ts` maps `PLANS` to BetterAuth plans and holds the price-ID lookup (server-only).
- **Price IDs**: `STRIPE_PRICE_ID_STARTER` / `_PRO` / `_EXPERT` (use test-mode prices in `.env.development`).
- **Checkout**: `src/components/subscribe-button.tsx` calls `authClient.subscription.upgrade({ plan })`; unauthenticated visitors are sent to `/login` first.
- **Credit granting** (`src/lib/credit-grants.ts`): `credits` is the allowance for the current billing period, `usage` is what has been consumed in it, and `creditsPeriodStart` records the period the allowance was granted for.
  - Grants happen on **checkout** (`onSubscriptionComplete`) and on **`invoice.paid`** (handled in the plugin's top-level `onEvent`).
  - Only `subscription_create` and `subscription_cycle` invoices grant. Mid-cycle invoices such as upgrades are payments too, but not for a new period.
  - The period comes from the subscription line item's `period.start`, never `invoice.period_start`, which is not the service period.
  - The grant is a conditional write: it only lands when the incoming `periodStart` is newer than `creditsPeriodStart`, so Stripe retries and out-of-order deliveries are no-ops.
  - `onSubscriptionUpdate` deliberately does **not** grant. It fires for cancellations, restores, card changes and metadata edits, so granting there let a user mint credits by toggling cancel/restore. It only re-points the allowance at the current plan after an upgrade or downgrade, leaving `usage` intact.
  - `onSubscriptionDeleted` returns the user to `FREE_PLAN_CREDITS`, but only once no other active or trialing subscription remains.
- **Spending credits**: use `src/lib/credits.ts` and never update `usage` directly.
  - `consumeCredits(userId, n)` is a single conditional `UPDATE`, so parallel requests can't overspend. It throws `InsufficientCreditsError` (with `.remaining`) when the balance is too low.
  - `withCredits(userId, n, fn)` spends first and refunds if `fn` throws. Use it to wrap any paid operation.
  - `refundCredits` floors `usage` at 0. `getCredits` returns `{ credits, usage, remaining }`.
- **Billing page**: `/dashboard/billing` shows the plan, renewal or end date, and a credit meter. It has buttons to change plan, cancel, resume, and open the Stripe billing portal (invoices and payment method). It reads subscription state from the database, not Stripe. Without `STRIPE_SECRET_KEY` it shows only credits.
- **Reading state**: the client fetches active subscriptions via `authClient.subscription.list()`, wrapped by `useSubscription()`.
- **Schema drift**: the auth models must contain every field BetterAuth and its plugins write. After upgrading `better-auth` or `@better-auth/stripe`, run:

  ```sh
  pnpm auth:generate
  diff /tmp/ba.prisma prisma/schema.prisma
  ```

  `auth:generate` sets dummy Stripe keys so the Stripe plugin loads and its columns are included. The `auth` CLI is a devDependency kept on the same version as `better-auth`. Expected differences are field order and the additions marked in `schema.prisma`. A column the plugin writes but Prisma lacks makes the webhook write throw, and the plugin swallows that error while still returning 200 to Stripe — payments succeed and no subscription is recorded.

### Email (AWS SES)

- **Config**: `src/lib/mail.ts`. **Templates**: React Email components in `src/emails/`.
- **OTP emails**: sent via `sendVerificationOTP` in the auth config.
- Outside `NODE_ENV=production`, mail is not sent — the message body is logged instead, so OTP codes appear in the terminal running `pnpm dev` and you can sign in without AWS credentials.

### File storage (S3 / R2)

- **Lib**: `src/lib/storage.ts` — server-only helpers over `@aws-sdk/client-s3`, working with AWS S3, Cloudflare R2, MinIO and other S3-compatible stores. For R2, set `S3_ENDPOINT` to the account endpoint and `S3_REGION="auto"`.
- **Functions**: `uploadFile`, `getFile`, `getFileInfo`, `fileExists`, `deleteFile`, `deleteFiles`, `deleteFolder`, `listFiles`, `copyFile`, `moveFile`, `getUploadUrl` (presigned PUT), `getDownloadUrl` (presigned GET), `getPublicUrl`, `createFileKey`.
- Generate keys server-side with `createFileKey` and check the session before you sign an upload URL. Never accept a key from the client.
- Use `getUploadUrl` for browser uploads, so files go straight to the bucket instead of through the 4.5 MB function body limit. The bucket needs a CORS rule that allows `PUT` from the app origin.

### Blog system

- **Content**: MDX files in `src/app/blog/posts/`. Dynamic routes in `[slug]` render individual posts; `getBlogPosts()` fetches all.
- **Parser**: `src/app/blog/utils.ts` reads MDX with `gray-matter`; frontmatter is validated with Zod at build time, so invalid frontmatter fails the build.
- **Frontmatter**: `title`, `description`, `publishedAt` required; `updatedAt`, `image` (`{src, alt}`), `tags`, `canonical`, `draft`, `noindex`, `author` optional.
- **Drafts**: `draft: true` excludes a post from listings, RSS, and the sitemap.
- **Related posts**: computed from shared tags via `getRelatedBlogPosts`, shown below each post.
- **SEO**: each post emits BreadcrumbList + BlogPosting JSON-LD, a canonical URL, and OG/Twitter tags.
- **Rendering**: `next-mdx-remote` with `remark-gfm`; custom components in `src/components/mdx.tsx` (including `YouTubeEmbed`). Syntax highlighting via `sugar-high`. RSS at `/rss`.

### Docs system

- **Content**: Markdown in `src/app/docs/content/` (guides in `content/guides/`). Frontmatter: `title`, `description`.
- **Navigation**: new pages must be registered in `src/app/docs/config.ts`, which drives the sidebar, breadcrumbs, guides index, and sitemap. An unregistered file 404s silently.
- **Parser**: `src/lib/mdx-utils.ts` (shared frontmatter/heading helpers); `src/app/docs/utils.ts` reads doc pages.
- **Layout**: `src/app/docs/layout.tsx` — sidebar, mobile nav, and a per-page table of contents built from h2/h3 headings.
- **Routes**: `/docs`, `/docs/[slug]`, `/docs/guides`, `/docs/guides/[slug]`.

### UI components

- **Shadcn/ui** primitives in `src/components/ui/` (config in `components.json`).
- **Styling**: Tailwind v4 with a custom theme. **Icons**: Heroicons, Lucide React, Tabler Icons.
- **Dark mode**: `next-themes` with the ThemeProvider in the root layout.
- **Code quality**: Ultracite (a Biome preset), configured in `biome.jsonc`. The scripts call the locally installed binaries (`ultracite`, `prisma`) rather than `pnpx`, which is `pnpm dlx` and would download a floating version instead of the pinned one — keep it that way, or CI stops testing the versions the lockfile pins.

## Environment Variables

See `.env.sample` for the complete list. Key variables:

- **App**: `NEXT_PUBLIC_PROJECT_NAME`, `NEXT_PUBLIC_BASE_URL`, `NEXT_PUBLIC_META_DESCRIPTION`.
- **Database**: `DATABASE_URL` (PostgreSQL connection string).
- **Auth**: `BETTER_AUTH_SECRET` (generate with `pnpm exec auth secret`), `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
- **AWS**: `AWS_SES_*` for transactional email.
- **Stripe**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (required whenever `STRIPE_SECRET_KEY` is set — startup throws otherwise), and the three `STRIPE_PRICE_ID_*` values.

## Coding Style & Naming Conventions

- Stack: TypeScript (`strict: true`), React 19, Next.js App Router.
- Formatting: 2-space indentation, spaces (not tabs), Biome via Ultracite.
- Use path aliases where helpful (see above).
- File names are typically kebab-case (for example, `email-auth-form.tsx`); React component exports remain PascalCase.
- Hook files/functions use the `use-` / `useX` pattern.
- Prefer `interface` over `type` for object shapes — Ultracite enforces this.

## Testing Guidelines

- `pnpm test` covers credit granting and spending. It uses `node:test`; there is no other test framework.
- Database tests need `TEST_DATABASE_URL`, pointing at a disposable Postgres migrated with `DATABASE_URL=<same url> pnpm exec prisma migrate deploy`. They are skipped when it is unset, and never use `DATABASE_URL`.
- For database tests, use the helpers in `src/lib/test-database.ts` and import app code dynamically after it.
- Required checks before pushing to `main` or opening a PR: `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.
- For auth, billing, or DB changes, include manual test steps and outcomes in the commit message or PR. Billing changes should be exercised against `pnpm stripe:listen` with a test-mode checkout.
- If adding tests, prefer `*.test.ts`/`*.test.tsx` near the feature or in a local `__tests__` folder.

## Commit & Pull Request Guidelines

- Commit directly to `main` and push it. Don't create feature branches or pull requests unless asked.
- Keep commits focused and written in imperative style (for example, `fix redirect after login issue`).
- For new features, follow `feat: summary of the feature` pattern.
- For dependency updates, follow `Bump <package> from <old> to <new>` when applicable.
- PRs should include: concise summary, linked issue (if any), screenshots for UI changes, and notes on env/schema/migration impact.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
