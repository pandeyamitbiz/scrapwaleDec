# Scrapwale App Design System (v1, 2026-11-12)

Applies to the Customer App (`The Scrapwale`) and the Vendor App (`Vendor TS`). Tokens live in `assets/design-tokens.json` and `assets/design-tokens.css`. The brand rules are in `docs/brand-guidelines.md`. This file is the rulebook for building screens.

**Locked look:** "Clear and familiar" (white, Poppins, 12 px corners, standard bottom tab bar, bordered cards, rate list with change chips) plus the Hindi hero card from "Door-step" (green card, Hindi headline, white button).

**Rule for builders (human or Claude):** build screens only from this system. If something is missing, add it here and to the token files first, then use it. Never use a raw hex, a one-off font size or an unlisted corner.

---

## 1. Colour tokens (light mode)

Contrast is WCAG 2.1, measured on 2026-11-12. Text needs 4.5:1 (3:1 for 18 px bold and up). Borders and icons that identify a control need 3:1.

### Surfaces and text

| Token | Value | Job | Contrast check |
|---|---|---|---|
| `color-bg` | #FFFFFF | Screen background | n/a |
| `color-bg-subtle` | #F7F9F9 | Search field fill, section bands | Text on it 15.2:1 |
| `color-surface` | #FFFFFF | Cards, sheets | Text on it 16.1:1 |
| `color-surface-sunken` | #EEF2F3 | Icon tiles, pressed secondary, disabled fill | Text on it 14.5:1 |
| `color-text` | #14232A | Body text, headings | 16.1:1 on white |
| `color-text-muted` | #55656A | Helper text, placeholders, captions | 6.1:1 on white, 5.8:1 on bg-subtle |
| `color-border` | #DCE3E5 | Decorative dividers and card outlines only | 1.3:1, **never** the only edge of a control |
| `color-border-strong` | #6B7B80 | Edges of fields, outline buttons, chips, toggle track | 4.4:1 on white (needs 3:1) |

### Actions and links

| Token | Value | Job | Contrast check |
|---|---|---|---|
| `color-brand` | #22B24C | Logo, illustrations, large fills. **No text.** | 2.8:1 on white, fails for text |
| `color-primary` | #15803D | Primary button fill, selected states, green text | 5.0:1 on white |
| `color-primary-hover` | #116A33 | Web and desktop hover | White on it 6.7:1 |
| `color-primary-pressed` | #0C4D26 | Primary button while pressed | White on it 9.5:1 |
| `color-primary-subtle` | #EAF8EE | Selected chip fill, banners, delta chips | #15803D on it 4.6:1 |
| `color-on-primary` | #FFFFFF | Text and icons on primary | 5.0:1 on #15803D |
| `color-accent` | #3B5BDB | Links and text buttons | 5.7:1 on white |
| `color-accent-subtle` | #EDF1FE | Pressed text button, info banner fill | #3B5BDB on it 5.0:1 |
| `color-focus-ring` | #3B5BDB | 2 px focus ring, 2 px gap | 5.7:1 on white |

### Status

Status always comes with an icon and a label, never colour alone.

| Token | Value | Job | Contrast check |
|---|---|---|---|
| `color-success` / `-subtle` | #15803D / #EAF8EE | Done, paid, KYC verified | 4.6:1 |
| `color-warning` / `-subtle` | #92400E / #FFF4E0 | Searching, check this | 6.5:1 |
| `color-danger` | #C92A2A | Error text on white, destructive button fill | 5.5:1 on white, white on it 5.5:1 |
| `color-danger-subtle` | #FEECEC | Error banner and field message fill | n/a |
| `color-danger-text` | #A61E1E | Error text on the subtle fill | 6.5:1 |
| `color-danger-pressed` | #A61E1E | Destructive button pressed | White on it 7.4:1 |
| `color-info` / `-subtle` | #3B5BDB / #EDF1FE | Neutral information | 5.0:1 |

### Disabled

Disabled controls are exempt from contrast rules but must stay readable.

| Token | Value | Job | Contrast |
|---|---|---|---|
| `color-disabled-bg` | #EEF2F3 | Disabled fill | n/a |
| `color-disabled-border` | #C3CDD0 | Disabled outline | n/a |
| `color-disabled-text` | #6B7B80 | Disabled label | 3.9:1 on #EEF2F3 |

### Hero card (Hindi hero)

