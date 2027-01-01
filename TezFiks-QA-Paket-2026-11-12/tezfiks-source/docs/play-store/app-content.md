# App content declarations: TezFiks and TezFiks Usta

Where: **Play Console → Policy and programs → App content**. Fill every section for each app. Play Console forms are in
English, so the answers are in English; the line marked `az:` above each section says in Azerbaijani what it is about.

Some sections appear only after the first app bundle is uploaded to a testing track: **Foreground service permissions**
and the **Advertising ID** check read the bundle's manifest. Upload the 1.0.0 AAB to internal testing first, then finish
this page.

Packages: TezFiks `az.tezfiks.app`, TezFiks Usta `az.tezfiks.usta`.

---

## 1. Privacy policy

> az: Hər iki tətbiq üçün eyni məxfilik siyasəti linki.

| Field | Answer (both apps) |
|---|---|
| Privacy policy URL | `https://evosmart.az/tezfix/privacy` |

The page must be public (no login), an HTML page (not a PDF), readable on a phone, and must name the developer, both apps,
the data collected, the service providers, retention, the deletion route and a contact. The panel serves it from
`packages/i18n/locales/{az,ru,en}/legal.json`; the company details come from `LEGAL_*` in `deploy/.env`.

Play also wants the policy reachable **inside** the app. The login screens link the Terms and the Privacy policy only when
both `EXPO_PUBLIC_TERMS_URL` and `EXPO_PUBLIC_PRIVACY_URL` are set at build time (`app.config.ts`); otherwise they show
plain text. TO CONFIRM: set both for the release builds of both apps.

---

## 2. App access

> az: Google rəyçiləri üçün giriş: xüsusi test e-poçt ünvanı və yalnız həmin ünvan üçün işləyən sabit 6 rəqəmli kod.

Answer: **All or some functionality in my app is restricted** → **Add instructions** (one set per app).

### 2.1 Server and account preparation (before each submission, not part of the form)

1. On the production API set `OTP_REVIEW_EMAIL=[REVIEW EMAIL]` and `OTP_REVIEW_CODE=[REVIEW CODE]` in `deploy/.env`
   (`apps/api/src/config/env.ts`). Only this one address accepts the fixed code, and nothing is e-mailed to it. It works
   outside demo mode and keeps the normal limits (60 s resend cooldown, 5 codes per hour per address, 20 per hour per IP,
   5 wrong attempts). The API refuses to start with an invalid address, a code without its address (or the reverse) or a
   trivial code (one repeated digit, a run like 123456, a repeated pair), so pick a random 6-digit code. Use a dedicated
   company address that is used for nothing else (it is stored trimmed and lower-cased). The apps no longer offer phone
   login (2026-12-07), so `OTP_REVIEW_PHONE` is not needed.
2. One TezFiks account can be a customer and a handyman at the same time, so the **same address works in both apps**:
   - TezFiks: customer profile completed (first and last name, so the reviewer lands on the home screen).
   - TezFiks Usta: a **solo handyman, already approved** by an admin, with common trades (plumber, electrician). No
     balance is needed: the first release is a free launch with the platform fee at 0 (README checklist, "Payments").
3. Recommended: before submitting, staff in Baku complete one real order with the review account as the customer and a
   staff handyman (a different account), paid in cash and rated. The reviewer then sees a finished order with the final
   price, chat and rating under Orders.
4. Do not tick **"Allow Android to use the credentials you provide for performance and app compatibility testing"** at
   first (TO CONFIRM): automated test devices would log in and create real requests.

### 2.2 TezFiks: form fields

| Field | Value |
|---|---|
| Instruction name | TezFiks review account (customer) |
| Username | `[REVIEW EMAIL]` (the review e-mail address) |
| Password | `[REVIEW CODE]` (6-digit login code; nothing is e-mailed to this address, the code is fixed) |

#### Any other information required to access the app · `489 / 500`

Kept under 500 characters as a safe cap (TO CONFIRM the limit the form shows); the full path is in the steps below.

