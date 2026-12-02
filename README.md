# Gratux Marketplace

Next.js 16 (App Router) marketplace, registry API and admin panel for **gratux.studic.in**.
The API runs as Vercel serverless functions. Package files are stored in Cloudflare R2,
extension metadata and download counters in MongoDB via Mongoose.

## Compatibility with the app

| Piece | Matches |
| --- | --- |
| `GET /api/v1/registry` | Same JSON as the bundled `assets/extensions/registry.json`, parsed by `LocalAssetRegistryProvider.parse` unchanged |
| Package link | Absolute https `…/api/v1/packages/<id>/<version>.gxpkg` (counts the download, 302 to Cloudflare R2; legacy `.gxp` links still work) |
| `hash` | `sha256:<hex>` of the exact `.gxpkg` bytes, verified by `ExtensionInstaller.installZip` before extraction |
| Upload validation | Port of `ManifestParser`, `Permissions`, `Versions` and the installer's zip rules (`lib/gratux.ts`, `lib/package.ts`): id pattern, semver, `engines.gratux` vs SDK 1.0.0, the 27 known permissions, entry file present, `platform.arch`, max 2000 entries / 32 MB total / 8 MB entry, no unsafe paths |
| Listing metadata | Read from `gratux.json` when present (`categories`, `repository`, `icon`, `longDescription`); the admin panel can still override it |
| Yanked / draft | Hidden from the registry and not downloadable |

The Android side is `RemoteRegistryProvider` + `CompositeRegistryProvider`
(`app/src/main/java/com/gratux/extensions/RemoteRegistryProvider.kt`), wired in `MainScreen.kt`.
The app shows the bundled extensions plus the marketplace, and caches the last marketplace
response (with its ETag) so the list still works offline.

## What moves through the marketplace

The marketplace is both the catalogue API **and** the package download endpoint, but the
two paths are deliberately different:

| Step | Size | Path |
| --- | --- | --- |
| Catalogue | Small JSON (all listings, no package bytes) | App → `GET /api/v1/registry` (ETag/304, cached on device) |
| Package download | Up to 32 MB (the app's install limit) | App → `GET /api/v1/packages/<id>/<version>.gxpkg` → **302 redirect** → Cloudflare R2 custom domain |
| Admin upload | Up to 4.4 MB | Browser → `POST /api/admin/upload` → Cloudflare R2 |
| Bulk import | Up to the app's 32 MB limit per package | `npm run import:bundled` → `lib/publish.ts` → Cloudflare R2 |

So the registry API does **not** carry package bytes. The download function only counts the
download and redirects; the actual big file is served by R2 through the public custom domain. In
local development (no R2 credentials) the same route streams `./.data/packages` itself. The app
always checks the SHA-256 from the registry, so the storage host does not need to be trusted.

Metadata (listing fields, releases, download counters) lives in MongoDB. The package bytes do
not: they stay in R2/local storage, so the database is small and fast to query.

## Import all bundled packages

The app ships five sample packages. Import them (and any future package in the bundled
registry) with:

```bash
npm run import:bundled
# or point at another checkout / registry.json
npm run import:bundled -- --registry ../gratux/app/src/main/assets/extensions/registry.json
# inspect without writing
npm run import:bundled -- --dry-run
```

The script reads `gratux.json` metadata (categories, repository, long description), verifies
each package's SHA-256 against the registry, skips a version that is already imported with the
same hash, and refuses to overwrite a version whose bytes changed (bump `version` in
`gratux.json`). It uses the same storage env as the running site; without MongoDB/R2 env it
writes to `./.data`. If a release still points at local disk (or an old storage host), the
script re-uploads it to R2 without changing the hash.

## Deploy on Vercel

1. Push this folder as its own repo (or set it as the project root) and import it in Vercel.
2. Add storage:
   - **Cloudflare R2**: create bucket `gratux`, attach the custom domain `api.gratux.studic.in`,
     then create an R2 API token with Object Read & Write. Set `R2_ENDPOINT` (or `R2_ACCOUNT_ID`),
     `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` and `R2_PUBLIC_BASE_URL`.
   - **MongoDB Atlas**: create a database/user and set `MONGODB_URI` to the connection string
     (the database name in the URI, e.g. `.../gratux`, is used automatically).
3. Set environment variables: `ADMIN_PASSWORD`, `SESSION_SECRET` (`openssl rand -hex 32`),
   `SITE_URL=https://gratux.studic.in`, plus the MongoDB and R2 values above.
4. Add the domain `gratux.studic.in` to the project.
5. Open `/admin`, sign in, upload a `.gxpkg` (or run `npm run import:bundled`).

See `.env.example`. Without MongoDB/R2 storage the app falls back to `./.data` for local
development only (it refuses to do that on Vercel and shows a clear error).

## Local development

Requires Node.js 20.19+ (Next.js 16 + Mongoose 9). The marketplace dependencies are pinned to the
current Next.js 16 / React 19 line.

```bash
npm install
cp .env.example .env.local   # set ADMIN_PASSWORD, SESSION_SECRET, MONGODB_URI and R2_*
npm run dev                  # http://localhost:3000
npm test                     # compatibility self-test (no dependencies)
```

## Making a package

A `.gxpkg` (legacy `.gxp`) is a zip with `gratux.json` at the root (or inside a single wrapper
folder):

```bash
cd my-extension && zip -r ../my-extension.gxpkg gratux.json dist
```

Upload it in `/admin`. The id, name, version, publisher and permissions come from the manifest;
bump `version` for every new upload. Listing metadata can be embedded in `gratux.json`
(`categories`, `repository`, `icon`, `longDescription`) or edited in the admin panel.

## Admin panel

- `/admin` – stats, upload form, extension list
- `/admin/extensions/<id>` – listing metadata, publish/verify toggles, yank / restore / delete releases, delete extension
- Auth: one shared password, HMAC-signed httpOnly session cookie (12 h), CSRF origin check on admin API writes.
- Uploads through the admin panel are limited to 4.4 MB (Vercel serverless request-body limit).
  Use `npm run import:bundled` or the R2 dashboard for bigger packages; the app accepts up to 32 MB.

## API

| Route | |
| --- | --- |
| `GET /api/v1/registry?q=&category=` | Registry (ETag, `s-maxage=60`) |
| `GET /api/v1/extensions/<id>` | One registry entry |
| `GET /api/v1/packages/<id>/<version>.gxpkg` | Download (`.gxp` also accepted) |
| `POST /api/admin/upload` | multipart: `file` (`.gxpkg`/`.gxp`), `notes`, `categories`, `publish` |
| `PATCH/DELETE /api/admin/extensions/<id>` | Listing metadata / delete |
| `PATCH/DELETE /api/admin/extensions/<id>/releases/<version>` | Yank, restore, delete |
