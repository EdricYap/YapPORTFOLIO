# Edric Yap Portfolio

A space-themed personal portfolio built with Next.js. The public portfolio data and tour-photo gallery are shared through Supabase, so owner edits are visible to every visitor.

The owner editor lets you update your introduction and add custom profile details such as age, education, and interests, alongside projects, skills, and tour photos.

When Supabase is not configured or cannot be reached during local development, edits and uploaded photos are saved in the current browser using IndexedDB, with a notice that they are browser-only. They are not visible to other browsers and may be removed if the browser's site data is cleared. Configure or restore Supabase to publish edits and photos for all visitors. Production does not switch to local storage if shared storage fails.

## Run locally

1. Create or edit `.env.local` in the project root.
2. Create a Supabase project and run [`supabase/setup.sql`](./supabase/setup.sql) in its SQL Editor. This is needed once for shared edits and photos.
3. Add these server-only settings to `.env.local`:

   ```env
   SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-server-only-service-role-key
   PORTFOLIO_EDIT_PIN=your-private-pin
   ```

   Choose any PIN of at least four characters. `.env.local` is ignored by Git; do not commit it or put the service-role key in a `NEXT_PUBLIC_` variable.
4. Start the development server:

   ```bash
   npm install
   npm run dev
   ```

## Deploy

Deploy this Next.js app to a host that supports server-side route handlers, then set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `PORTFOLIO_EDIT_PIN` in the host's server-side project settings and redeploy. The service-role key signs the short-lived owner session and accesses Supabase; it is never sent to the browser. The portfolio record is readable by visitors, while every create, update, upload, and delete is protected by the PIN.

Tour and profile images are placed in the public `portfolio-media` bucket so they can be displayed to visitors. Do not upload private or sensitive images.