```text
Login: type the e-mail address, tap Continue, enter the code. Nothing is e-mailed; the code is fixed.
Flow: Home > pick a service (or "Find by photo") > When: Now > your current location > "Call a handyman". Handymen work only in Baku, so no one will accept at your location; cancel free with "Cancel order". Please do not order at real Baku addresses: real handymen would be sent.
Orders tab: a finished sample order (price, chat, rating).
Profile > Delete account: please do not confirm.
```

#### Step by step for the reviewer (reference; the main points are in the text above)

1. Open TezFiks. Choose the language on the sign-in screen if needed (Azerbaijani, Russian, English).
2. Type `[REVIEW EMAIL]` → Continue → type `[REVIEW CODE]`. The home screen opens (profile already completed).
3. Allow location "While using the app" (or deny it and set the address by search or on the map).
4. Pick a category from the grid or "All categories". Optional: "Find by photo" → take or choose a photo of a problem
   (for example a dripping tap) → the app suggests a category.
5. On "New order": describe the problem, add photos if you like, choose "When?" (Now, Emergency or a scheduled time), the
   number of handymen and who should come, confirm the address → "Call a handyman".
6. The "Looking for handymen nearby" screen appears. Handymen work only in Baku; at your location no one accepts, and
   the search ends with "no handyman found", or you cancel with "Cancel order" (free of charge). Free launch: emergency
   orders have no surcharge and nothing is held on the balance.
7. Orders tab: the finished sample order shows the final price (labour + materials), payment method, the chat that
   unlocked when the handyman was about 5 minutes away, and the rating.
8. Balance tab: the customer balance and its history.
9. Profile → Saved addresses, language, notifications. Profile → Delete account opens the confirmation (the user types a
   confirmation word, for example DELETE in English). Please do not confirm it on the review account.

What a reviewer cannot see outside Baku: a handyman accepting, the live map with the moving handyman and the ETA, the
contact unlock and the final price proposal. If Google asks, send a screen recording of a real order in Baku (TO CONFIRM:
record it once and keep the link ready).

### 2.3 TezFiks Usta: form fields

| Field | Value |
|---|---|
| Instruction name | TezFiks Usta review account (approved handyman) |
| Username | `[REVIEW EMAIL]` (same address as for TezFiks) |
| Password | `[REVIEW CODE]` |

#### Any other information required to access the app · `490 / 500`

```text
Login: the e-mail address, then the code (nothing is e-mailed). The account is an approved solo handyman; no balance is needed to accept a job.
Home: switch OFFLINE to ONLINE, allow location "While using the app" and notifications. The persistent "Siz onlaynsınız" (You are online) notification appears and stays with the screen off; OFFLINE removes it.
Offers come only from customers near you in Baku, never from your own TezFiks requests.
Profile > Delete account: please do not confirm.
```

#### Step by step for the reviewer (reference)

1. Open TezFiks Usta, sign in with `[REVIEW EMAIL]` and `[REVIEW CODE]` (language can be changed on the sign-in screen).
2. Home shows the approved profile, the map and the OFFLINE / ONLINE switch.
3. Switch to ONLINE → Android asks for location "While using the app" → allow; on Android 13+ allow notifications too.
   The notification "Siz onlaynsınız" ("TezFiks Usta yeni sifarişlər üçün məkanınızı paylaşır") appears.
4. Press Home or lock the screen: the notification stays and location updates continue (every 15 seconds). Open the app
   and switch to OFFLINE: the notification disappears and location is no longer collected.
5. Deny location instead: the app explains that location is needed to go online and stays OFFLINE.
6. Orders tab: jobs and scheduled jobs. Wallet tab: current balance, transactions, earnings and payouts (free launch:
   the balance stays at 0 and there is no top-up button).
7. Profile: personal data, payout method (card or IBAN), device settings (notifications, location, battery),
   Delete account (please do not confirm).

Offers in a live session: an offer reaches the handyman only for a customer request near the handyman's live position, and
the server never offers a request to the account that created it (`eligibility.service.ts`). A reviewer with one account
therefore cannot send an offer to themselves. "Arrived" is also accepted only within 500 m of the job address. See the
TO CONFIRM list for two ways to make the full job flow testable.

---

## 3. Ads

> az: Tətbiqlərdə reklam yoxdur.

| Question | Answer (both apps) |
|---|---|
| Does your app contain ads? | **No, my app does not contain ads** |