| Token | Value | Job | Contrast check |
|---|---|---|---|
| `hero-bg` | #15803D | Hero card fill | n/a |
| `hero-text` | #FFFFFF | Headline and sub line | 5.0:1 on hero-bg |
| `hero-deco-a` / `hero-deco-b` | #22B24C / #7CD495 | Decorative shapes only. Never behind text | Decorative, 2.8:1 so no text |
| `hero-button-bg` / `hero-button-text` | #FFFFFF / #0A2C33 | The one button on the hero | 14.8:1 |

### Overlay

| Token | Value | Job |
|---|---|---|
| `scrim` | Teal 900 at 40% | Dim behind sheets and dialogs |

### Dark mode

Same token names, different values (set in `design-tokens.css`). Checked: text 14.0:1, muted 10.1:1, `color-border-strong` (Teal 300) 5.3:1, primary button (Teal 900 on Green 500) 5.3:1, danger text (Red 300) 7.0:1, warning text (Amber 300) 9.0:1, focus ring (Blue 300) 7.1:1. In dark mode the hero card uses Green 800 (white text 6.7:1).

---

## 2. Type scale

Font: **Poppins** (it includes Devanagari), then Noto Sans Devanagari, then system sans. Weights: 400, 500, 600 only. Minimum size 12 px. In Hindi, add **4 px to the line height**.

| Token | Size | Line (English / Hindi) | Weight | Used for |
|---|---|---|---|---|
| `display` | 28 | 36 / 40 | 600 | Money amounts (₹438), ETA |
| `title-lg` | 22 | 28 / 32 | 600 | Screen titles, hero headline |
| `title` | 18 | 24 / 28 | 600 | Section titles, sheet titles |
| `body-lg` | 16 | 24 / 28 | 400 | Default reading text |
| `label-lg` | 16 | 24 / 28 | 500 | Button labels |
| `body` | 14 | 20 / 24 | 400 | List rows, helper text, banners |
| `label` | 14 | 20 / 24 | 500 | Field labels, chips, tab labels |
| `caption` | 12 | 16 / 20 | 400 | Timestamps, step names, fine print |

Money: always `₹`, tabular numbers where the font allows, two decimals when the amount is final, a range ("₹28–31/kg") or "Est." when it is not.

---

## 3. Spacing, corners, shadows

**Spacing (4 pt grid):** `space-1` 4, `space-2` 8, `space-3` 12, `space-4` 16, `space-5` 20, `space-6` 24, `space-8` 32, `space-10` 40, `space-12` 48, `space-16` 64.

| Use | Value |
|---|---|
| Screen side margin | 16 |
| Card padding | 16 (hero card: 20) |
| Gap between related items | 8 |
| Gap between cards and rows | 12 |
| Gap between sections | 24 |
| Minimum touch target | 48 × 48 |
| Control height (button, field) | 48. Compact button 40. Chip 32 with a 48 touch area |

**Corners:** `radius-xs` 4 (progress bars, sheet handle), `radius-sm` 8 (icon tiles, delta chips), `radius-md` 12 (buttons, fields, cards, banners), `radius-lg` 16 (hero card, top of sheets), `radius-full` (chips, toggles, avatars). The CRM uses `radius-crm` 6.

**Shadows:** the look is flat. Cards use a border, not a shadow.

| Token | Value | Used for |
|---|---|---|
| `shadow-none` | none | Cards, rows, tab bar (it has a top border) |
| `shadow-sm` | 0 1px 2px, 8% | Header once the list scrolls under it |
| `shadow-sheet` | 0 −4px 16px, 12% | Bottom sheets |
| `shadow-md` | 0 4px 12px, 10% | Toasts, menus |
| `shadow-lg` | 0 12px 28px, 14% | Dialogs |

---

## 4. Icons

One set: **Lucide**, 24 px grid, 2 px stroke, round caps and joins (Flutter: `lucide_icons_flutter`). Sizes: 16 (inline with caption), 20 (inline with body, in chips), 24 (default, tab bar), 32 (empty states only). Icons take the colour of the text next to them. An icon-only button needs a text label for screen readers.

Starter set: `house`, `indian-rupee`, `clipboard-list`, `user`, `map-pin`, `chevron-down`, `chevron-right`, `arrow-left`, `x`, `search`, `bell`, `phone`, `shield-check`, `truck`, `check`, `circle-alert`, `triangle-alert`, `info`, `circle-check`, `camera`, `newspaper`, `package`, `laptop`, `wrench`, `calendar`, `clock`, `star`, `message-circle` (WhatsApp help).

