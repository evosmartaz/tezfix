# Google Play: TezFiks and TezFiks Usta, version 1.0.0

> az: Play Console-u doldurmaq üçün hazır mətnlər və cavablar. Aşağıdakı ardıcıllıqla gedin; «TO CONFIRM» qeydləri
> biznes qərarı və ya yoxlama tələb edən yerlərdir.

| App | Package | Category |
|---|---|---|
| TezFiks (customers) | `az.tezfiks.app` | House & Home |
| TezFiks Usta (handymen and company teams) | `az.tezfiks.usta` | Business |

## Files

| File | What it is for |
|---|---|
| [listing.md](listing.md) | Store listing for both apps in az (default), ru and en: app name, short and full description, 1.0.0 release notes, each with its character count; store settings (category, tags, contact); 6 screenshot ideas with az captions; feature graphic text |
| [data-safety.md](data-safety.md) | Data safety form, per app: overview questions, every data type (collected, shared, ephemeral, required, purposes), service providers, retention, TO CONFIRM list |
| [app-content.md](app-content.md) | All other App content declarations: privacy policy, app access (review login and test steps), ads, content rating, target audience, news, COVID-19, government, financial features, health, account deletion, advertising ID, foreground service (TezFiks Usta only), permission justifications |
| [graphics/](graphics/) | 512 × 512 icons and 1024 × 500 feature graphics for both apps |
| [screenshots/](screenshots/) | Phone screenshots, 1080 × 1920, demo data: `customer/01..06`, `pro/01..05` (which ones to upload and which to retake for the free launch: listing.md 1.4 and 2.4) |
| `TezFiks-Usta-foreground-service-demo.mp4` | Foreground service demo video (56 s), stored next to the plan PDF outside the repository (10 MB); upload it to YouTube as Unlisted (app-content.md 14) |

## Order to fill the Play Console

Do TezFiks first, then TezFiks Usta (same steps).

1. **Prepare** (see the checklist below): 1.0.0 release bundles, server out of demo mode with the review login, legal
   pages live.
2. **Create the app**: name from listing.md, default language Azerbaijani (`az-AZ`), App, Free, accept the declarations.
3. **Upload the AAB to Internal testing** (Play App Signing on). The foreground service and advertising ID sections of
   App content read this bundle.
4. **App content** (Policy and programs → App content): follow app-content.md sections 1 to 14; for Data safety use
   data-safety.md.
5. **Store settings**: category, tags, contact e-mail and website (listing.md, "Store settings").
6. **Main store listing**: az-AZ texts, then the ru-RU and en-US translations, icon, feature graphic and at least 4 phone
   screenshots (listing.md).
7. **Closed testing**, if Play asks for it: personal developer accounts created after 13 November 2023 must run a closed
   test with at least 12 opted-in testers for 14 days in a row before they can apply for production (TO CONFIRM the
   account type; organisation accounts are exempt).
8. **Countries**: Azerbaijan (TO CONFIRM other countries).
9. **Production release**: the 1.0.0 AAB, release notes from listing.md, send for review.

## Checklist before the first upload

- [x] Version: both `app.config.ts` files are at `1.0.0`, `versionCode: 4`. Raise `versionCode` before every later upload.
- [ ] Build both bundles with the release key: `scripts/android-release-bundle.sh customer|pro`
      ([android-release-signing.md](../android-release-signing.md), section 2b). The script sets the production API URL
      and the terms/privacy links itself, and stops on a debug signer, a missing API URL or a questionable permission
      (including `AD_ID`). It needs `EXPO_PUBLIC_MAPBOX_TOKEN` (`pk.*`) and `google-services.json` for push.
- [ ] Server: `DEMO_MODE=false`, e-mailed login codes (`EMAIL_OTP_CHANNEL=smtp` + `SMTP_*` / `MAIL_FROM`, SPF/DKIM for
      the sender domain; README "Status"), `PUSH_PROVIDER=fcm`, `OTP_REVIEW_EMAIL` / `OTP_REVIEW_CODE`, review account
      prepared (app-content.md 2.1). Since 2026-12-07 the apps log in by e-mail only; WhatsApp is not needed.
- [ ] Public pages live: `/tezfix/privacy`, `/tezfix/terms`, `/tezfix/delete-account`, with the `LEGAL_*` company details.
- [ ] AAB manifests: no `AD_ID`, no `READ_MEDIA_*`, location foreground service only in TezFiks Usta (app-content.md 13, 15).
- [ ] Payments: decided 2026-12-10, the first release is a **free launch** (cash only, no platform fee), because no
      payment provider is live and admin top-ups work only in demo mode. listing.md and app-content.md are already
      written for it. Still to do when the server leaves demo mode: in the admin panel (Settings) set `requestFee`,
      `emergencyFeePerSlot`, `cancelPenalty`, `penaltyCompensation`, `b2bFeePerWorkerDay` and `lowBalanceThreshold`
      to 0. The cancel penalty must be 0 too: a penalty leaves a debt the customer cannot pay, and a customer in debt
      cannot order. The API side is covered by `apps/api/test/b3/zero-fee.spec.ts`. The apps hide card payment,
      top-ups and fee texts when `/config/public` says `cardPayments: false` and the fees are 0, so the bundles must
      be built from a commit that has that change (the 2026-12-10 bundles built from `ddb9cc1` do not have it).
      Retake the screenshots listed in listing.md 1.4 and 2.4.
- [x] Foreground service demo video recorded (app-content.md 14). Still to do: upload it (YouTube, Unlisted) and paste the link.
- [x] Screenshots and feature graphics ready (`screenshots/`, `graphics/`).

## Main TO CONFIRM items

Each file ends with its full list. The ones that can block the release:

1. Payment provider: not needed for the first release (free launch, see the checklist). It returns as a blocker for
   the release that turns on fees or card payments.
2. Review login on production and a way for reviewers to see the job flow (app-content.md, TO CONFIRM 2 and 3).
3. HTTPS API URL and legal page links in the release builds.
4. Developer account type (closed testing requirement) and target countries.
