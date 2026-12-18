import { categoriesCol } from "../lib/collections.js";
import { slugify } from "../lib/text.js";

const categories = [
  { name: "Electronics", description: "Phones, laptops, cameras and gadgets" },
  { name: "Furniture", description: "Beds, sofas, tables and storage" },
  { name: "Vehicles", description: "Bikes, scooters, cars and parts" },
  { name: "Books", description: "Textbooks, novels and study guides" },
  { name: "Fashion", description: "Clothing, shoes and accessories" },
  { name: "Home Appliances", description: "Fridges, fans, cookers and more" },
];

const col = await categoriesCol();
const now = new Date();

for (const c of categories) {
  const slug = slugify(c.name);
  await col.updateOne(
    { slug },
    {
      $setOnInsert: { name: c.name, slug, description: c.description, image: "", isActive: true, createdAt: now },
      $set: { updatedAt: now },
    },
    { upsert: true },
  );
}

console.log(`Seeded ${categories.length} categories.`);
process.exit(0);