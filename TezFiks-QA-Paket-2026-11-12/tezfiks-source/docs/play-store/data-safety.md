# Data safety: Play Console answers for TezFiks and TezFiks Usta

> az: Hər tətbiq üçün ayrıca doldurulan «Data safety» formasının cavabları. Cavablar məxfilik siyasəti ilə
> (https://evosmart.az/tezfix/privacy) uzlaşdırılıb; formada nəyisə dəyişsəniz, siyasəti də yeniləyin.

Where: **Play Console → Policy and programs → App content → Data safety**. Fill the form once per app (TezFiks
`az.tezfiks.app`, TezFiks Usta `az.tezfiks.usta`). The answers below follow the form's order: overview questions, then the
data types, then for each selected type the "data usage and handling" questions.

The answers were checked against the code (`apps/api/prisma/schema.prisma`, `apps/*/app.config.ts`, the upload whitelist in
`apps/api/src/modules/files/files.service.ts`) and against the privacy policy and deletion page texts in
`packages/i18n/locales/*/legal.json`. Play compares the form with the privacy policy: keep them in step.

## How the words are used

- **Collected**: the data leaves the device (to the TezFiks server or to a service provider acting for TezFiks). Data that
  stays on the phone is not collected, for example the check whether Google Maps or Waze is installed.
- **Shared**: transferred to a third party. Under Play's definition these transfers are **not** sharing, so every
  "Shared" answer below is **No**:
  - transfers to **service providers** that process data on TezFiks's behalf (section 4);
  - transfers the user starts and expects: the customer's name, photo and order address shown to the assigned handyman,
    the handyman's name, photo and live position shown to the customer, chat messages, and phone numbers after the contact
    unlock (handyman about 5 minutes away; only if the user added a number). Phone numbers never appear in offers, lists or
    push payloads, and e-mail addresses are never shown to the other side of a job;
  - disclosures required by law.
- **Ephemeral**: processed in memory only to serve the request and not stored.
- **Required**: the user cannot use the app's main function without it. **Optional**: the user can choose.
- Purposes use Play's list: App functionality, Analytics, Developer communications, Advertising or marketing, Fraud
  prevention / security / compliance, Personalization, Account management. TezFiks never uses Analytics, Advertising or
  marketing, or Personalization: there is no ads, analytics or crash-reporting SDK, and no data is sold.

---

## 1. Overview questions (same answers for both apps)

| # | Question in the form | Answer | Note |
|---|---|---|---|
| 1 | Does your app collect or share any of the required user data types? | **Yes** | |
| 2 | Is all of the user data collected by your app encrypted in transit? | **Yes** | API, uploads and live updates use HTTPS / WSS (TLS); map tiles are loaded over HTTPS. TO CONFIRM: the release AAB is built with `EXPO_PUBLIC_API_URL=https://evosmart.az/tezfix/api`. The default in `app.config.ts` is a development `http://` URL, and the cleartext exception covers only that development host. |
| 3 | Which of the following methods of account creation does your app support? | **Username and other authentication** | The e-mail address is the user name, the 6-digit one-time code sent to it by e-mail is the other authentication. If the form shows "Other" with a text box instead, write: "E-mail address and a one-time code sent by e-mail". No passwords, no OAuth. The phone number is an optional contact detail, not a login. |
| 4 | Delete account URL | **https://evosmart.az/tezfix/delete-account** | Public page, no login needed. It names both apps, the in-app steps, the e-mail request route, what is deleted and what is kept and why. |
| 5 | Do you provide a way for users to request that their data is deleted? | **Yes** | In the app: Profile → Delete account (both apps). Without the app: e-mail request described on the page above. |
| 6 | Do you provide a way for users to request that some or all of their data is deleted, without requiring them to delete their account? | **No** (TO CONFIRM) | Users can delete saved addresses and change their profile photo in the app, but there is no general "delete my data, keep my account" request. Answer Yes only if support handles such e-mail requests. |
| 7 | Independent security review (optional badge) | Skip | No MASA review was done. |

---

## 2. TezFiks (customers): `az.tezfiks.app`

### 2.1 Data types: collected / shared, ephemeral, required, purposes

| Category | Data type | Collected | Shared | Ephemeral | Required / optional | Purposes | What it is in TezFiks |
|---|---|---|---|---|---|---|---|
| Location | Approximate location | **Yes** | No | No | Optional | App functionality | The app requests `ACCESS_COARSE_LOCATION`; on Android 12+ the user may grant only "Approximate". Then that position centres the map and pre-fills the order address. |
| Location | Precise location | **Yes** | No | No | Optional | App functionality | Device position when the customer creates a request: the address pin and the search for nearby handymen. Not tracked afterwards, never in the background. The address can be searched or picked on the map instead: with the permission denied the address picker shows a notice and keeps the search (`apps/customer/src/components/AddressPicker.tsx`). |
| Personal info | Name | **Yes** | No | No | Required | App functionality, Account management | First and last name (required at profile setup), shown to the assigned handyman. Business accounts also give a contact person. |
| Personal info | Email address | **Yes** | No | No | Required | App functionality, Account management | Login identifier (since 2026-12-07): the user types it on the sign-in screen and receives the 6-digit login code there. Stored trimmed and lower-cased. Passed to the e-mail delivery provider (a service provider, section 4) only to deliver the code. Never shown to the handyman. Deleted with the account. |
| Personal info | User IDs | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | Internal account ID tied to the e-mail address. |
| Personal info | Address | **Yes** | No | No | Required | App functionality | The address of each order (needed to order) and saved addresses (saving is optional). |
| Personal info | Phone number | **Yes** | No | No | Optional | App functionality | Optional contact number the user adds in Profile (Azerbaijani mobile, not verified, one account per number). Not used to log in. Shown to the assigned handyman only after the contact unlock; without it the two sides use the in-app chat. |
| Personal info | Race and ethnicity | No | | | | | |
| Personal info | Political or religious beliefs | No | | | | | |
| Personal info | Sexual orientation | No | | | | | |
| Personal info | Other info | **Yes** | No | No | Optional | App functionality, Account management | Business accounts only: company name, VÖEN (tax ID), legal form, contact person. |
| Financial info | User payment info | **No** (TO CONFIRM) | | | | | Card numbers are typed on the payment provider's checkout page, not in the app; TezFiks receives only the payment status. If the chosen provider returns a masked card or a saved-card token that the app shows, change this to Yes, Optional, App functionality. |
| Financial info | Purchase history | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | Orders with final prices (labour + materials), payment method and status, tips, emergency and cancellation fees, guarantee claims. Kept anonymised after account deletion for accounting and disputes. |
| Financial info | Credit score | No | | | | | |
| Financial info | Other financial info | **Yes** | No | No | Optional | App functionality, Account management | The customer balance: top-ups, amounts held on it (for example the emergency fee, refunded if no handyman is found) and refunds. |
| Health and fitness | Health info, Fitness info | No | | | | | |
| Messages | Emails | No | | | | | The app does not read the user's mailbox. The login code is e-mailed and the user types it (the address itself is declared under Personal info). |
| Messages | SMS or MMS | No | | | | | The app does not read SMS. |
| Messages | Other in-app messages | **Yes** | No | No | Optional | App functionality, Fraud prevention / security / compliance | Chat with the handyman of an order. Kept (anonymised) after account deletion to settle disputes, as the privacy policy says. |
| Photos and videos | Photos | **Yes** | No | No | Optional | App functionality, Account management | Profile photo (optional), photos attached to a request, dispute and guarantee photos, and the photo used in "Find by photo" (sent to Anthropic, a service provider, only to suggest a category). EXIF data, GPS included, is removed on upload. |
| Photos and videos | Videos | No | | | | | Uploads accept images only (JPEG, PNG, WebP, HEIC). |
| Audio files | Voice or sound recordings, Music files, Other audio files | No | | | | | `RECORD_AUDIO` is blocked; the camera is configured without the microphone. |
| Files and docs | Files and docs | No | | | | | |
| Calendar | Calendar events | No | | | | | |
| Contacts | Contacts | No | | | | | |
| App activity | App interactions | No | | | | | No analytics SDK. The server keeps only the order records declared above. |
| App activity | In-app search history | **Yes** | No | **Yes** | Optional | App functionality | Address search text, passed by the TezFiks server to Google (or Mapbox Search) to find the address, and not stored: the access log drops query strings and the error log keeps only the path (`apps/api/src/bootstrap.ts`, `common/http/error.filter.ts`). |
| App activity | Installed apps | No | | | | | |
| App activity | Other user-generated content | **Yes** | No | No | Optional | App functionality, Fraud prevention / security / compliance | Request descriptions, ratings and reviews, dispute and guarantee claim texts, B2B project descriptions. |
| App activity | Other actions | No | | | | | Order steps (create, cancel, confirm price) are covered by Purchase history. |
| Web browsing | Web browsing history | No | | | | | |
| App info and performance | Crash logs, Diagnostics, Other app performance data | No | | | | | No crash-reporting or performance SDK. |
| Device or other IDs | Device or other IDs | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | Push token (Firebase Cloud Messaging), a random installation ID created by the app (not the Android ID, not the advertising ID), IP address and user agent of login sessions, app and OS version stored with the device record. |

### 2.2 Summary that Play will show (check it after saving)

Collected: Location, Personal info, Financial info, Messages, Photos, App activity, Device or other IDs. Shared: no data
shared with third parties. Encrypted in transit: yes. Deletion: users can request deletion.

---

## 3. TezFiks Usta (handymen and company teams): `az.tezfiks.usta`

### 3.1 Data types: collected / shared, ephemeral, required, purposes

| Category | Data type | Collected | Shared | Ephemeral | Required / optional | Purposes | What it is in TezFiks Usta |
|---|---|---|---|---|---|---|---|
| Location | Approximate location | **Yes** | No | No | Required | App functionality | The app requests `ACCESS_COARSE_LOCATION`; declared because on Android 12+ the user may grant only "Approximate". |
| Location | Precise location | **Yes** | No | No | Required | App functionality, Fraud prevention / security / compliance | Only while online (every 15 s, to send nearby offers) and on the way to an accepted job (every 5 s, shown to the customer with the ETA), through a location foreground service with a persistent notification. No `ACCESS_BACKGROUND_LOCATION`. Not collected while offline. Company managers see their online workers on the dispatch map; TezFiks admins can see online handymen. "Arrived" is accepted only within 500 m of the address (default of `arrivalMaxDistanceM`), which also prevents false arrivals. The base location picked on the map for the service area is stored too. |
| Personal info | Name | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | First and last name, shown to customers; for solo handymen checked against the ID document. |
| Personal info | Email address | **Yes** | No | No | Required | App functionality, Account management | Login identifier: the 6-digit login code is e-mailed to it through the e-mail delivery provider (a service provider). Never shown to customers; TezFiks admins and, for company workers, their company manager see it. Deleted with the account. |
| Personal info | User IDs | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | Internal account ID tied to the e-mail address. |
| Personal info | Address | **Yes** | No | No | Required | App functionality | Base location of the work profile (centre of the service radius, picked on the map) and the company base address. Both onboarding forms require it (`OnboardSoloBodySchema.base`, company `base`). Deleted with the account. |
| Personal info | Phone number | **Yes** | No | No | Optional | App functionality | Optional contact number added in Profile (not verified, not a login). Visible to the customer only after the contact unlock; without it the two sides use the in-app chat. |
| Personal info | Race and ethnicity, Political or religious beliefs, Sexual orientation | No | | | | | |
| Personal info | Other info | **Yes** | No | No | Required | Account management, Fraud prevention / security / compliance | Solo handymen's identity check: date of birth, last 4 digits of the document number, document expiry date. Work profile: trades and service radius. Companies: name, VÖEN (tax ID), legal form. Company workers who join by invite do not go through the ID check. |
| Financial info | User payment info | **Yes** | No | No | Optional | App functionality, Account management | Payout card number or IBAN and the holder's name, typed in the app to receive payouts. The server keeps only the masked number and the name. Card details for balance top-ups are typed on the payment provider's page and are not collected by the app. |
| Financial info | Purchase history | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | Balance top-ups, the flat 10 AZN platform fee per accepted job and its refunds, jobs with final prices and payment method. |
| Financial info | Credit score | No | | | | | |
| Financial info | Other financial info | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | Balance, held amounts, earnings and payouts (append-only ledger, kept anonymised after deletion for accounting). |
| Health and fitness | Health info, Fitness info | No | | | | | |
| Messages | Emails, SMS or MMS | No | | | | | The login code arrives by e-mail and the user types it; the app reads neither the mailbox nor SMS. |
| Messages | Other in-app messages | **Yes** | No | No | Optional | App functionality, Fraud prevention / security / compliance | Chat with the customer of a job; kept anonymised after deletion for disputes. |
| Photos and videos | Photos | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | Solo handymen: ID card front and back, selfies for the face check (front, head turn, blink) and trade proof photos. These are visible only to TezFiks admins, every view is logged, they are deleted 30 days after the approval or rejection, and they are never sent to the AI provider. Everyone: profile photo, work report photos, dispute photos; companies: company documents (uploaded as images). EXIF and GPS are removed on upload. |
| Photos and videos | Videos | No | | | | | Images only. |
| Audio files | all three types | No | | | | | |
| Files and docs | Files and docs | No | | | | | Company documents are uploaded as images. TO CONFIRM: if PDFs are ever accepted, declare Files and docs. |
| Calendar | Calendar events | No | | | | | |
| Contacts | Contacts | No | | | | | |
| App activity | App interactions | No | | | | | No analytics SDK. |
| App activity | In-app search history | No | | | | | TezFiks Usta has no server address search: the base is picked on the map. Only the customer app calls the geo search endpoints. |
| App activity | Installed apps | No | | | | | The app checks on the phone whether Google Maps or Waze can open the route; the result is not sent anywhere. |
| App activity | Other user-generated content | **Yes** | No | No | Optional | App functionality, Fraud prevention / security / compliance | Ratings of customers, work report notes, dispute texts, quotes for B2B projects. |
| App activity | Other actions | **Yes** | No | No | Required | App functionality, Fraud prevention / security / compliance | Online / offline status, answers to offers (accepted, declined, missed) and job steps (on my way, arrived), used for dispatch and for the rules in the Terms. |
| Web browsing | Web browsing history | No | | | | | |
| App info and performance | Crash logs, Diagnostics, Other app performance data | No | | | | | |
| Device or other IDs | Device or other IDs | **Yes** | No | No | Required | App functionality, Account management, Fraud prevention / security / compliance | Push token (Firebase Cloud Messaging), random installation ID created by the app, IP address and user agent of login sessions, app and OS version. |

### 3.2 Summary that Play will show (check it after saving)

Collected: Location, Personal info, Financial info, Messages, Photos, App activity, Device or other IDs. Shared: no data
shared with third parties. Encrypted in transit: yes. Deletion: users can request deletion.

---

## 4. Service providers (processing for TezFiks, therefore not "sharing")

These must stay listed in the privacy policy (section "Məlumatları kimlərlə paylaşırıq" / "Who we share data with").

| Provider | What it receives | App | Why |
|---|---|---|---|
| E-mail delivery provider (the SMTP service in `SMTP_HOST`, for example Gmail, Brevo, Resend or Amazon SES) | E-mail address, one-time code | both | Delivering login codes |
| Google (Maps Platform, server key) | Address search text, addresses, coordinates | both (search: customer app) | Address search, geocoding, routes and ETA |
| Google (Firebase Cloud Messaging) | Push token, notification text (never phone numbers) | both | Push notifications |
| Mapbox | The device's IP address and the map area viewed (tile requests); address search text when Mapbox Search is used instead of Google | both | Map tiles, fallback address search |
| Anthropic | The photo chosen in "Find by photo" | customer app only | Suggesting a service category; optional, never ID photos |
| Hosting / server provider | All stored data | both | Running the service (TO CONFIRM: name it in the privacy policy if required) |
| Payment provider (not chosen yet) | What the provider's checkout page collects | both | Card payments and balance top-ups, once enabled |

Opening the route in Google Maps or Waze passes the destination to that app at the user's tap. That is the user's own
action, not collection or sharing by TezFiks.

The map is drawn by MapLibre (no Mapbox SDK telemetry, no Google Maps SDK in the apps).

---

## 5. Retention and deletion (must match the deletion page)

- Account deletion (in the app, immediate): e-mail address, phone number, first and last name and profile photo are
  deleted (the phone becomes a tombstone, the e-mail is cleared, so the address can sign up again as a new account); the
  account is anonymised; devices and sessions are deleted; saved addresses and a business customer's contact person are deleted;
  a handyman's base and last known location are deleted; uploaded files are deleted, except work report photos, dispute
  photos and company documents.
- Kept in anonymised form after deletion, for accounting, legal duties and disputes: order history, ratings and reviews,
  chats of past orders, balance and ledger records, work report and dispute photos, company documents.
- Identity check images (ID card, selfies, trade proof): deleted 30 days after the approval or rejection in every case.
- Deletion is refused while the user has an active job or an open request, or is the only active manager of a company
  with work in progress; the app says so and the deletion page explains what to do.
- E-mail requests (without the app): the user writes from (or names) the e-mail address of the account, support confirms
  ownership by sending a code to that address, then the account is deleted within 30 days.

---

## 6. TO CONFIRM (answers that depend on business or build decisions)

1. **Payment provider.** Not chosen yet; in-app payments are test-mode only today. Confirm that card numbers are typed on
   the provider's own checkout page (in a browser tab or the provider's page, not in a TezFiks screen). If the app ever
   shows saved or masked customer cards, declare Financial info → User payment info for TezFiks. Add the provider's name
   to the privacy policy when it is chosen.
