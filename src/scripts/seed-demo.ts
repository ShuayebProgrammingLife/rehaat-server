import { categoriesCol, listingsCol, usersCol } from "../lib/collections.js";
import type { Condition, ListingDoc } from "../types/models.js";

const SELLER_EMAIL = process.env.DEMO_SELLER_EMAIL ?? "seller@test.com";

type Demo = [
  slug: string,
  title: string,
  description: string,
  price: number,
  condition: Condition,
  location: string,
  views: number,
  featured?: boolean,
];

const demo: Demo[] = [
  ["electronics", "iPhone 12 128GB", "Used for one year with a case and screen protector. Battery health 88 percent.", 42000, "like-new", "Dhaka", 320, true],
  ["electronics", "Samsung Galaxy A52 6/128", "Works perfectly, minor scratches on the frame. Box and charger included.", 18500, "used", "Chattogram", 150],
  ["electronics", "Dell Latitude 7490 Core i5", "Refurbished business laptop with 8GB RAM and a 256GB SSD. New battery fitted.", 32000, "refurbished", "Dhaka", 210],
  ["electronics", "Sony WH-1000XM4 Headphones", "Noise cancelling headphones in excellent condition with the original case.", 14500, "like-new", "Sylhet", 95],
  ["electronics", "Canon EOS 200D DSLR with Kit Lens", "Low shutter count, comes with an 18-55mm lens, bag and two batteries.", 48000, "used", "Rajshahi", 180, true],
  ["electronics", "Xiaomi Redmi Note 11 4/64", "Good condition phone with a fresh screen protector. Charger included.", 11500, "used", "Khulna", 60],
  ["furniture", "Wooden Study Desk", "Solid wood desk with two drawers, suitable for students. Pickup only.", 4500, "used", "Dhaka", 75],
  ["furniture", "Three-seater Fabric Sofa", "Comfortable grey sofa, clean upholstery with no tears. Pickup only.", 16000, "used", "Chattogram", 130, true],
  ["furniture", "Queen Size Bed Frame with Mattress", "Barely used bed frame with a medium firm mattress. Disassembles for transport.", 22000, "like-new", "Dhaka", 110],
  ["furniture", "Steel Wardrobe 3 Door", "Sturdy steel wardrobe with a mirror and lock. A few small dents on the side.", 9500, "used", "Rajshahi", 40],
  ["vehicles", "Yamaha FZ-S V2", "Single owner bike, 12,000 km, papers up to date. Recently serviced.", 185000, "used", "Sylhet", 420, true],
  ["vehicles", "Honda CB Hornet 160R", "Well maintained, new tyres and chain set. Smart card and tax token ready.", 210000, "used", "Dhaka", 380],
  ["vehicles", "Hero Hunk 150R", "Runs smoothly, regular service history, all papers available for inspection.", 120000, "used", "Khulna", 150],
  ["vehicles", "Giant ATX 830 Mountain Bicycle", "Aluminium frame, 21 speed, ridden only a few times. Helmet included.", 24000, "like-new", "Dhaka", 90],
  ["books", "HSC Physics and Chemistry Guide Set", "Complete guide books for both papers with minimal highlighting inside.", 1800, "used", "Dhaka", 55],
  ["books", "Introduction to Algorithms 3rd Edition", "The classic CLRS textbook in great condition, no markings in the pages.", 2800, "like-new", "Chattogram", 70],
  ["books", "Bangla Novel Collection, 10 Books", "A set of ten popular Bangla novels in readable condition. Sold together.", 1500, "used", "Sylhet", 35],
  ["fashion", "Leather Jacket Size M", "Genuine leather jacket worn only a few times. Warm lining, smooth zip.", 3500, "like-new", "Dhaka", 45],
  ["fashion", "Nike Air Max Sneakers Size 42", "Comfortable sneakers with plenty of sole left. Cleaned and ready to wear.", 4200, "used", "Chattogram", 85],
  ["fashion", "Formal Panjabi Set", "Brand new cotton panjabi with matching pajama, never worn. Size L.", 2200, "new", "Rajshahi", 25],
  ["home-appliances", "Walton 220L Refrigerator", "Cooling works perfectly, no frost issues. Comes with a stabilizer.", 18500, "used", "Chattogram", 200],
  ["home-appliances", "Vision Rice Cooker 2.8L", "Used a handful of times, inner pot has no scratches. Box included.", 2400, "like-new", "Dhaka", 30],
  ["home-appliances", "Panasonic Microwave Oven 25L", "Heats evenly, all buttons working. Moving abroad so selling quickly.", 6500, "used", "Dhaka", 65],
  ["home-appliances", "Walton Ceiling Fan 56 inch", "Brand new in box, never installed. Three speed, white finish.", 2800, "new", "Sylhet", 20],
];

const users = await usersCol();
const seller = await users.findOne({ email: SELLER_EMAIL });
if (!seller) {
  console.error(`No user with email ${SELLER_EMAIL}. Register it on the site first, then run this again.`);
  process.exit(1);
}
if (seller.role === "seller" && seller.sellerStatus !== "approved") {
  await users.updateOne({ _id: seller._id }, { $set: { sellerStatus: "approved" } });
}

const categories = await (await categoriesCol()).find({}).toArray();
const idBySlug = new Map(categories.map((c) => [c.slug, c._id]));
if (idBySlug.size === 0) {
  console.error("No categories found. Run npm run db:seed first.");
  process.exit(1);
}

const col = await listingsCol();
const now = Date.now();
let created = 0;

for (const [index, [slug, title, description, price, condition, location, views, featured]] of demo.entries()) {
  const categoryId = idBySlug.get(slug);
  if (!categoryId) continue;

  // Spread creation dates over the last month so "newest" sorting looks real.
  const createdAt = new Date(now - index * 30 * 60 * 60 * 1000);
  const doc: Omit<ListingDoc, "_id"> = {
    title,
    description,
    images: [`https://picsum.photos/seed/rehaat-${index + 1}/800/600`],
    price,
    categoryId,
    condition,
    location,
    sellerId: seller._id,
    status: "approved",
    isFeatured: Boolean(featured),
    views,
    isDeleted: false,
    createdAt,
    updatedAt: createdAt,
  };

  const result = await col.updateOne(
    { sellerId: seller._id, title },
    { $setOnInsert: doc },
    { upsert: true },
  );
  if (result.upsertedCount) created++;
}

console.log(`Demo listings created: ${created} (the rest already existed).`);
console.log(`${SELLER_EMAIL} is now an approved seller.`);
process.exit(0);