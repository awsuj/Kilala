This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Playwright QA

Playwright tests are grouped under `qa-tests/pages/` by web page, with API-only checks in `qa-tests/api/` and cross-page/live-data checks in `qa-tests/integration/`. Run the full suite with `npm run test:e2e`, or target a page with `npx playwright test qa-tests/pages/reports`.

The suite removes generated QA cardholders and businesses left by runs older than 30 minutes before tests start, and removes newly created QA records in test cleanup. This cleanup is limited to the suite's reserved QA ID and permit prefixes and is available only outside production.

The settings password-change test mutates the shared QA admin account, so it is skipped in the regular parallel run. Run it by itself with `$env:RUN_SHARED_PASSWORD_CHANGE_TEST='1'; npx playwright test qa-tests/pages/settings/settings.spec.ts --project=chromium --workers=1`.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
