# Swiggy Treats: group orders for Food for Thought 2.0

Campus food is a group activity, but Swiggy is built for one person ordering for one person. This prototype lets one host start a group order and share a link. Everyone adds their own food from the real Swiggy menu, and the host gets one real Swiggy cart. Everything runs on **live Swiggy MCP data**.

One group. One order. Your way to pay. No AI picks your food: everyone browses the real menu (search, categories, veg-only) and adds their own items.

Two ways to pay. The host can switch between them at checkout and the cart stays the same.
- **Treat (host pays).** Friends pick their own food, optionally within a per-person limit that the menu and the server both enforce. The host pays the whole Swiggy bill.
- **Split.** Each person pays Swiggy's actual price for their own food. Delivery, taxes and discounts are shared in proportion to what each person ordered, and the shares add up exactly to Swiggy's bill.

What the group page has:
- **Invite:** group name, closing time with a live countdown, a share link and a QR code. Guests see the group name, restaurant, deadline and payment mode, then join with just a name.
- **Live dashboard:** people joined, people who added items, people done, item value, and each person's items and subtotal. It updates every few seconds.
- **Review & pay:** the consolidated order shows who picked each dish. **Update Swiggy cart** gives Swiggy's real bill. The host then checks it and pays in the Swiggy app; nothing is ordered from here.

**Labelled as demo:**
- **Split payment status** (Pending/Paid). No money moves; real collection would need a payment integration.
- **Squad Credits.** ₹30 per person after a completed order, plus a ₹50 first-Squad-order bonus. These values are illustrative prototype assumptions, not Swiggy offers, and "order completed" is a demo button.

## How it uses Swiggy MCP
| Step | Tools |
|---|---|
| Saved addresses | `get_addresses` |
| Restaurants open now | `search_restaurants` |
| Full menu, all pages | `get_restaurant_menu` |
| Sizes and options (Half/Full etc.) | `search_menu` (`variantsV2` / `variations`) |
| One cart for the whole group, then the real bill | `update_food_cart`, `get_food_cart` |

**Safety:** `src/swiggy.js` only allows read tools and cart edits. Placing orders, payment and table booking are blocked in code. The host checks the cart and pays in the Swiggy app.

Notes from live data:
- Some restaurants add a default option to dishes listed without options (for example "With extra cheese", +₹50). The cart is the source of truth for prices, and the split uses the cart's prices.
- Item discounts show up in the cart's `final_price`. The split uses those prices, so discounts reach the people who ordered those dishes.

## Run it
```powershell
cd treats-app
npm install
npm start                   # http://localhost:3000
```
1. Click **Connect Swiggy** and log in with your phone number and OTP on Swiggy's own page. This is the host's account.
2. Choose Treat or Split, add your name, the group name and an optional closing time, then pick a restaurant.
3. Share the link. In this prototype the link only opens on this computer, so to act out friends for a demo, open it in new tabs or windows. Each tab can join as a different person.

Group orders are saved in `.groups.json`, so they survive restarts. Do not share `.env`, `.swiggy-auth.json` or `.groups.json`; all three are git-ignored.