No ads SDK, no banners, no promotions of other apps.

---

## 4. Content rating (IARC questionnaire)

> az: Yaş reytinqi anketi: zorakılıq, qumar, narkotik və s. yoxdur; istifadəçilər yazışır və məkan paylaşılır.

Fill it once per app with the same answers.

| Question | Answer |
|---|---|
| E-mail address for the rating certificate | info@evosmart.az |
| Category | **All Other App Types** (newer versions of the questionnaire name it "Utility, Productivity, Communication, or Other"). Not a game, not social networking (chat exists only between the two sides of an order), not news or education. |
| Violence (any depiction, realistic or not) | No |
| Fear or horror content | No |
| Sexuality, nudity, sexual content | No |
| Crude humour, profanity, offensive language in the app's own content | No |
| Drugs, alcohol or tobacco (reference, use, sale) | No |
| Gambling (simulated or real money), loot boxes or random paid items | No |
| Hate speech, discrimination, extremist symbols | No |
| Does the app allow users to interact or exchange content (text, images, voice)? | **Yes**: text chat between the customer and the handyman of an order; photos attached to a request are seen by the handyman |
| Does the app share the user's current physical location with other users? | **Yes**: the handyman's live position is shown to the customer on the way to the job, and to the company manager for company workers; the order address is shown to the handyman |
| Does the app share user-provided personal information with third parties (if asked)? | **Yes**: the customer's name, photo, address and, after the contact unlock, phone number (if the customer added one) are shown to the handyman of the order, and the handyman's name and photo to the customer. E-mail addresses are not shown to the other side |
| Can users buy digital goods in the app? | **No**: nothing digital is sold. Customers pay the handyman in cash for physical services done at their address; the first release has no in-app payment and no platform fee |
| Is the app a web browser or search engine / gives unrestricted internet access? | No |
| Does the app promote age-restricted products or activities? | No |

Expected result: the lowest age ratings (for example IARC 3+, PEGI 3, ESRB Everyone) with the interactive elements
"Users Interact", "Shares Location" and "Shares Info". The store rating is separate from the audience: the service is
still for adults only (section 5).

---

## 5. Target audience and content

> az: Hədəf auditoriya yalnız 18 yaş və yuxarı; tətbiq uşaqlar üçün nəzərdə tutulmayıb.

| Question | Answer (both apps) |
|---|---|
| Target age groups | Tick **18 and over** only |
| Could your store listing unintentionally appeal to children (if asked)? | **No**: no cartoons, characters, games or child themes in the listing, icon or screenshots |
| Designed for Families / Teacher Approved | Not applicable |

The Terms require users to be 18 or older, and the privacy policy's "Uşaqlar" (Children) section says the service is not
for people under 18. TO CONFIRM: admins reject solo handymen whose ID check shows an age under 18 (the ID check stores the
date of birth, but no automatic age rule was found in the code).

---

## 6. News apps

> az: Tətbiq xəbər tətbiqi deyil.

Is your app a news app? **No** (both apps).

---

## 7. COVID-19 contact tracing and status apps

> az: COVID-19 ilə bağlı tətbiq deyil.

If the section is still shown: **My app is not a publicly available COVID-19 contact tracing or status app** (both apps).

---

## 8. Data safety

> az: Məlumat təhlükəsizliyi formasının bütün cavabları ayrıca faylda.

See [data-safety.md](data-safety.md): overview answers, the data type tables for each app, service providers, retention
and the TO CONFIRM list.

---

## 9. Government apps

> az: Tətbiq dövlət qurumu tərəfindən və ya onun adından hazırlanmayıb.

Is your app developed by or on behalf of a government? **No** (both apps).

---

## 10. Financial features

> az: Siyahıdakı maliyyə məhsullarının heç biri təklif edilmir.

Answer (both apps): **My app doesn't provide any financial features.**

Reasoning, in case Google asks:

- First release (free launch, decided 2026-12-10): customers pay for physical services done at their address in cash,
  directly to the handyman. The app takes no payment, no platform fee, no cancel penalty and no emergency surcharge;
  balances stay at 0 and cannot be topped up. Card checkout, top-ups, tips and payouts are hidden in the apps
  (`cardPayments: false` in `/config/public`).