Note: the look-and-feel mockups used Tabler icons as stand-ins. Build with Lucide.

---

## 5. Components and states

Every component lists its states. If a state does not apply, it says so.

### 5.1 Button

Height 48, radius `radius-md`, label `label-lg`, horizontal padding 24, icon 20 with 8 gap. One primary button per screen.

| Variant | Default | Pressed | Disabled | Error / destructive |
|---|---|---|---|---|
| **Primary** | Fill `primary`, text `on-primary` | Fill `primary-pressed` | Fill `disabled-bg`, text `disabled-text` | n/a |
| **Secondary** | Fill `bg`, 1 px `border-strong`, text `text` | Fill `surface-sunken` | Fill `disabled-bg`, 1 px `disabled-border`, text `disabled-text` | n/a |
| **Text** | No fill, text `accent` | Fill `accent-subtle` | Text `disabled-text` | n/a |
| **Destructive** | Fill `danger`, text white | Fill `danger-pressed` | As disabled | Is the error variant. Use only for cancel order and delete account |

Also: **Loading** keeps the width, replaces the label with a 20 px spinner and ignores taps. **Focus** (keyboard, switch access): 2 px `focus-ring` with a 2 px gap. Avoid disabling a button when a reason can be shown instead; if you must, say why next to it.

### 5.2 Field

Height 48 (multi-line 96), radius `radius-md`, 1 px `border-strong`, fill `bg`, text `body-lg`, label above in `label`, helper below in `caption` `text-muted`. Placeholder is `text-muted`, an example of valid input ("Pincode or area"). OTP boxes are 48 × 48 with the same states.

| State | Border | Other |
|---|---|---|
| Default | 1 px `border-strong` | Placeholder shown |
| Pressed / focused | 2 px `focus-ring` | Caret visible, label unchanged |
| Filled | 1 px `border-strong` | Text in `text` |
| Disabled | 1 px `disabled-border` | Fill `disabled-bg`, text `disabled-text` |
| Error | 2 px `danger` | `circle-alert` icon plus message in `danger-text` below. Say what happened and what to do |

### 5.3 Chip

Two kinds. **Choice chip** (filters, slots, Cash/UPI): height 32, radius full, `label`, 12 px side padding, 8 gap between chips. **Status chip** (read-only): same size, uses the status colours with an icon and label.

| State | Choice chip |
|---|---|
| Default | Fill `bg`, 1 px `border-strong`, text `text` |
| Selected | Fill `primary-subtle`, 1 px `primary`, text `primary`, leading `check` icon |
| Pressed | Fill `surface-sunken` |
| Disabled | Fill `disabled-bg`, 1 px `disabled-border`, text `disabled-text` |
| Error | n/a (a required group shows an error message under the group) |

### 5.4 Toggle

Track 52 × 32 (radius full), thumb 24 (white), 4 inside gap. The row is at least 48 high with the label on the left.

| State | Track | Thumb |
|---|---|---|
| Off | `border-strong` | White, left |
| On | `primary` | White with `check`, right |
| Pressed | As current state | Thumb widens to 28 |
| Disabled off / on | `disabled-border` / `primary-subtle` | White |
| Error | n/a. A required consent row shows an error message under it | |

### 5.5 Messages

Radius `radius-md`, padding 12, icon 20 at the left, title `label`, body `body`. Always icon plus text.

| Message | Fill | Icon and text colour | Use |
|---|---|---|---|
| Info | `info-subtle` | `info` | Neutral notes, "Final price is set at pickup" |
| Success | `success-subtle` | `success` | "Pickup booked" |
| Warning | `warning-subtle` | `warning` | "Vendor is running late" |
| Error | `danger-subtle` | `danger-text` | "That code has expired. Request a new one" |

