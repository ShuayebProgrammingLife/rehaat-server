export const REHAAT_FAQ = `
ReHaat Marketplace FAQ:
- Buying: Browse approved listings, click Buy Now on a listing page, enter shipping details, and pay securely online. The listing is reserved for 30 minutes at checkout, and the price always comes from the database.
- Selling & Becoming a Seller: Register with "I want to Sell" or apply from Dashboard -> Become a Seller with your business name, description, and NID/verification document. An admin must approve your seller account before you can create listings.
- Listing Moderation: Every new or edited listing goes to pending status and is reviewed by an admin before appearing publicly.
- Conditions: "new" (unused), "like-new" (barely used, excellent condition), "used" (normal wear, working), "refurbished" (restored/serviced).
- Payments: Processed securely through Stripe. Payment status (unpaid, paid, failed, refunded) is verified server-side.
- Delivery & Order Flow: pending -> confirmed (after payment) -> shipped (seller marks shipped) -> delivered (buyer marks delivered).
- Reviews: Only the buyer of a delivered order can leave 1 rating (1-5 stars) and review per order.
- Refunds: Buyers can request a refund on a paid order with a reason. Admins review and approve or reject refund requests; approved refunds mark the order refunded and return the listing to approved.
`.trim();
