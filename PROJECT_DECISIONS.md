# ReHaat: Project Decisions

ReHaat is a community marketplace for pre-owned goods in Bangladesh.
(Built as assignment project "Bechedaw.com", rebranded as ReHaat.)

## 1. Architecture

| Area | Decision |
|---|---|
| Repos | `rehaat-client` (Next.js) and `rehaat-server` (Express), separate repos |
| Auth | Better Auth runs inside the Next.js app (same origin as the UI, so cookies work in every browser) |
| API auth | Better Auth JWT plugin issues a JWT; Express verifies it against the JWKS endpoint of the client app |
| Database | One MongoDB Atlas database. Better Auth owns auth collections, Express owns business collections |
| API style | REST, prefix `/api/v1`, JSON `{ success, message, data, meta? }` |
| Validation | Zod on every request body and query |
| Payments | A `PaymentGateway` interface; Stripe (test mode) is the first implementation, so swapping gateways is cheap |
| AI | Gemini, called from the server only; the model only sees safe, public listing fields |

## 2. Roles and statuses

- Roles: `admin`, `user`, `seller`. A seller can do everything a user can.
- `sellerStatus`: `pending`, `approved`, `rejected`. Seller-only APIs require `approved`.
- Listing status: `pending` -> `approved` -> `sold`, or `rejected`. (The assignment's `active` is merged into `approved`.)
- Order status: `pending`, `confirmed`, `shipped`, `delivered`, `cancelled`, `refunded`. ("Completed" in the PDF means `delivered`.)
- Payment status: `unpaid`, `paid`, `failed`, `refunded`, managed separately from order status.

## 3. Business rules

1. A listing can be bought by one buyer only. At checkout it is reserved; a verified payment marks it `sold`; an expired or failed payment releases it.
2. The server always reads the price from the database. The client never sends an amount.
3. A review needs a `delivered` order, and only one review per order (unique `orderId`).
4. Deleting a listing is a soft delete. Orders store a snapshot of title, price and image, so history never changes.
5. A category with listings cannot be deleted.
6. Refunds: the buyer requests, the admin approves or rejects.
7. New sellers and existing users who apply both end up in the `sellerApplications` collection for an auditable approval trail.

## 4. Collections (8)

`users` (Better Auth `user` collection with extra fields: role, sellerStatus, businessName, businessDescription, phone, address, isBanned, wishlist), `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `notifications`.

## 5. Out of scope until the core is finished

Dark mode, Bangla language toggle, real-time chat, "Make an Offer".