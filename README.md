# Scrapwale

Doorstep scrap pickup app for households and small businesses. Users discover scrap rates, schedule pickups, and track them from request to completion.

| | |
|---|---|
| **App name** | Scrapwale |
| **Package** | `com.ameetpandey.scrapwale` |
| **Platforms** | Android (min SDK 21), iOS (min 12.0) |
| **Framework** | Flutter |
| **Audience** | India (English / Hindi) |
| **Tagline** | Smart Recycling, as seen on Shark Tank India |

---

## Intent

Make selling scrap simple:

- Discover scrap rates before booking
- Schedule a doorstep pickup in a few taps
- Track the pickup lifecycle
- Manage account and saved addresses

**Segments:** Households (primary), Small businesses (secondary).

---

## Core User Flow

```
Install -> Get Started -> OTP Login -> Create Profile -> Home
  -> View Scrap Rates -> Schedule Pickup -> Track Pickup -> Manage Account
```

---

## Structure

### Screens

| Area | Summary |
|---|---|
| Splash / Get Started | Branding, "Smart Recycling", Shark Tank India badge, auto-login check |
| Auth | Phone + OTP only, no passwords, phone number is permanent |
| Profile | Name, optional email, pincode (GPS auto-detect), Household/Business, T&C (blocking) |
| Home | Greeting, active address, Schedule Pickup CTA, trust banner, impact metric, bottom nav |
| Products | Category chips, search, price cards, price disclaimer |
| Addresses | GPS-pinned map, flat/area/pincode, Home/Office/Other, primary address, serviceability check |
| Schedule Pickup | Size, date, time slot, weight, address, categories, then confirmation |
| Confirmation | Pickup ID (copyable), optional media (max 5 photos or 1 video), remarks |
| Tracking / History | Status timeline, pickup list grouped by status *(next phase)* |
| Account | Edit name/email, read-only phone, sign out, delete account *(upcoming phase)* |

### Bottom Navigation

Home, Products, My Pickups.

### Pickup Statuses

Placed, Scheduled, Out for Pickup (future), Completed, Cancelled.

### Key Business Rules

- Prices are indicative; the final price is set at pickup.
- Only operational pincodes can book; non-serviceable areas see a "Notify Me" option.
- GPS pin is mandatory for every address.
- Scrap size: Small (Bike) or Large (Mini Truck).
- Multiple scrap categories can be selected per pickup.
- Pickup creation is idempotent; slots are locked to prevent overbooking.

### Architecture

Clean architecture: `core/` (config, constants, theme, utils, shared widgets), `data/` (models, repositories, local/remote sources), `domain/` (entities, repositories, use cases), `presentation/` (splash, auth, home, products, pickup, tracking, account).

Environments: dev, staging, prod (separate API URLs, logging and Crashlytics settings; obfuscation in prod).

**Planned packages:** Go Router, Riverpod/Provider/Bloc, Dio, Flutter Secure Storage, Shared Preferences, Hive/Drift, Geolocator, Geocoding, Google Maps Flutter, Image Picker, Permission Handler, Firebase (Auth, Crashlytics, Analytics), Freezed.

### Core Entities

User, Address, Pickup, Pickup Slot, Scrap Category, Scrap Item, Media.

### Non-Functional Targets

API under 1s, app load under 3s, JWT sessions, OTP rate limiting, hard-delete account flow.

---

## Style (Design System)

**Colors**

| Role | Token | Hex |
|---|---|---|
| Primary | `primaryGreen` | `#2D7A3E` |
| Primary dark | `primaryGreenDark` | `#1F5F2E` |
| Primary light | `primaryGreenLight` | `#E8F5E9` |
| Accent | `accentOrange` | `#FF6B35` |
| Accent | `accentYellow` | `#FFA500` |
| Text | `textPrimary` / `textSecondary` / `textTertiary` | `#212121` / `#757575` / `#9E9E9E` |
| Surface | `backgroundWhite` / `backgroundGray` / `borderGray` | `#FFFFFF` / `#F5F5F5` / `#E0E0E0` |
| Status | success / warning / error / info | `#4CAF50` / `#FF9800` / `#F44336` / `#2196F3` |

**Typography:** Poppins. Headline 32/24/20, Body 16/14, Caption 12, Button 16 (semibold).

**Spacing:** 4, 8, 16, 24, 32, 48. **Radius:** 4, 8, 16, full.

---

## Development Roadmap (Prompt Series)

| # | Prompt | Status |
|---|---|---|
| 1 | Project Setup & Configuration | Done |
| 2 | Authentication System (OTP, profile, session) | Done |
| 3 | Core Navigation & Home Screen | Done |
| 4 | Product / Scrap Rates Module | Done |
| 5 | Address Management System | Done |
| 6 | Pickup Scheduling Flow | Done |
| 7 | Pickup Tracking & History | Next |
| 8 | Account & Settings | Planned |
| 9 | Media Upload & Utilities | Planned |
| 10 | Testing, Optimization & Deployment | Planned |

Each prompt follows an **Intent / Structure / Style** layout, is standalone but builds on the previous one, and contains no code or schemas.

---

## Backend Surface (Reference)

OTP auth, profile CRUD, scrap rates and categories, pincode serviceability, reverse geocoding, address CRUD, slot availability, pickup create/update/track, media upload.
