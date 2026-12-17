# Syllivio GCSE for iPhone

This folder contains the Capacitor iOS starter and RevenueCat billing bridge. The web content is copied from the parent project using the sync script.

Read ../PUBLISHING.md for the full setup, including Supabase, App Store Connect, RevenueCat, Apple signing and subscription review.

On a Mac with Node.js and Xcode installed, configure the public settings in ../recall-config.js and the bundle identifier in capacitor.config.json. Then run

    npm install
    npm run copy:web
    npm run ios:add
    npm run ios:sync
    npm run ios:open

Run ios:add only once. After editing the website, run ios:sync again. A signed App Store build requires your Apple Developer team and a configured App Store Connect subscription. Use a staging Supabase project for Apple sandbox testing.