- Later, with a licensed payment provider: card payment through the provider's checkout; the handyman balance becomes
  prepaid credit that can be used only to pay the TezFiks platform fee (flat 10 AZN per accepted job). It cannot be sent
  to other people or spent elsewhere. It is not a bank account, e-money, a loan or a digital wallet in the financial
  sense. Payouts send a handyman's card-paid earnings to the handyman's own card or IBAN.
- No banking, loans, buy now pay later, money transfer, remittance, crypto, trading, insurance or credit products.

Payments policy note: the platform fee and the top-ups (once enabled) pay for real-world services (marketplace
commission), so Google Play Billing does not apply. Do not sell digital extras (priority, boosts, subscriptions) through
the balance without checking the Play Payments policy first.

TO CONFIRM: review this answer with the legal adviser when the payment provider and the legal setup for holding customer
money (README "Status") are decided. If TezFiks itself ends up holding customer funds as a payment or e-money business,
the answer may change.

---

## 11. Health apps

> az: Sağlamlıq funksiyası yoxdur.

Answer (both apps): **My app does not have any health features.**

---

## 12. Account deletion

> az: Hesabın silinməsi: tətbiqdə «Profil → Hesabı sil» və veb səhifə.

Entered in the Data safety form (overview question 4), shown here for completeness.

| | TezFiks | TezFiks Usta |
|---|---|---|
| In the app | Profile → Delete account → type the confirmation word shown (SİL in Azerbaijani, DELETE in English) → confirm | Profile → Delete account → "Yes, delete the account" |
| Without the app | https://evosmart.az/tezfix/delete-account (e-mail request, account address confirmed with a code sent to it, deleted within 30 days) | same page |
| Effect | Immediate; signs out on all devices; one account serves both apps, so deleting in one app deletes it for both | same |

What is deleted and what is kept (anonymised) is listed in data-safety.md, section 5, and on the deletion page.

---

## 13. Advertising ID

> az: Tətbiqlər reklam identifikatorundan (AD_ID) istifadə etmir.

| Question | Answer (both apps) |
|---|---|
| Does your app use advertising ID? | **No** |

The apps target Android 16 (API 36). If the bundle's manifest contains `com.google.android.gms.permission.AD_ID`, Play
flags a mismatch with the answer No. The merged manifest of an older local release build of TezFiks Usta had no AD_ID,
but a library update can add it. **Verify in the built AAB** of each app:

```bash
java -jar bundletool.jar dump manifest --bundle app-release.aab | grep -i "AD_ID"
```

No output is the expected result. If it is found, add `'com.google.android.gms.permission.AD_ID'` to
`android.blockedPermissions` in that app's `app.config.ts` and build again.

---

## 14. Foreground service permissions (TezFiks Usta only)

> az: Yalnız TezFiks Usta: «location» tipli ön plan xidməti; onlayn olanda və sifarişə gedərkən canlı məkan, daimi bildirişlə.

**TezFiks (customer app): no declaration.** It runs no foreground service: `FOREGROUND_SERVICE_LOCATION` is in
`blockedPermissions` and the expo-location foreground service is off in `apps/customer/app.config.ts`. If Play still asks,
check the AAB manifest.

**TezFiks Usta** declares `android.permission.FOREGROUND_SERVICE` and `android.permission.FOREGROUND_SERVICE_LOCATION`
(expo-location foreground service, `apps/pro/src/online/tracking.ts`).