States: Default; **Pressed** (its action link gets `accent-subtle`); **Disabled** n/a; **Dismissed** removes it with a 200 ms fade. Field message: `caption` with a 16 px icon. **Toast**: fill `text` (#14232A), text white (16:1), radius `radius-md`, `shadow-md`, 4 seconds, with at most one text action. Never use a toast for an error the user must act on.

### 5.6 Cards and rows

- **Card:** fill `surface`, 1 px `border`, `radius-md`, padding 16, no shadow. The tappable state (pressed) is fill `surface-sunken`.
- **Rate row:** 48 high, 28 px icon tile (`radius-sm`, `surface-sunken`), name `label`, range `body`, change chip (`primary-subtle` for up, `surface-sunken` for no change).
- **Hero card:** `hero-bg`, `radius-lg`, padding 20. Hindi headline in `title-lg` white, one `body` sub line in white, one white button (`hero-button-*`, 40 high, `radius-md`). Decorative shapes sit in the right third and never under text. Pressed button: fill `primary-subtle`.
- **Tab bar:** white, 1 px top `border`, 4 tabs (Home, Rates, Orders, Account), icon 24 plus `label`/12 px text, selected tab in `primary`, unselected `text-muted`. Height 56 plus the system inset.
- **Bottom sheet:** `surface`, `radius-lg` on top corners, 4 × 24 handle (`radius-xs`), `shadow-sheet`, `scrim` behind.

### 5.7 Vendor pickup flow (added 2026-11-12, vendor app only)

These screens had no prototype. They use only the components above and add no new colours, sizes or corners. Status: **waiting for product-owner review.**

**Money (confirmed 2026-11-12):** the vendor pays Scrapwale a fee (subscription or one-time, set in admin). The vendor pays the customer directly, in cash or UPI, for the scrap. Scrapwale is not part of that payment and takes no commission.

**Screen order:** Start tracking → On the way → Reached → Verify scrap (actual type, weight, price; 2 photos) → Done → Pay customer → Order completed. State names follow `BACKEND_SPEC` 3.3 (Assigned, Enroute, Arrived, Verifying, Completed, Cancelled). The app shows Verifying as "Pay customer".

- **Stage banner:** one message at the top, changing with the state. Start = Info, On the way = Info, Reached = Success, Pay customer = Warning (shows the amount), Order completed = Success, Cancelled = Warning. Swaps with a 200 ms fade.
- **Tracking card (On the way):** Card with a 12 px `primary` dot inside a 40 px `primary-subtle` circle that pulses (opacity .2 to .6, 1.4 s; still when the system asks for reduced motion), `label` "Live location is on" and a `caption` saying who can see it.
- **Progress list:** a Card with four rows (Accepted, On the way, Reached, Paid and completed). Done and current rows: 20 px check or radio icon in `primary`. Later rows: `border-strong` icon and `text-muted`.
- **Status chip (Orders):** `radius-full`, padding 8 × 2, 16 px icon plus `caption`. Accepted `info-subtle`, On the way and Pay customer `warning-subtle`, Reached and Completed `success-subtle`, Cancelled `danger-subtle`.
- **Verify card (one per scrap line):** a type selector on top (48 high, 1 px `border-strong`, `radius-md`, the type name in `label-lg`, "Change type" in `info`). A `caption` under it says what the customer listed, "Customer listed Paper" if the type was changed, or "Added by you". Below, two fields side by side (weight or count, price per unit) using the Field spec in 5.2 with a `caption` label above. Last row: item total in `label`. A trash button (48 × 48, `danger-text`) shows when there is more than one line.
- **Recalculation:** changing the scrap type switches kg or piece and refills the price with the vendor's own rate for that type. A `caption` in `primary` says "Price updated from your rates". The vendor can still edit the price. The total updates as they type. Weight accepts one decimal for kg and whole numbers for pieces.
- **Add line:** a Secondary button "Add another scrap type" below the cards, for scrap the customer did not list. A weight of 0 leaves a line out of the total, but at least one line needs a weight.
- **Type picker:** Bottom sheet with Household and Industry groups of chips. Types already used on another line are hidden. The current type is shown selected.
- **Field errors:** the field border turns `danger` and a `caption` in `danger-text` sits below it. An Error message at the top says what to fix.
- **Photos (minimum 2, maximum 4):** a count "1/2" in `label` (`success` once the minimum is reached). Tiles are 64 × 64, `radius-md`, `surface-sunken`. The add tile has a 1 px outline (`border-strong`, `danger` when photos are missing) with a 24 px icon and `caption` text in `primary`. The last photo has a 32 px remove button with a `border` outline.
- **Total row:** a Card with `label-lg` on the left and the amount in `title-md` on the right. Rupee amounts use Indian digit grouping (₹1,23,456). On the Pay customer screen the amount is shown in `display-md` inside the lines card.
- **Confirm sheets:** Bottom sheet with `title-md` heading, `body` in `text-muted`, a full-width primary button, and a centred text button under it. Safe actions put the action on the primary button (Confirm weights, Yes paid). Destructive actions (Release, Log out) make "keep" the primary button and put the action as a `danger-text` link. Used for Confirm the weights, Have you paid, Release pickup and Log out.
- **Footer:** pinned bar with a 1 px top `border`. One primary button, then text buttons (Call customer, Release pickup) underneath until the weighing is done. Release is not offered after the vendor confirms the weights.
- **Rule:** after "Done" the weights cannot be changed. If the customer disputes the weight, price or type, the order becomes Under review (Disputed) and an admin decides.
- **Under review (Disputed):** status chip `danger-subtle` with a warning icon. Stage banner is an Error message ("Customer questioned this order. Do not pay yet."). The pay button is removed; only Call customer stays. A Card shows "Customer says" (the reason and the customer's comment), "Your reply", and, once decided, "Decision from Scrapwale" with a `success` label. A primary "Add your reply" button (secondary "Edit your reply" afterwards) opens a bottom sheet with a multi-line field (at least 10 characters, 500 max) and "Send reply". When the admin decides, the order goes to Order completed with the corrected lines and total, and the decision stays visible on the order.

**Open:** photos are placeholder tiles until camera and storage are wired. Live location is a mock until GPS is wired. Disputes are raised and resolved by debug buttons until the customer app and admin CRM exist.

### 5.8 Vendor account pages (added 2026-11-12, vendor app only)

Pages opened from the Account tab. They use only the components above and add no new colours, sizes or corners. Status: **waiting for product-owner review.** Each page has a back button, a `title-lg` heading, the content, and a pinned footer with one primary button where there is something to save or pay. Every page has loading (skeleton), error (Error message plus "Try again") and empty states.

- **Manage plan:** Card with the current plan and its end date (`danger-text` once ended), then Monthly / Yearly option tiles (same as the onboarding plan screen), the Info message about secure payment, then "Payment history". Footer: Pay ₹amount. A failed payment swaps the Info message for an Error message. History rows are 48 high: 28 px icon tile, plan name in `label`, "date · invoice number" in `caption`, amount in `label-lg`, chevron. Tapping a row opens a bottom sheet with the invoice number, date, plan and amount, and a primary "Copy invoice number" button.
- **Shop details:** Fields for shop name, owner, business name and GST (not shown for household-only vendors) and address (multi-line). The phone number is a read-only row on `surface-sunken` with a lock icon, with "Ask support" next to the help text. When the business name, GST or address is edited, an Info message says the team will check the change again. Leaving with unsaved edits opens a destructive confirm sheet (keep editing is primary, discard is the `danger-text` link).
- **Multi-line field:** the Field spec in 5.2 with 2 to 6 lines, used for address and support messages. Everything else (border, error, help text) is unchanged.
- **Notifications:** 48-high rows with icon tile, `label` title, `caption` sub line and a toggle (5.4). "New pickup requests" is always on and shows the toggle disabled-on. Changes apply at once, with no Save button. An Info message at the bottom explains how to allow notifications in phone settings.
- **Help and support:** a Card with a primary WhatsApp button, then "Common questions" (rows that expand to a `body` answer in `text-muted`), then "Your requests" with a "New request" text link.
- **Support request:** topic as single-select chips (Plan and payment, Pickups, Rates, Account and KYC, Other) and a message of at least 10 characters. The status chip uses the same shape as the Orders chip: Waiting `info-subtle`, Replied `success-subtle`, Closed `surface-sunken`. The detail page shows the vendor's message in a Card, the team's reply in a second Card, and "Withdraw request" as a `danger-text` link behind a destructive confirm sheet. A withdrawn request stays in the list, marked Closed.
- **Delete account:** a quiet `text-muted` link under Log out. It opens a destructive confirm sheet that lists what is removed (profile, shop address, phone number, KYC files, settings) and what is kept without the vendor's name (past orders and payment records), says the plan ends, and says it cannot be undone. "Keep my account" is the primary button.

**Open:** the address is plain text here; changing the map pin is not built. The support WhatsApp button is a mock until the number comes from platform settings and a launcher is added.

---

## 6. Change rule

1. Need a new colour, size, corner, icon or component state? Add it here and to the token files.
2. Run a contrast check and record the number.
3. Tell the product owner what was added.
4. Only then use it in a screen.
