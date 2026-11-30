# Scrapwale Brand Guidelines (v1, 2026-11-09)

Source of truth for all surfaces: Customer App, Vendor App, Landing site, Admin CRM, and every message sent from the Scrapwale API or Firebase (push, WhatsApp, email). Tokens live in `assets/design-tokens.json` and `assets/design-tokens.css` and must match this file.

---

## 1. Brand essence

| | |
|---|---|
| **What we do** | We connect people who have scrap with nearby verified scrap shops that come to the door. |
| **Promise** | Fair, visible rates and a pickup at your door. |
| **Personality** | Trustworthy, practical, friendly, quick. Not corporate, not jokey. |
| **Audience** | Households (primary), industry sellers, and scrap-shop owners (vendors) across India. |
| **Languages** | English and Hindi, both first-class. Hinglish is fine in marketing, never in legal or money text. |

**Tagline options** (pick one; none is final)
- "Scrap becomes cash, at your door."
- Hindi: "कबाड़ बेचो, घर बैठे।"

Do not use "as seen on Shark Tank India" anywhere until you can prove it.

**Positioning for vendors:** "Steady pickups near you, one simple subscription." Vendors pay only a monthly or annual subscription. We take no cut of any pickup. This must be said plainly in the Vendor App, the CRM and the landing site.

---

## 2. Logo

- Wordmark: **Scrap** in Primary Green + **wale** in Accent Blue, with a small TM mark.
- Clear space: the height of the "S" on all sides. Minimum width: 96 px on screen, 24 mm in print.
- Do not stretch, outline, add shadows, or put the green part on a green background.
- On dark (Deep Teal) backgrounds use the light variant: "Scrap" in Green 400 and "wale" in Blue 300.
- App icon: the "S" monogram on Deep Teal with a Green accent. Android adaptive and iOS 1024 px versions are still to be drawn.
- Customer and Vendor apps share the wordmark. The Vendor App is named `Vendor TS`, so the two apps are easy to tell apart. The Customer App is named `The Scrapwale`. Decision (2026-11-12): the spelling is **"Scrapwale"** (no "e") everywhere: logo, landing site, store listings, app names and package IDs.

---

## 3. Colour

Brand colours (from your existing palette), plus the shades needed to pass accessibility.

| Role | Token | Hex | Use |
|---|---|---|---|
| Brand green | `green-500` | `#22B24C` | Logo, icons, illustrations, large fills, chart series |
| Action green | `green-700` | `#15803D` | **Buttons, links, text on white.** White text on it is 5.0:1 |
| Deep teal | `teal-800` | `#0F3D46` | Headings, dark surfaces, nav bars |
| Accent blue | `blue-500` | `#4C6EF5` | Logo "wale", highlights, info |
| Action blue | `blue-700` | `#3B5BDB` | Blue text and links on white (5.7:1) |

**Why two greens and two blues:** `#22B24C` on white is only about 2.8:1 and `#4C6EF5` is about 4.3:1. Both fail the 4.5:1 minimum for normal text. Use the base shades for fills and graphics. Use the `-700` shades whenever colour carries text.

Neutrals and status colours are in the token file. Status colours always come with an icon and a label, never colour alone.

**Rules**
- Green means "go / money / done". Do not use it for warnings.
- One primary button per screen.
- Never put green text on teal or teal text on green. Use white or Green 100 on teal.
- Dark mode: teal-based surfaces, not pure black. Tokens are defined for both.

---

## 4. Typography

| Use | Font | Notes |
|---|---|---|
| Customer App, Vendor App, Landing | **Poppins** | Has Devanagari, so Hindi renders in the same family. |
| Admin CRM body and data | **Inter** | Tabular numbers for money and weights. |
| Fallback | Noto Sans Devanagari, system sans | |

Sizes are in the token file. Apps use a 16 px body. The CRM uses 13 px body (compact). Hindi needs about 10% more line height than English, so test every long string in Hindi.

---

## 5. Voice and tone

| Principle | Means | Example |
|---|---|---|
| Plain | Short sentences, no jargon | "Your pickup is booked for 4 pm." |
| Reassuring | Say what happens next | "We're finding a vendor near you." |
| Honest | Prices are estimates until weighed | "Estimated ₹420. Final price is set at pickup." |
| Respectful | Never blame the user | "That code has expired" not "You entered a wrong code" |

**By context**
- **Customer app:** warm and simple.
- **Vendor app:** direct and businesslike. Show money and distance first.
- **CRM:** neutral and compact. No marketing language.
- **Money, KYC, legal, deletion:** literal and exact. No jokes.
- **Push and WhatsApp:** under 100 characters where possible, one action each, Hindi or English based on the user's language setting.

---

## 6. Messaging

| Audience | Headline | Proof points |
|---|---|---|
| Household | "Sell your scrap without leaving home." | See rates first; pickup at your time; rate the vendor |
| Industry | "Regular scrap pickups for your business." | KYC-verified account; scheduled pickups; clear weight record |
| Vendor | "More pickups near your shop. One flat subscription." | No commission; you choose your radius; you set your own buying prices |

---

## 7. Imagery and iconography

- Real, well-lit photos of kabadiwalas, scales, bundles of paper and metal. No stock "recycling globe" art.
- Illustration: flat, rounded shapes, brand colours only.
- Icons: one set, 24 px grid, 2 px stroke, rounded caps (Lucide on web, the matching set in Flutter).
- Scrap category icons are custom and shared across all surfaces.

---

## 8. Surface rules

| Surface | Density | Radius | Notes |
|---|---|---|---|
| Customer App | Comfortable | 16 | Big primary CTA, 48 px buttons, haptics on key moments |
| Vendor App | Comfortable, data-forward | 12 | Money and distance in large type; offer countdown is prominent |
| Landing | Spacious | 16 | Mobile first; Hindi and English toggle; store badges; vendor sign-up CTA |
| Admin CRM | Compact (13 px body, 36–40 px rows, 32 px buttons) | 6 | Dedicated pages for create and edit; dialogs only for delete and toggles |
| Notifications (FCM, WhatsApp, email) | n/a | n/a | Use app icon, brand name `Scrapwale`, notification accent colour `#22B24C` |

---

## 9. Consistency checklist

- [ ] Colours come from tokens, never raw hex in components
- [ ] Text on colour passes 4.5:1 (3:1 for 18 px bold and up)
- [ ] Both languages checked for overflow
- [ ] Money always shows ₹ and two decimals where it matters
- [ ] Estimated vs final price is labelled
- [ ] Same status colours and labels in all apps and the CRM
- [ ] Wordmark used correctly, no unproven claims

## 10. Open brand items
- Final tagline.
- App icon and adaptive icon artwork.
- Custom scrap category icon set.
- Whether to register the "Scrapwale" trademark (the TM mark is used now).