| Field | Answer |
|---|---|
| Foreground service type | **Location** |
| Feature name | Live location while online and while travelling to the customer |
| Started by | Only a user action with the app on screen: switching to ONLINE, or accepting a job / tapping "On my way" |
| Runs until | The handyman switches to OFFLINE and has no trip in progress, or the trip ends (arrived, cancelled, completed) |
| Location permission used | Foreground only ("While using the app"); `ACCESS_BACKGROUND_LOCATION` is blocked and never requested |
| Persistent notification | "Siz onlaynsınız" / "TezFiks Usta yeni sifarişlər üçün məkanınızı paylaşır" while online; "Aktiv sifariş" after accepting a job and "Yoldasınız" / "Məkanınız müştəriyə göstərilir" on the way (texts follow the app language) |
| Update interval | Every 15 s while online, every 5 s on the way to a job |
| Demo video | [VIDEO LINK]. Recorded (56 s, release build 1.0.0 on the emulator, demo data): `TezFiks-Usta-foreground-service-demo.mp4` next to the plan PDF, outside the repository. It shows OFFLINE → ONLINE, the "Siz onlaynsınız" notification, the app in the background with the notification kept, an offer arriving and accepted ("Aktiv sifariş"), and "Yola çıxdım" ("Yoldasınız"). Upload it to YouTube as **Unlisted** and paste the link here and in the form. |

The three texts below are kept under 500 characters each as a safe cap (TO CONFIRM the limits the form shows).

#### Describe the functionality that uses this foreground service · `485 / 500`

```text
Work app for handymen of a home repair marketplace. While the handyman is ONLINE, the app sends their location every 15 s, so customer requests are offered only to nearby handymen. On the way to an accepted job it sends it every 5 s: the customer sees the handyman on a map with an arrival time, and chat unlocks about 5 minutes before arrival. The service starts only from the user's tap in the app and shows a persistent notification ("You are online" / "On the way") the whole time.
```

#### Why the task must keep running when the app is not on screen · `486 / 500`

```text
Handymen lock the screen or switch to a navigation app (opened from our app) while they wait for jobs and while they drive. Without the foreground service Android stops location updates soon after the app leaves the screen: the server treats the position as stale and stops sending nearby offers, and the customer's map freezes with a wrong arrival time. Updates are needed every few seconds in real time, so they cannot be deferred; the app does not use background location permission.
```

#### What happens if the user denies the permission or the service is stopped · `386 / 500`

```text
Without location permission the handyman cannot go online, and the app explains why. On a job, the work continues but the customer does not see where the handyman is, and the app tells the handyman to allow location. If the service cannot start, the app falls back to location updates only while it is open on screen. Switching to OFFLINE stops the service and the notification at once.
```

#### Demo video storyboard (30 to 60 seconds)

Record on a real phone or the emulator (mock the GPS route), app language English or Azerbaijani, with short English
captions. Show the notification shade clearly; no real customer data.

| Time | Shot | On-screen caption (English) |
|---|---|---|
| 0–5 s | TezFiks Usta home screen, approved handyman, switch on OFFLINE | "TezFiks Usta: handyman work app" |
| 5–12 s | Tap the switch → Android dialog "Allow location… While using the app" → allow → switch shows ONLINE | "Location is used only after the handyman goes online" |
| 12–18 s | Pull down the notification shade: persistent "Siz onlaynsınız" notification | "Foreground service with a persistent notification" |
| 18–25 s | Press Home, lock the screen, unlock: notification still there | "Location keeps updating with the screen off, so nearby offers keep coming" |
| 25–33 s | An offer arrives with the countdown → "Accept"; the notification changes to "Aktiv sifariş" | "Accepted job: the trip to the customer starts" |
| 33–42 s | Tap "On my way" → notification "Yoldasınız" → "Open navigation" opens Google Maps with the route | "The handyman drives with the navigation app in front" |
| 42–52 s | Second phone or split screen: the TezFiks customer app shows the handyman moving and the arrival time updating | "The customer sees live position and arrival time" |
| 52–60 s | Back in TezFiks Usta: "I arrived at the address", then switch to OFFLINE → the notification disappears | "Going offline stops the service and the notification" |

---

## 15. Permissions: what each one is for

> az: Hər icazənin nə üçün istifadə olunduğu (rəyçilər və formadakı izahlar üçün).

Only the location foreground service needs a Play form (section 14). The table below is the justification to give if a
reviewer asks, and matches the in-app texts (for example the TezFiks Usta device settings screen: location is needed only
while the app is open or the online notification is active).

