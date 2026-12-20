# Swiggy Treats

**One group. One order. Your way to pay.**

Swiggy Treats is a prototype for Swiggy's *Food for Thought 2.0* challenge. It is built for how students actually eat: together.

One person starts a group order and shares a link. Everyone picks their own food from the **real Swiggy menu**, and the host gets **one real Swiggy cart** for the whole group. Then the group chooses how to pay:

| Mode | Who pays | Good for |
|---|---|---|
| 🎉 **Treat** | The host pays the whole bill | Placement, birthday or results treats |
| 🤝 **Chip-in** | The host covers up to ₹X of each friend's share; anyone who orders more pays only the extra | Treats on a budget |
| 🧾 **Split** | Each person pays for their own food plus a fair share of delivery and taxes | Hostel hangouts, Friday night orders |

In **Split**, a person can mark a dish as shared with guests who agree to share it. The dish price is divided equally among them; the combined Swiggy cart keeps the same item quantity.

Every restaurant, menu, price and bill comes live from Swiggy, through Swiggy's official MCP servers. Nothing is AI-generated and there is no mock data. The prototype **never places an order**: it only fills the host's Swiggy cart, and the host reviews and pays in the Swiggy app.

---

## Contents
- [The demo journey](#the-demo-journey)
- [Ideas we built on, and the evidence behind them](#ideas-we-built-on-and-the-evidence-behind-them)
- [How it works](#how-it-works)
- [How the split is calculated](#how-the-split-is-calculated)
- [What is real and what is demo](#what-is-real-and-what-is-demo)
- [Setup](#setup)
- [API keys and configuration](#api-keys-and-configuration)
- [Project structure](#project-structure)
- [API reference](#api-reference)
- [Safety and privacy](#safety-and-privacy)
- [Known limitations](#known-limitations)

---

## The demo journey

```mermaid
flowchart LR
    A["1 · Host creates<br/>a Split group"] --> B["2 · Shares link<br/>or QR code"]
    B --> C["3 · Friend joins<br/>with just a name"]
    C --> D["4 · Both add items<br/>from the real menu"]
    D --> E["5 · Dashboard<br/>updates live"]
    E --> F["6 · Update Swiggy cart:<br/>exact split bill"]
    F --> G["7 · Switch to Treat:<br/>host pays all"]
    G --> H["8 · Squad Credits<br/>(illustrative)"]

    style A fill:#FFF4EB,stroke:#FC8019
    style F fill:#E8F6F0,stroke:#0F8A65
    style G fill:#FFF4EB,stroke:#FC8019
    style H fill:#FFF4EB,stroke:#FC8019
```

### What each screen does

**1. Create a group** (`/`)
- Choose **Treat**, **Chip-in** or **Split**.
- Enter your name, a group name (one is suggested, e.g. "Aadil's Placement Treat") and the delivery address from your Swiggy account.
- Optionally set a closing time and a **pickup point** (e.g. "LBS Hall main gate").
- In Treat mode you can set a hard per-person limit. In Chip-in mode you set how much you cover per person.
- Pick an open restaurant near the address.

**2. Invite** (the share sheet)
- A link, a QR code and a ready-to-paste message for the group chat.

**3. Join** (`/g/<id>`)
- A guest sees the group name, restaurant, deadline and payment mode.
- They join with just a name and their veg/non-veg preference.
- A "New to Swiggy?" box shows the illustrative first-order bonus.

**4. Menu & group**
- The full Swiggy menu: images, prices, descriptions, veg marks, bestsellers.
- Search, category chips and a veg-only filter.
- Sizes and options (Half/Full, etc.) come from Swiggy.
- Each person adds, removes and changes quantities of their own items.
- **Picked by your group:** a strip of dishes friends already chose, with **+ Same** to add the exact dish and size in one tap. A dish another member picked also shows their avatar in the menu.

**5. Live dashboard**
- People joined, people who added items, people done, item value and the closing countdown.
- Each member's items and subtotal.
- The host can remove an item or a member, or close ordering early.
- A count of guests who are **new to Swiggy**.
- **Gate pickup:** the host sets the meeting point, and a member volunteers ("I'll collect it") or the host picks someone.

**6. Review & pay**
- The consolidated order, grouped by dish, with chips showing who picked what.
- **Update Swiggy cart** puts everything in one cart and shows Swiggy's real bill.
- **Group offers:** live Swiggy coupons for the group's cart (e.g. FLAT100, −₹100), plus any restaurant deals or free delivery already in the bill. The host can apply a listed coupon or type a code, and Swiggy decides whether it applies. Savings flow into everyone's share automatically.
- Split mode adds a "who pays what" table with demo Pending/Paid statuses.

**7. Switch mode**
- The host can switch between Treat, Chip-in and Split at any time, and change the chip-in amount. The cart is kept.

**8. Squad Credits**
- An illustrative reward wallet: credits are shown as pending and become credited when the host marks the order as completed (a demo button).
- The host sees how many new customers the group brought in. Each guest gets a **Host your own group** button that opens the create page with their name filled in.

---

## Ideas we built on, and the evidence behind them

We studied the public write-ups from *Food for Thought 2025* finalists. We kept only ideas that our own IIT Kharagpur research supports (`survey_results.md`, N=79, and `campus_observations.md`):

| Idea from a 2025 team | Our evidence at KGP | What Swiggy Treats does |
|---|---|---|
| **Apex (MICA, Top 8):** who goes to the gate to collect the order | Delivery partners can't enter the halls (O3) | **Gate pickup:** one meeting point and one named collector, shared with the group |
| **Team Crackle (IIFT, Top 50):** Split Pay | Budget is the top pain for treat-givers (44%) | **Chip-in:** the host covers a fixed amount per person; friends pay only above it. This sits between Treat and Split |
| **Good Foodies (IIM Lucknow, winner):** growth through social, campus-first ordering | Only 46% of students use Swiggy at KGP; 25% use no delivery app | **Guest → customer → host loop:** new-to-Swiggy guests are counted, earn an illustrative first-order bonus, and can start their own group |
| **Team Crackle:** Campus Favourites, community discovery | Deciding is the top pain overall (56%) | **Picked by your group:** friends' real choices with one-tap "+ Same". It uses only this group's data, never made-up campus statistics |

We did not build XP or leaderboards (gamification is already well covered), smart lockers, dine-out (going out is rare at KGP, per O6) or AI ordering (the menu is the user's own choice).

```mermaid
flowchart LR
    A["Existing Swiggy user<br/>hosts a group"] --> B["Friends join by link<br/>(some new to Swiggy)"]
    B --> C["One cart, one order<br/>Treat · Chip-in · Split"]
    C --> D["Squad Credits<br/>(illustrative)"]
    D --> E["Guest taps<br/>'Host your own group'"]
    E --> A
    style A fill:#FFF4EB,stroke:#FC8019
    style E fill:#E8F6F0,stroke:#0F8A65
```

---

## How it works

### Architecture

```mermaid
flowchart LR
    subgraph Browser["Browsers (host + friends)"]
        H["Create page<br/>index.html · home.js"]
        P["Group page<br/>group.html · group.js"]
    end

    subgraph Server["Node server (Express) · localhost:3000"]
        R["server.js<br/>REST API + QR"]
        GR["groups.js<br/>groups, pricing, split, credits"]
        SW["swiggy.js<br/>OAuth + MCP client<br/>+ tool allowlist"]
        DB[(".groups.json")]
        TK[(".swiggy-auth.json")]
    end

    subgraph Swiggy["Swiggy MCP · mcp.swiggy.com"]
        F["food server"]
    end

    H -- fetch --> R
    P -- "fetch + poll every 2.5 s" --> R
    R --> GR
    GR --> DB
    GR --> SW
    SW --> TK
    SW -- "streamable HTTP<br/>Bearer token" --> F
```

- **No database server.** Groups are kept in memory and saved to `.groups.json`, so they survive restarts.
- **Live updates use polling.** Every open group page asks the server for the group about every 2.5 s. It re-renders only when something changed.
- **Identity is per browser tab.** Each joined member gets a random token, kept in the tab's `sessionStorage`, so two tabs can be two different people in a demo. The host's token is also kept in `localStorage`, so the host can return.

### Connecting to Swiggy (OAuth, no API key)

The host connects their own Swiggy account once. Swiggy MCP uses **OAuth 2.1 with PKCE**, so the app never sees the phone number, OTP or password.

```mermaid
sequenceDiagram
    autonumber
    actor Host
    participant App as Swiggy Treats server
    participant Swiggy as Swiggy (mcp.swiggy.com)

    Host->>App: Click "Connect Swiggy" (/login)
    App->>Swiggy: Register client (first time only)
    App->>Host: Redirect to Swiggy login page (PKCE challenge)
    Host->>Swiggy: Phone number + OTP (on Swiggy's own page)
    Swiggy->>App: Redirect to /callback with a code
    App->>Swiggy: Exchange code + PKCE verifier for tokens
    App->>App: Save tokens to .swiggy-auth.json
    Note over App,Swiggy: Expired tokens are refreshed automatically
```

### From menu to one Swiggy cart

```mermaid
sequenceDiagram
    autonumber
    actor Friend
    actor Host
    participant App as Server
    participant MCP as Swiggy food MCP

    Host->>App: Create group (restaurant, address, mode)
    Friend->>App: Open link, join with a name
    App->>MCP: get_restaurant_menu (all pages, cached 10 min)
    MCP-->>App: Categories, items, prices, images
    Friend->>App: Add items (PUT my lines)
    App->>MCP: search_menu (only for dishes with sizes/options)
    App->>App: Check every line against the real menu,<br/>merge duplicates, enforce Treat limit
    Host->>App: "Update Swiggy cart"
    App->>MCP: update_food_cart (all members' items, merged)
    App->>MCP: get_food_cart
    MCP-->>App: Swiggy's prices, delivery, taxes, to pay
    App->>App: Match cart lines to members, compute bill
    App-->>Host: Bill (Treat or Split) · nothing ordered
    Host->>Host: Opens the Swiggy app, reviews, pays
```

**Swiggy MCP tools used**

| Step | Tool |
|---|---|
| Saved delivery addresses | `get_addresses` |
| Restaurants open now near the address | `search_restaurants` |
| Full menu, every page | `get_restaurant_menu` |
| Sizes and options (Half/Full, etc.) | `search_menu` (`variantsV2` / `variations`) |
| One cart for the whole group | `update_food_cart` |
| The real bill | `get_food_cart` |
| Coupons for the group's cart | `fetch_food_coupons` |
| Applying a coupon | `apply_food_coupon` |

### Group lifecycle

```mermaid
stateDiagram-v2
    [*] --> Open: Host creates group
    Open --> Open: People join, add or edit items
    Open --> Closed: Host closes ordering<br/>or deadline passes
    Closed --> Open: Host reopens
    Open --> CartReady: Host updates Swiggy cart
    Closed --> CartReady: Host updates Swiggy cart
    CartReady --> Open: Anyone edits items<br/>(cart is cleared, must be rebuilt)
    CartReady --> CartReady: Switch Treat / Chip-in / Split<br/>(cart kept)
    CartReady --> Completed: Host marks order completed (demo)
    Completed --> [*]: Squad Credits credited (illustrative)
```

If anything changes after the cart is built (items edited, a member removed), the cart, payment statuses and credits are cleared. The bill on screen therefore always matches the current order.

---

## How the split is calculated

Swiggy's cart is the source of truth. Prices come from `get_food_cart`, not from the menu. This matters because some restaurants add default options in the cart, such as "With extra cheese" (+₹50), and item discounts appear only there.

```mermaid
flowchart TD
    A["Swiggy cart<br/>item prices · delivery · taxes · discounts · to pay"] --> B["Each person's food =<br/>sum of (cart unit price × qty) for their items"]
    A --> C["Shared extras =<br/>to pay − total food"]
    B --> D["Each person's share of extras =<br/>extras × (their food ÷ total food)"]
    C --> D
    D --> E["Round each share to ₹1"]
    E --> F["Host absorbs the rounding difference"]
    F --> G["✅ Sum of shares = Swiggy's to pay, exactly"]
```

**Worked example** (from a live test at Mr. Pizza):

| | Food (Swiggy prices) | + Share of delivery & taxes | Pays |
|---|---:|---:|---:|
| Saurabh (host) | ₹850 | ₹98 | **₹948** |
| Priya | ₹440 | ₹51 | **₹491** |
| **Total** | ₹1,290 | ₹149 | **₹1,439** = Swiggy's to pay |

The same shares drive all three modes. The host always pays Swiggy; the modes differ in what friends pay back:

| Mode | A friend pays the host | The host's net cost |
|---|---|---|
| Treat | ₹0 | The whole bill |
| Chip-in (₹X) | max(0, share − X) | The bill minus what friends pay back |
| Split | Their full share | Their own share |

**Chip-in example** (live test, host covers ₹200 each, Swiggy's amount to pay ₹1,450):

| | Share | Covered by host | Pays |
|---|---:|---:|---:|
| Saurabh (host) | ₹603 | | **₹1,003** (own ₹603 + ₹400 chipped in) |
| Priya | ₹245 | −₹200 | **₹45** |
| Aadil | ₹602 | −₹200 | **₹402** |
| **Total** | ₹1,450 | −₹400 | **₹1,450** |

---

## What is real and what is demo

| Feature | Status |
|---|---|
| Restaurants, menus, prices, images, veg marks, sizes | ✅ Real (Swiggy MCP) |
| One shared cart in the host's Swiggy account | ✅ Real (`update_food_cart`) |
| Delivery fee, taxes, discounts, final amount | ✅ Real (`get_food_cart`) |
| Coupons and applying them | ✅ Real (`fetch_food_coupons`, `apply_food_coupon`); shown as applied only when Swiggy reports a discount above ₹0 |
| Split amounts | ✅ Calculated from the real bill and adds up exactly |
| Placing the order and paying Swiggy | 🙋 Done by the host **in the Swiggy app** |
| Friends' Pending/Paid status in Split | 🧪 **Demo**: no money moves |
| "Order placed & delivered" button | 🧪 **Demo**: Swiggy MCP doesn't report delivery here |
| Squad Credits (₹30 each, +₹50 first-order bonus) | 🧪 **Illustrative**: not an official Swiggy offer |
| Gate pickup point and collector | ✅ Real coordination in the group, **not sent to Swiggy** |
| "Host your own group" for guests | 🧪 Prototype: it uses the same connected Swiggy account on this computer |
| Guest joining with only a name | 🧪 Prototype: no Swiggy account is created or signed in |

Every demo item is also labelled as demo or illustrative in the app.

---

## Setup

**You need:**
- Node.js 20 or newer (built on Node 24).
- A Swiggy account with at least one saved delivery address.

```powershell
cd treats-app
npm install
npm start
```

Then open **http://localhost:3000**:

1. Click **Connect Swiggy** and log in on Swiggy's page with your phone number and OTP. This is the host's account.
2. Create a group: choose Treat, Chip-in or Split, add your name and the group name, set an optional closing time and pickup point, then pick a restaurant.
3. Share the link. **To act out friends in a demo, open the link in another tab or window.** Each tab can join as a different person.
4. When everyone has added food, open **Review & pay** and click **Update Swiggy cart**.
5. Check the cart in the Swiggy app. **Empty it afterwards if you were only testing.**

> The share link points to `localhost`, so it only opens on the computer running the server. Friends on other phones would need the server hosted somewhere they can reach, which this prototype doesn't do.

---

## API keys and configuration

**No API keys are needed.** Swiggy access uses the OAuth login above: the host signs in with Swiggy, and the app stores the resulting tokens locally.

| File | What it holds | Created by | Share it? |
|---|---|---|---|
| `.swiggy-auth.json` | Swiggy OAuth client id and access/refresh tokens | Clicking **Connect Swiggy** | ❌ Never |
| `.groups.json` | Groups, members' names and their orders | The app, as you use it | ❌ No |
| `.env` | Optional settings (see below) | You | ❌ Never |

All three files are in `.gitignore`. To disconnect Swiggy, click **Log out** on the home page, or delete `.swiggy-auth.json`.

**Optional settings in `.env`:**

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port the server listens on. The Swiggy login redirect uses `http://localhost:<PORT>/callback`. |

> `.env.example` and `src/gemini.js` are left over from an earlier AI-planner version and are no longer used. The current app makes no Gemini calls and needs no `GEMINI_API_KEY`.

---

## Project structure

```
treats-app/
├── src/
│   ├── server.js     Express server: REST API, Swiggy login routes, QR codes
│   ├── groups.js     Groups, menu and options, price checks, cart building, split bill, credits
│   ├── swiggy.js     Swiggy MCP client: OAuth 2.1 + PKCE, token refresh, tool allowlist
│   └── log.js        In-memory log of Swiggy calls (GET /api/logs)
├── public/
│   ├── index.html    Create-a-group page
│   ├── home.js       Create flow: mode, names, closing time, restaurant search
│   ├── group.html    Group page shell
│   ├── group.js      Menu, join, dashboard, review & pay, credits, invite
│   ├── common.js     Shared helpers: API calls, formatting, tab identity, toasts
│   ├── theme.js      Tailwind theme (Swiggy orange, type)
│   └── styles.css    Components: cards, menu rows, sheets, badges
└── scripts/
    └── dump-schemas.js   Saves all Swiggy MCP tool schemas to schemas.json (after connecting)
```

---

## API reference

Requests that change a group send the member's token in an `x-token` header. Host-only actions check that the token belongs to the host.

| Method | Path | Who | What it does |
|---|---|---|---|
| GET | `/login`, `/callback` | Host | Swiggy OAuth sign-in |
| GET | `/api/status` | Anyone | Whether Swiggy is connected |
| POST | `/api/logout` | Host | Forget the Swiggy tokens |
| GET | `/api/addresses` | Host | Saved Swiggy addresses |
| GET | `/api/restaurants?q=&addressId=` | Host | Open restaurants near the address |
| POST | `/api/groups` | Host | Create a group |
| GET | `/api/groups/:id` | Anyone with the link | Group, members, totals, bill, credits |
| GET | `/api/groups/:id/menu` | Anyone | Full restaurant menu |
| GET | `/api/groups/:id/options/:itemId` | Anyone | Sizes and options for a dish |
| POST | `/api/groups/:id/join` | Guest | Join with a name; returns a member token |
| PUT | `/api/groups/:id/members/:mid/lines` | That member or host | Replace that member's items |
| POST | `/api/groups/:id/members/:mid/status` | Member or host | Done choosing; paid (demo, Split only) |
| DELETE | `/api/groups/:id/members/:mid` | Host | Remove a member |
| POST | `/api/groups/:id/lock` | Host | Close or reopen ordering |
| POST | `/api/groups/:id/mode` | Host | Switch Treat / Chip-in / Split (`cap` = limit or chip-in amount) |
| POST | `/api/groups/:id/pickup` | Host; members for themselves | Set the pickup point (host) or who collects (host, or a member volunteering) |
| POST | `/api/groups/:id/cart` | Host | Update the Swiggy cart, fetch the bill and coupons |
| POST | `/api/groups/:id/coupon` | Host | Apply a coupon code to the Swiggy cart (`{ code }`) |
| POST | `/api/groups/:id/coupons/refresh` | Host | Check Swiggy for coupons again |
| POST | `/api/groups/:id/complete` | Host | Mark order completed (demo; unlocks credits) |
| GET | `/api/groups/:id/qr.svg` | Anyone | QR code for the group link |
| GET | `/api/credits` | Anyone | Illustrative credit values |
| GET | `/g/:id` | Anyone | The group page |

---

## Safety and privacy

- **No orders can be placed.** `src/swiggy.js` has an allowlist of Swiggy tools; anything not on it is refused before it reaches Swiggy. Ordering, payment and table-booking tools are not on the list. The only tools that change anything are cart edits, coupon tools and Instamart cart tools.
- **No money moves.** Split payment statuses are labels in this app only.
- **Prices can't be faked.** Every item a member adds is checked on the server against the live menu and options. Prices sent from the browser are ignored.
- **Member actions need a token.** Members can only edit their own items. Only the host can build the cart, switch modes, remove people or close ordering.
- **Keep it private.** Swiggy asked challenge teams to keep prototypes private. Don't publish the app, and don't share `.env`, `.swiggy-auth.json` or `.groups.json`.

---

## Known limitations

- **Links only work on this computer** (`localhost`). There is no hosting, so "friends" are other browser tabs during a demo.
- **One host account.** The cart lives in the Swiggy account that connected. One group's cart replaces whatever was in that account's cart before.
- **Cart prices can differ from menu prices.** Some restaurants add default options (e.g. extra cheese) in the cart. The app shows the difference and uses Swiggy's cart prices for the bill.
- **Polling, not push.** Updates appear within about 2.5 seconds.
- **Coupons depend on Swiggy.** Swiggy MCP lists only coupons valid for cash on delivery, so many restaurants show none; app-only payment offers appear in the Swiggy app at checkout. Swiggy can also apply its best coupon by itself when the cart is updated (seen with FLAT100 at Taaz Biryani), and there is no "remove coupon" tool.
- **Credits and payment collection are simulations,** as listed in [What is real and what is demo](#what-is-real-and-what-is-demo).