2. **HTTPS in the release build.** Build both AABs with `EXPO_PUBLIC_API_URL=https://evosmart.az/tezfix/api`, otherwise
   the answer "encrypted in transit: Yes" is false.
3. **Push provider in production.** The answers assume `PUSH_PROVIDER=fcm` (Firebase Cloud Messaging). If the Expo push
   service is used instead, add Expo as a service provider in the privacy policy.
4. ~~Address search is not logged~~ checked in the code: query strings are not logged (see the table).
5. ~~Ordering without location~~ checked: the customer can search the address or pick it on the map.
6. ~~Base address of handymen~~ checked: both onboarding forms require it, so Address is Required for TezFiks Usta.
7. ~~Address search in TezFiks Usta~~ checked: none; only the customer app searches addresses.
8. **Partial deletion.** Overview question 6 is answered No; change it if support deletes single data items on request.
9. **Company documents.** Declared as photos because uploads accept images only. If PDFs are added, declare Files and docs.
10. **Hosting provider name** in the privacy policy, if your legal adviser wants processors named one by one. The same
    goes for the e-mail delivery provider: the policy says "an e-mail delivery provider"; name it (for example Brevo or
    Google) once `SMTP_HOST` is chosen, if the adviser wants that.
11. **Login by e-mail (2026-12-07).** The apps offer only e-mail login; the old phone + WhatsApp endpoint stays in the API
    for old app versions but is not offered, and production runs it with `OTP_CHANNEL=console` (nothing is sent through
    Meta). If the WhatsApp channel is ever turned on again, add Meta back as a service provider here and in the privacy
    policy.