| Permission | App | When it is asked | Why | If denied |
|---|---|---|---|---|
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` (while in use only) | TezFiks | When the customer sets the order address | Put the pin at the current position and find nearby handymen | The address can be searched or set on the map (TO CONFIRM) |
| same | TezFiks Usta | When the handyman goes ONLINE or starts a trip | Nearby offers, live position and arrival time for the customer, arrival check within 500 m | Cannot go online; on a job the customer does not see the handyman |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` | TezFiks Usta only | Not a dialog; used when going ONLINE or on a trip | Keep the location updates running with a persistent notification (section 14) | Not applicable |
| `CAMERA` | both | When the user takes a photo | TezFiks: photo of the problem, "Find by photo", dispute and profile photos. TezFiks Usta: ID card and face check selfies, work report and profile photos | A photo can be chosen from the gallery instead (TO CONFIRM for the face check selfies, which need the camera) |
| `POST_NOTIFICATIONS` (Android 13+) | both | After login | TezFiks: order updates (accepted, handyman near or arrived, price proposed, payment). TezFiks Usta: new offers, job updates | The app still works while open (offers arrive while the app is on screen); no alerts in the background. The foreground service still runs; its notification then shows in Android's task manager |
| `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` (declared by the photo picker library) | both | When choosing an existing photo on Android 12 and lower | Pick a photo from the gallery | Only the camera can be used |

Normal permissions without a dialog or declaration: `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `VIBRATE`,
`WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED` (notification library), launcher badge permissions.

Blocked in `app.config.ts` (never in the manifest): `ACCESS_BACKGROUND_LOCATION`, `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`,
`USE_BIOMETRIC`, `USE_FINGERPRINT`, and for TezFiks also `FOREGROUND_SERVICE_LOCATION`.

Not needed: Photo and video permissions declaration (no `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO`; Android 13+ uses the
system photo picker), SMS and call log, all files access, exact alarms, full-screen intents, accessibility, VPN, health.
Verify the final list in each AAB:

```bash
java -jar bundletool.jar dump manifest --bundle app-release.aab | grep -o 'android:name="[^"]*permission[^"]*"' | sort -u
```

---

## TO CONFIRM

1. **Review login on production:** set `OTP_REVIEW_EMAIL` / `OTP_REVIEW_CODE`, prepare the customer profile and the
   approved handyman profile on that address, and fill `[REVIEW EMAIL]` / `[REVIEW CODE]` in both App access forms.
2. **Balance of the review account outside demo mode:** resolved by the free launch (2026-12-10). The fee settings are
   0, so neither the review handyman nor the review customer needs a balance. Before submitting, check in the admin
   panel that `requestFee`, `emergencyFeePerSlot`, `cancelPenalty`, `penaltyCompensation`, `b2bFeePerWorkerDay` and
   `lowBalanceThreshold` are all 0 (README checklist, "Payments").
3. **Full job flow for reviewers:** with one review address the reviewer cannot send an offer to themselves, and arrival
   needs the handyman within 500 m. Two ways out: (a) allow a second, customer-only review address on the server
   (`OTP_REVIEW_EMAIL` takes one), so the reviewer orders in TezFiks with address B at their own location while TezFiks
   Usta is online with address A on the same phone or next to it (offer, accept, on my way, arrive, final price, cash all
   work then); or (b) keep a ready screen recording of a real job in Baku and point to it. Option (a) needs a small
   server change.
4. **Sample finished order** on the review account (2.1 step 3), so Orders is not empty.
5. **In-app links to the legal pages:** `scripts/android-release-bundle.sh` sets `EXPO_PUBLIC_TERMS_URL` and
   `EXPO_PUBLIC_PRIVACY_URL` to the evosmart.az pages by default (done). Still open: the `LEGAL_*` company details on the
   server.
6. **Foreground service video:** recorded (section 14); upload it to YouTube as Unlisted and paste the link.
7. **AD_ID** absent from both AABs (section 13): `scripts/android-release-bundle.sh` fails the build if the merged
   manifest declares it; the 1.0.0 test builds of both apps passed this check.
8. **Under-18 handymen:** confirm that admins reject them during the ID check.
9. **Credentials for automated testing** (2.1 step 4): leave unticked until reviewers' traffic cannot create real
   dispatches in Baku.
10. **Financial features:** recheck with the legal adviser after the payment provider is chosen (section 10).
11. **Location denied in TezFiks** and **face check without the camera:** confirm the fallbacks written in section 15.
