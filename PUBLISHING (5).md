# Publish Syllivio GCSE

This guide covers a website with paid subscriptions and an iPhone app. You need accounts with the providers below. Prices, tax and eligibility rules may change. Review the linked official instructions before launch.

## 1. Put the code on GitHub

1. Install GitHub Desktop and create a repository for the public code.
2. Use the RecallGCSE public ZIP provided with this project, or open the project folder in GitHub Desktop. The private seed is excluded by the Git ignore rules. Check the files shown before committing.
3. Commit and publish the repository. You can keep it private while setting up.
4. Store the separately supplied content_seed.sql somewhere secure. Place it at supabase/private/content_seed.sql in your local project folder. Never upload this file, API keys, or the private starter-subjects.json to a public repository. Manual browser uploads can bypass Git ignore rules.

GitHub Desktop instructions
https://docs.github.com/en/desktop

## 2. Set up Supabase

1. Create a project at https://supabase.com/dashboard. Record the project reference, project URL and public publishable or anon key from the project settings.
2. Edit recall-config.js with the project URL without a trailing slash and the public key. Leave the Apple key blank until step 6. Never put server secrets in this file.
3. Install Node.js and use the Supabase CLI from a terminal in the project folder. The following commands sign in, link the project and apply the database migrations.

    npx supabase login
    npx supabase link --project-ref YOUR_PROJECT_REF
    npx supabase db push --remote

4. Import the private seed into the linked database. The seed can be applied again to update the included content.

    npx supabase db query --remote --file supabase/private/content_seed.sql

5. In Authentication settings, set the Site URL to your final HTTPS website address. Add the same address to the allowed redirect URLs. Keep email confirmation enabled and configure a production email provider for sign-in messages. The app uses email and password accounts.

CLI guide
https://supabase.com/docs/guides/local-development/cli/getting-started
https://supabase.com/docs/guides/functions

## 3. Configure server secrets

Copy supabase/functions/.env.example to supabase/functions/.env locally. Fill in your own values. This file is ignored by Git. Set APP_URL to the final HTTPS website address without a trailing slash. Supabase supplies its own server URL and service key to hosted functions.

    npx supabase secrets set --env-file supabase/functions/.env
    npx supabase functions deploy

These functions validate user tokens or provider webhook credentials on the server. Keep the service key and all provider secrets private. Rotate any key that has been exposed.

## 4. Set up web payments

1. Create a Stripe account. In Stripe, create a recurring GBP price of £2 per month with no trial. Put its price ID and your server secret key in the local environment file.
2. Create a webhook endpoint at https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-webhook . Subscribe to checkout.session.completed and customer.subscription.created, customer.subscription.updated and customer.subscription.deleted. Put the endpoint signing secret in STRIPE_WEBHOOK_SECRET.
3. Enable the Stripe customer portal and subscription cancellation. Set the portal return address to your website.
4. Start in Stripe test mode with test keys, a test price and matching webhook secret. Configure a separate live price, keys and webhook for production. The checkout function checks the price and rejects a trial.
5. Set the secrets again and deploy the functions after changes.

Stripe setup
https://docs.stripe.com/checkout/quickstart
https://docs.stripe.com/webhooks
https://docs.stripe.com/customer-management

## 5. Set up the AI server

1. Create an OpenAI API project at https://platform.openai.com/ and configure billing and a spending budget. ChatGPT Plus and API billing are separate.
2. Create a project API key and set OPENAI_API_KEY in the local environment file. OPENAI_MODEL defaults to gpt-4.1-mini and can be changed to a compatible Structured Outputs model.
3. Deploy the functions and secrets again. The server limits each subscriber to three generated decks and twenty marking requests per rolling 24 hours.
4. Marking is an estimate based on the included guidance. Generated cards are drafts. Have a teacher review them before relying on them for exam preparation. Avoid entering personal information.

API documentation
https://platform.openai.com/docs/guides/structured-outputs
https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus

## 6. Set up the iPhone subscription

You need an Apple Developer account, an App Store Connect app and a Mac with Xcode for the iOS build. If you are under the age required to enter developer or payment agreements, ask a parent or guardian to help with the accounts.

1. Choose your own unique bundle identifier. Update app-store/capacitor.config.json and use the same identifier in Apple and RevenueCat.
2. In App Store Connect, create an auto-renewable monthly subscription in a subscription group. Choose the £2 UK price point if available and do not add an introductory offer. Complete the paid agreements, tax and banking setup.
3. Create a RevenueCat project and add your Apple app. Connect the App Store credentials as directed by RevenueCat. Create an entitlement named recall_plus, attach the subscription product and make a current offering with a monthly package.
4. Put the RevenueCat public Apple SDK key in recall-config.js. Put the RevenueCat secret API key in the server environment file. Set a strong random REVENUECAT_WEBHOOK_AUTH value, and configure the RevenueCat webhook to send it as the Authorization header using Bearer authentication. The URL is https://YOUR_PROJECT_REF.supabase.co/functions/v1/revenuecat-webhook .
5. Set up App Store server notifications following RevenueCat's instructions. Keep REVENUECAT_ALLOW_SANDBOX false in production. Use a separate staging backend with this setting true for sandbox purchases and TestFlight.
6. Deploy the secrets and functions to the appropriate backend. On your Mac, open a terminal in app-store and run the following. The add command is needed only when the ios folder does not exist.

    npm install
    npm run copy:web
    npm run ios:add
    npm run ios:sync
    npm run ios:open

7. In Xcode, choose your team and signing settings. Enable In-App Purchase capability. Build for a device and verify sign-in, purchase, restore, cancellation and access expiry in the sandbox.
8. In App Store Connect, complete the app description, screenshots, age rating, privacy disclosures, support URL and subscription information. Provide a working reviewer account and review notes. Upload the signed build from Xcode and submit it for review. Use TestFlight for beta distribution first.

Apple and RevenueCat guides
https://developer.apple.com/programs/
https://developer.apple.com/app-store/review/guidelines/
https://developer.apple.com/help/app-store-connect/
https://www.revenuecat.com/docs/getting-started/installation/capacitor

## 7. Host the website

GitHub stores the code. GitHub Pages restricts commercial SaaS and ecommerce hosting. One option for this app is Cloudflare Pages, subject to its current terms and limits.

1. Connect the GitHub repository to Cloudflare Pages.
2. Set the build command to node scripts/build-web.mjs and the output directory to web-public. This build copies only the public website files.
3. Deploy and use the resulting HTTPS address as APP_URL and the Supabase Auth Site URL. Add a custom domain if desired.
4. Commit changes to the public config and redeploy. Do not put secrets in the repository or static build.

https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
https://developers.cloudflare.com/pages/get-started/git-integration/

## Before launch

- Replace the draft privacy and subscription terms with accurate operator details and support contact. Review data retention, safeguarding and children's privacy requirements with a qualified adviser. Consider the ICO Children's Code.
- Review the curriculum, rights and accuracy for each board and course. Music Technology and other courses can vary considerably. Add your exact options when available.
- Verify free and paid access using separate accounts. Check failed payments, cancellation, renewal, restoration, account deletion and webhook delivery. Apple subscriptions must be cancelled through Apple.
- Set budgets and monitor API usage. Subscription revenue must cover hosting, AI, payment fees, taxes and support.
- The project has not been deployed or signed on your behalf. Configure and verify the live services before accepting customers.

https://ico.org.uk/for-organisations/childrens-code/
