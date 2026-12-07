# Google Play store listing: TezFiks and TezFiks Usta (version 1.0.0)

Texts for **Play Console → Grow → Store presence → Main store listing** (default language `az-AZ`, translations `ru-RU`
and `en-US`) and **Store settings**. Each block in a `text` fence is ready to paste as is.

How the counts were made: every length-limited text was counted with a script (`[...text].length` in Node.js, line breaks
included, so the real count in Play Console can only be equal or lower). Play limits: app name 30, short description 80,
full description 4000, release notes 500 per language.

Rules followed: no "best", "#1", "free", "new" or other promotional words in names and short descriptions, no emoji, no
keyword lists, no claims the product cannot back up (for example no promised waiting time). Other apps are named only where
the feature needs it (navigation opens Google Maps or Waze). Login: since 2026-12-07 the apps log in with an e-mail address
and a one-time code sent by e-mail; the phone number is optional (an unverified contact number added in the profile).

TO CONFIRM before publishing the texts below:

- In-app (card) payment, tip and the re-fix guarantee depend on the payment provider. If card payments are not live on the
  day of release, delete the bullets about in-app payment, tip and guarantee (customer app) and the sentence about topping
  up the balance in the app (TezFiks Usta), or the listing becomes misleading.
- The example services listed in the customer descriptions come from the category seed
  (`apps/api/prisma/seed/categories.data.ts`). Keep only categories that are active in production on release day.
- Service area: the texts say "in Baku". Change it if the service also covers Absheron or other cities.

---

## Shared store settings (both apps)

| Field | Value |
|---|---|
| Contact e-mail (required, public) | [ƏLAQƏ E-POÇTU] |
| Phone (optional, public) | leave empty, or a support number (TO CONFIRM) |
| Website (optional, public) | https://evosmart.az/tezfix (TO CONFIRM: the page must be live and about TezFiks) |
| Privacy policy (App content) | https://evosmart.az/tezfix/privacy |
| Price | Free (cannot be changed to paid later) |
| Ads | No ads |
| In-app products | None (no digital goods are sold) |
| Default language | Azerbaijani, `az-AZ` |
| Translations | Russian `ru-RU`, English `en-US` |

Release notes are entered per language in the release form. When several languages are pasted at once, Play expects them
wrapped in tags, for example `<az-AZ> ... </az-AZ>`, `<ru-RU> ... </ru-RU>`, `<en-US> ... </en-US>`.

---

## 1. TezFiks (customers): `az.tezfiks.app`

### Store settings

| Field | Value |
|---|---|
| App or game | App |
| Category | House & Home |
| Tags (up to 5, picked from Play's fixed list) | Pick the closest available: home services, home repair, handyman, local services, home maintenance (TO CONFIRM: the exact tag names in the Play list differ from these words) |

### 1.1 Azerbaijani (`az-AZ`, default)

#### App name · `19 / 30`

```text
TezFiks: usta çağır
```

#### Short description · `74 / 80`

```text
Bakıda usta çağırın: yaxındakı usta qəbul edir, gəlişini xəritədə izləyin.
```

#### Full description · `1919 / 4000`

```text
TezFiks ilə Bakıda ev, ofis və avtomobil üçün usta çağırmaq asandır. Sifariş verin, yaxınlıqdakı usta və ya şirkət komandası qəbul etsin, siz isə onun yolunu xəritədə izləyin.

NECƏ İŞLƏYİR
• Xidməti kateqoriyadan seçin və ya problemin şəklini çəkin: istəsəniz, süni intellekt şəklə görə uyğun kateqoriyanı təklif edir.
• Ustanı indi, təcili və ya sizə uyğun vaxta çağırın.
• Bir iş üçün bir və ya bir neçə usta istəyə bilərsiniz.
• Sifariş yaxınlıqdakı fərdi ustalara və şirkət komandalarına göndərilir, onlardan biri qəbul edir.
• Ustanı xəritədə canlı izləyin: gəliş vaxtı avtomatik yenilənir.

MƏXFİLİK VƏ ETİBAR
• Telefon nömrəniz təkliflərdə və siyahılarda göstərilmir.
• Çat və zəng usta sizə təxminən 5 dəqiqəlik məsafədə olanda açılır.
• Fərdi ustalar şəxsiyyət sənədi və üz yoxlamasından keçir, sonra admin tərəfindən təsdiqlənir.
• İş bitəndən sonra ustaya reytinq verin və rəy yazın.

ŞƏFFAF QİYMƏT
• İşin qiymətini platforma deyil, usta müəyyən edir.
• İş bitəndə usta yekun məbləği (iş haqqı + materiallar) daxil edir, siz təsdiqləyirsiniz.
• Nağd ödəyin və ya imkan olduqda tətbiqdə ödəyin.
• Tətbiqdə ödənişdə ustaya bəxşiş verə bilərsiniz və pulsuz təkrar düzəltmə zəmanəti qüvvədədir.

LƏĞVETMƏ QAYDALARI
• Usta sifarişi qəbul etdikdən sonra ilk 5 dəqiqə ərzində hər iki tərəf sifarişi ödənişsiz ləğv edə bilər.
• Usta ünvana çatdıqdan sonra işdən imtina etsəniz, 15 AZN ödəyirsiniz.
• Təcili sifarişdə hər usta üçün 5 AZN əlavə olunur.

BİZNES ÜÇÜN
• Şirkətlər üçün biznes hesabı.
• Böyük işlər üçün B2B layihələr: işi təsvir edin, qiymət təklifləri alın.

XİDMƏT NÜMUNƏLƏRİ
Santexnik, elektrik, kondisioner, qapı-kilid, mebel ustası, məişət texnikası, IT dəstək, akkumulyator və təkər yardımı və s.

DİLLƏR
Azərbaycan, rus və ingilis dili.

Giriş e-poçt ünvanınıza göndərilən birdəfəlik kodla edilir, parol lazım deyil. Telefon nömrəsi istəyə bağlıdır. Tətbiq 18 yaş və yuxarı istifadəçilər üçündür.
```

#### Release notes 1.0.0 · `313 / 500`

```text
TezFiks-in ilk versiyası:
• Ustanı indi, təcili və ya planlı vaxta çağırın
• Xidməti kateqoriya və ya şəkil ilə tapın
• Ustanı xəritədə canlı izləyin, gəliş vaxtı avtomatik yenilənir
• Usta yaxınlaşanda çat və zəng açılır
• Nağd və ya tətbiqdə ödəniş (mövcud olduqda), reytinq
• Azərbaycan, rus və ingilis dilləri
```

### 1.2 Russian (`ru-RU`)

#### App name · `22 / 30`

```text
TezFiks: вызов мастера
```

#### Short description · `79 / 80`

```text
Вызов мастера в Баку: ближайший мастер примет заказ, а его путь видно на карте.
```

#### Full description · `2032 / 4000`

```text
TezFiks помогает вызвать мастера в Баку для дома, офиса и автомобиля. Оформите заказ, ближайший мастер или команда компании примет его, а вы следите за маршрутом мастера на карте.

КАК ЭТО РАБОТАЕТ
• Выберите услугу по категории или сфотографируйте проблему: по желанию ИИ подскажет подходящую категорию по фото.
• Вызовите мастера сейчас, срочно или на удобное время.
• Для одной задачи можно вызвать одного или нескольких мастеров.
• Заказ получают ближайшие частные мастера и команды компаний, один из них принимает его.
• Следите за мастером на карте в реальном времени: время прибытия обновляется автоматически.

КОНФИДЕНЦИАЛЬНОСТЬ И ДОВЕРИЕ
• Ваш номер телефона не показывается в предложениях и списках.
• Чат и звонок открываются, когда мастер примерно в 5 минутах от вас.
• Частные мастера проходят проверку документа, удостоверяющего личность, и лица, а затем одобрение администратора.
• После работы оцените мастера и оставьте отзыв.

ПРОЗРАЧНАЯ ЦЕНА
• Цену работы устанавливает мастер, а не платформа.
• Когда работа выполнена, мастер вводит итоговую сумму (работа + материалы), а вы её подтверждаете.
• Оплачивайте наличными или в приложении, где это доступно.
• При оплате в приложении можно оставить мастеру чаевые, и действует гарантия бесплатного повторного ремонта.

ПРАВИЛА ОТМЕНЫ
• В течение 5 минут после того, как мастер принял заказ, обе стороны могут отменить его бесплатно.
• Если вы откажетесь от работы, когда мастер уже приехал, вы оплачиваете 15 AZN.
• За срочный заказ добавляется 5 AZN за каждого мастера.

ДЛЯ БИЗНЕСА
• Бизнес-аккаунт для компаний.
• B2B-проекты для крупных работ: опишите задачу и получите ценовые предложения.

ПРИМЕРЫ УСЛУГ
Сантехник, электрик, кондиционеры, двери и замки, мебельщик, бытовая техника, IT-поддержка, помощь с аккумулятором и шинами и другие.

ЯЗЫКИ
Азербайджанский, русский и английский.

Вход по одноразовому коду, который приходит на вашу электронную почту, без пароля. Номер телефона указывать необязательно. Приложение предназначено для пользователей от 18 лет.
```

#### Release notes 1.0.0 · `326 / 500`

```text
Первая версия TezFiks:
• Вызов мастера сейчас, срочно или на выбранное время
• Выбор услуги по категории или по фото
• Мастер на карте в реальном времени, время прибытия обновляется само
• Чат и звонок, когда мастер рядом
• Оплата наличными или в приложении (где доступно), оценки
• Азербайджанский, русский и английский языки
```

### 1.3 English (`en-US`)

#### App name · `24 / 30`

```text
TezFiks: Call a Handyman
```

#### Short description · `78 / 80`

```text
Call a handyman in Baku: a nearby pro accepts, and you follow them on the map.
```

#### Full description · `1889 / 4000`

```text
TezFiks helps you call a handyman in Baku for your home, office or car. Place a request, a nearby handyman or company team accepts it, and you follow the handyman's trip on the map.

HOW IT WORKS
• Pick a service by category or take a photo of the problem: if you like, AI suggests the matching category from the photo.
• Call a handyman now, as an emergency, or at a time that suits you.
• Ask for one or several handymen for the same job.
• Nearby solo handymen and company teams get the request, and one of them accepts.
• Track the handyman live on the map: the arrival time updates by itself.

PRIVACY AND TRUST
• Your phone number is never shown in offers or lists.
• Chat and calls unlock when the handyman is about 5 minutes away.
• Solo handymen pass an ID document and face check and are then approved by an admin.
• Rate the handyman and leave a review after the job.

CLEAR PRICING
• The handyman sets the price of the work, not the platform.
• When the job is done, the handyman enters the final amount (labour + materials) and you confirm it.
• Pay in cash, or in the app where available.
• With in-app payment you can add a tip, and the free re-fix guarantee applies.

CANCELLATION RULES
• Both sides can cancel free of charge within 5 minutes after the handyman accepts.
• If you decline the job after the handyman has arrived, you pay 15 AZN.
• Emergency requests cost 5 AZN extra per handyman.

FOR BUSINESSES
• Business accounts for companies.
• B2B projects for larger jobs: describe the work and receive quotes.

EXAMPLE SERVICES
Plumber, electrician, air conditioning, doors and locks, furniture assembly and repair, household appliances, IT support, car battery and tyre help, and more.

LANGUAGES
Azerbaijani, Russian and English.

Sign in with a one-time code sent to your e-mail address, no password needed. A phone number is optional. For users aged 18 and over.
```

#### Release notes 1.0.0 · `327 / 500`

```text
First release of TezFiks:
• Call a handyman now, as an emergency, or for a scheduled time
• Choose a service by category or by photo
• Live tracking on the map with a self-updating arrival time
• Chat and calls once the handyman is close
• Pay in cash or in the app (where available); ratings
• Azerbaijani, Russian and English
```

### 1.4 Screenshots (phone, 6 pieces)

Format: portrait 9:16, 1080 × 1920 px or larger (Play accepts 2 to 8 phone screenshots; at least 4 at 1080 px or more keep
the app eligible for Play's recommendations). Show the real app UI on a clean frame, caption on top, no device chrome that
hides the UI, no prices or numbers that look like promises. Use demo data only (demo names, no real phone numbers).

| # | Screen to capture | Caption (az, max 40) | Count |
|---|---|---|---|
| 1 | Home: map with the category grid (Santexnik, Elektrik, Kondisioner...) | Ev, ofis və avto üçün usta çağırın | 34 / 40 |
| 2 | Find by photo: a photo of a dripping tap with the suggested category | Şəkil çəkin, xidməti tapın | 26 / 40 |
| 3 | New order: "When?" with Now / Emergency / Scheduled and the number of handymen | İndi, təcili və ya planlı vaxta | 31 / 40 |
| 4 | Order tracking: handyman marker on the map with the ETA card | Ustanı xəritədə canlı izləyin | 29 / 40 |
| 5 | Chat with the handyman after contact unlock | Usta yaxınlaşanda çat və zəng | 29 / 40 |
| 6 | Final price card (labour + materials) with the confirm button | Yekun qiyməti görün və təsdiqləyin | 34 / 40 |

**Ready-made (1080 × 1920, demo data, Azerbaijani UI, release build 1.0.0):** `screenshots/customer/`
`01-home.png` (idea 1), `02-tracking.png` (4), `03-chat.png` (5), `04-final-price.png` (6, cash selected),
`05-active-order.png` (home with the active order), `06-wallet.png`. Ideas 2 and 3 were not captured: on the local test
server the address had no street name (no Google key there), which would look like an error. Upload them in this order:
01, 02, 03, 04, 05, 06. If card payments are not live on release day, leave out `06-wallet.png` (it shows "Balansı artır").

### 1.5 Feature graphic (1024 × 500 px)

Keep the text inside the central safe area (about 924 × 400 px), large and short; Play may crop the edges or lay a play
button over the centre when a promo video is added. No limit is set by Play for this text; 40 characters is our own cap for
legibility.

| Line | Text (az) | Count |
|---|---|---|
| Headline | Ustanı çağırın, yolunu izləyin | 30 / 40 |
| Subline | Bakıda ev, ofis və avto üçün ustalar | 36 / 40 |

A finished graphic already exists: `graphics/feature-graphic-customer.png` (headline "Usta lazımdır? Çağırın, yolunu
izləyin.", subline "Santexnik, elektrik, təmir — Bakıda. Yaxınlıqdakı usta sifarişinizi qəbul edir."). It can be uploaded
as is. An earlier draft said "bir toxunuşla" (with one tap); it was dropped because the real order flow has more steps.

App icon: `graphics/icon-512-customer.png` (512 × 512 px PNG, 32-bit, the same artwork as the launcher icon).

---

## 2. TezFiks Usta (handymen and company teams): `az.tezfiks.usta`

### Store settings

| Field | Value |
|---|---|
| App or game | App |
| Category | Business |
| Tags (up to 5, picked from Play's fixed list) | Pick the closest available: business, freelancing / gig work, jobs, scheduling, small business (TO CONFIRM against the Play list) |

### 2.1 Azerbaijani (`az-AZ`, default)

#### App name · `24 / 30`

```text
TezFiks Usta: sifariş al
```

#### Short description · `76 / 80`

```text
Ustalar və şirkətlər üçün: onlayn olun, yaxınlıqdakı sifarişləri qəbul edin.
```

#### Full description · `1962 / 4000`

```text
TezFiks Usta Bakıda fərdi ustalar və şirkət komandaları üçün iş tətbiqidir. Onlayn olun, yaxınlıqdakı sifarişləri alın, işi görün və qazancınızı bir yerdən izləyin.

BAŞLAMAQ ÜÇÜN
• E-poçt ünvanınıza göndərilən birdəfəlik kodla daxil olun. Telefon nömrəsi istəyə bağlıdır.
• Fərdi ustalar şəxsiyyət sənədi və üz yoxlamasından keçir, sonra admin tərəfindən təsdiqlənir.
• Şirkət işçiləri şirkətə dəvət linki ilə qoşulur.

SİFARİŞLƏR
• Onlayn olun: yaxınlıqdakı sifariş təklifləri geri sayımla gəlir, sizə uyğun olanı qəbul edin.
• Ünvana marşrutu bir toxunuşla Google Maps və ya Waze-də açın.
• Yolda olduğunuz müddətdə müştəri sizi xəritədə görür.
• Müştəri ilə çat və zəng siz təxminən 5 dəqiqəlik məsafəyə çatanda açılır.
• İş bitəndə yekun qiyməti (iş haqqı + materiallar) özünüz daxil edirsiniz, müştəri təsdiqləyir. Qiyməti platforma müəyyən etmir.
• Görülən iş üçün fotohesabat əlavə edin.

QAZANC VƏ BALANS
• Qazancınızı və kartınıza və ya IBAN hesabınıza köçürmələri izləyin.
• Əvvəlcədən doldurulan balans: hər qəbul edilmiş sifariş üçün balansdan sabit 10 AZN platforma haqqı tutulur.
• Sifariş qəbul etmək üçün balansda ən azı 10 AZN olmalıdır. Balansı tətbiqdən artırmaq olar.

ŞİRKƏTLƏR ÜÇÜN
• Menecerlər sifarişləri telefondan qəbul edir və işçilərə təyin edir.
• İşçilər yalnız onlara təyin edilmiş iş üçün lazım olan məlumatları görür.

AYDIN QAYDALAR
• Sifariş qəbul edildikdən sonra ilk 5 dəqiqə ərzində hər iki tərəf ödənişsiz ləğv edə bilər.
• Sifariş təkliflərində telefon nömrələri göstərilmir: nə sizin, nə də müştərinin.

MƏKAN VƏ MƏXFİLİK
• Məkanınız yalnız onlayn olduğunuz müddətdə və qəbul etdiyiniz sifarişin ünvanına çatana qədər istifadə olunur.
• Bu müddətdə bildiriş panelində daimi bildiriş görünür (məsələn, "Siz onlaynsınız"). Oflayn olduqda və səfər bitdikdə izləmə dayanır.
• Tətbiq "həmişə" məkan icazəsini (fon icazəsini) istəmir.

Tətbiq azərbaycan, rus və ingilis dillərindədir və 18 yaş və yuxarı istifadəçilər üçündür.
```

#### Release notes 1.0.0 · `394 / 500`

```text
TezFiks Usta-nın ilk versiyası:
• Şəxsiyyət sənədi və üz yoxlaması ilə qeydiyyat
• Dəvət linki ilə şirkətə qoşulma
• Onlayn rejim və geri sayımlı yaxın sifariş təklifləri
• Ünvana naviqasiya, müştəri üçün canlı məkan
• Yekun qiymətin daxil edilməsi və fotohesabat
• Qazanc, köçürmələr və balansın artırılması
• Şirkət menecerləri üçün işlərin təyin edilməsi
• Azərbaycan, rus və ingilis dilləri
```

### 2.2 Russian (`ru-RU`)

#### App name · `26 / 30`

```text
TezFiks Usta: для мастеров
```

#### Short description · `74 / 80`

```text
Для мастеров и компаний: выходите на линию и принимайте заказы поблизости.
```

#### Full description · `2079 / 4000`

```text
TezFiks Usta — рабочее приложение для частных мастеров и команд компаний в Баку. Выходите на линию, получайте заказы поблизости, выполняйте работу и следите за заработком в одном месте.

КАК НАЧАТЬ
• Войдите по одноразовому коду, который приходит на вашу электронную почту. Номер телефона указывать необязательно.
• Частные мастера проходят проверку документа, удостоверяющего личность, и лица, а затем одобрение администратора.
• Сотрудники компании присоединяются к ней по ссылке-приглашению.

ЗАКАЗЫ
• Выйдите на линию: предложения заказов поблизости приходят с обратным отсчётом, примите подходящий.
• Откройте маршрут к адресу в Google Maps или Waze одним нажатием.
• Пока вы в пути, клиент видит вас на карте.
• Чат и звонок с клиентом открываются, когда вы примерно в 5 минутах от адреса.
• После работы вы сами вводите итоговую цену (работа + материалы), клиент её подтверждает. Платформа цену не назначает.
• Добавляйте фотоотчёт о выполненной работе.

ЗАРАБОТОК И БАЛАНС
• Следите за заработком и выплатами на карту или счёт IBAN.
• Предоплаченный баланс: за каждый принятый заказ с баланса списывается фиксированная комиссия платформы 10 AZN.
• Чтобы принять заказ, на балансе должно быть не меньше 10 AZN. Пополнить баланс можно в приложении.

ДЛЯ КОМПАНИЙ
• Менеджеры принимают заказы с телефона и назначают их сотрудникам.
• Сотрудники видят только то, что нужно для назначенной им работы.

ПОНЯТНЫЕ ПРАВИЛА
• В течение 5 минут после принятия заказа обе стороны могут отменить его бесплатно.
• Номера телефонов не показываются в предложениях заказов: ни ваш, ни номер клиента.

ГЕОЛОКАЦИЯ И КОНФИДЕНЦИАЛЬНОСТЬ
• Геолокация используется только пока вы на линии и пока едете по принятому заказу до адреса.
• В это время в шторке уведомлений видно постоянное уведомление (например, «Siz onlaynsınız»). Когда вы уходите с линии и поездка закончена, отслеживание останавливается.
• Приложение не запрашивает доступ к геолокации «всегда» (в фоновом режиме).

Приложение доступно на азербайджанском, русском и английском языках и предназначено для пользователей от 18 лет.
```

#### Release notes 1.0.0 · `398 / 500`

```text
Первая версия TezFiks Usta:
• Регистрация с проверкой документа и лица
• Вход в компанию по ссылке-приглашению
• Режим «на линии» и заказы поблизости с обратным отсчётом
• Навигация к адресу и геолокация в реальном времени для клиента
• Ввод итоговой цены и фотоотчёт
• Заработок, выплаты и пополнение баланса
• Назначение работ для менеджеров компаний
• Азербайджанский, русский и английский языки
```

### 2.3 English (`en-US`)

#### App name · `27 / 30`

```text
TezFiks Usta: Handyman Jobs
```

#### Short description · `73 / 80`

```text
For handymen and company teams: go online and accept nearby jobs in Baku.
```

#### Full description · `1943 / 4000`

```text
TezFiks Usta is the work app for solo handymen and company teams in Baku. Go online, get nearby jobs, do the work and keep track of your earnings in one place.

GETTING STARTED
• Sign in with a one-time code sent to your e-mail address. A phone number is optional.
• Solo handymen pass an ID document and face check and are then approved by an admin.
• Company workers join their company through an invite link.

JOBS
• Go online: nearby job offers arrive with a countdown; accept the ones that suit you.
• Open directions to the address in Google Maps or Waze with one tap.
• While you are on the way, the customer sees you on the map.
• Chat and calls with the customer unlock when you are about 5 minutes away.
• When the job is done, you enter the final price (labour + materials) and the customer confirms it. The platform does not set the price.
• Add a photo report of the work.

EARNINGS AND BALANCE
• Keep track of your earnings and of payouts to your card or IBAN account.
• Prepaid balance: a flat 10 AZN platform fee is taken from the balance for each accepted job.
• You need at least 10 AZN on the balance to accept a job. You can top up the balance in the app.

FOR COMPANIES
• Managers accept jobs from their phone and assign them to workers.
• Workers see only what they need for the jobs assigned to them.

CLEAR RULES
• Both sides can cancel free of charge within 5 minutes after a job is accepted.
• Phone numbers are not shown in job offers, neither yours nor the customer's.

LOCATION AND PRIVACY
• Your location is used only while you are online and while you travel to an accepted job, until you arrive.
• During that time a persistent notification is shown (for example "Siz onlaynsınız", "You are online"). Tracking stops when you go offline and the trip is over.
• The app does not ask for "Allow all the time" (background) location access.

Available in Azerbaijani, Russian and English. For users aged 18 and over.
```

#### Release notes 1.0.0 · `381 / 500`

```text
First release of TezFiks Usta:
• Sign-up with an ID document and face check
• Join your company with an invite link
• Online mode with nearby job offers and a countdown
• Directions to the address and live location for the customer
• Final price entry and photo reports
• Earnings, payouts and balance top-up
• Job assignment for company managers
• Azerbaijani, Russian and English
```

### 2.4 Screenshots (phone, 6 pieces)

Same format rules as in 1.4. Use the demo handyman account and demo jobs; blur nothing that the real app shows, but never
show a real customer's name, address or photo.

| # | Screen to capture | Caption (az, max 40) | Count |
|---|---|---|---|
| 1 | Home with the ONLAYN switch on and the map around the handyman | Onlayn olun, sifarişlər gəlsin | 30 / 40 |
| 2 | Offer card with the countdown and the "Qəbul et" button | Yaxındakı sifarişi qəbul edin | 29 / 40 |
| 3 | Active job with "Naviqasiyanı aç" and "Yola çıxdım" | Ünvana bir toxunuşla naviqasiya | 31 / 40 |
| 4 | Final price entry: labour + materials | Yekun qiyməti özünüz daxil edin | 31 / 40 |
| 5 | Balance and earnings: current balance, transactions, payouts | Qazanc və balans bir yerdə | 26 / 40 |
| 6 | Company manager view: assigning a job to a worker | Şirkət: işləri ustalara təyin edin | 34 / 40 |

**Ready-made (1080 × 1920, demo handyman, Azerbaijani UI, release build 1.0.0):** `screenshots/pro/`
`01-online.png` (idea 1), `02-offer.png` (2), `03-active-job.png` (3), `04-final-price.png` (4), `05-balance.png` (5).
Idea 6 (company manager) was not captured.

### 2.5 Feature graphic (1024 × 500 px)

Same layout rules as in 1.5.

| Line | Text (az) | Count |
|---|---|---|
| Headline | Onlayn olun, sifariş qəbul edin | 31 / 40 |
| Subline | Fərdi ustalar və şirkət komandaları üçün | 40 / 40 |

A finished graphic already exists: `graphics/feature-graphic-pro.png` (headline "Yaxınlıqdakı sifarişlər birbaşa
telefonunuza.", subline "Onlayn olun, sifarişi qəbul edin, qazancınızı izləyin."). Its texts are accurate and it can be
uploaded as is; the lines above are an alternative if it is redrawn.

App icon: `graphics/icon-512-pro.png` (512 × 512 px PNG, 32-bit, the same artwork as the launcher icon).
