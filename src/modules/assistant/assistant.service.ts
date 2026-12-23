import { GoogleGenAI, Type } from "@google/genai";
import { ObjectId } from "mongodb";
import { env } from "../../config/env.js";
import { categoriesCol, listingsCol } from "../../lib/collections.js";
import { escapeRegex } from "../../lib/text.js";
import { AppError } from "../../middleware/error.js";
import { CONDITIONS, type Condition } from "../../types/models.js";
import type { AssistantChatInput } from "./assistant.schema.js";
import { REHAAT_FAQ } from "./faq.js";

const STOP_WORDS = new Set([
  "i", "me", "my", "need", "want", "looking", "for", "a", "an", "the", "in", "at", "on",
  "under", "below", "less", "than", "max", "up", "to", "bdt", "taka", "tk", "find", "show",
  "give", "please", "is", "are", "any", "good", "best", "cheap", "with", "and", "or",
]);

export interface SafeListingContext {
  id: string;
  title: string;
  price: number;
  condition: Condition;
  location: string;
  category: string;
  description: string;
}

export interface AssistantModelOutput {
  reply: string;
  listingIds: string[];
}

export interface AssistantModelClient {
  generate(input: {
    systemPrompt: string;
    messages: AssistantChatInput["messages"];
    contextJson: string;
  }): Promise<AssistantModelOutput>;
}

export function extractSearchHints(
  text: string,
  knownLocations: string[],
  knownCategories: Array<{ slug: string; name: string }>,
) {
  const lower = text.toLowerCase();

  // Extract max price (e.g. "under 30,000", "below 30k", "30000 taka", "30000 bdt")
  let maxPrice: number | undefined;
  const priceMatch = lower.match(
    /(?:under|below|max|upto|up to|<)?\s*(\d[\d,]*)\s*(k)?\s*(?:bdt|taka|tk)?/i,
  );
  if (priceMatch && (lower.includes("under") || lower.includes("below") || lower.includes("bdt") || lower.includes("taka") || priceMatch[2])) {
    const rawNum = Number(priceMatch[1].replace(/,/g, ""));
    if (Number.isFinite(rawNum) && rawNum > 0) {
      maxPrice = priceMatch[2] ? rawNum * 1000 : rawNum;
    }
  }

  // Match known condition
  let condition: Condition | undefined;
  if (lower.includes("like-new") || lower.includes("like new")) condition = "like-new";
  else {
    condition = CONDITIONS.find((c) => new RegExp(`\\b${c}\\b`, "i").test(lower));
  }

  // Match known location
  const location = knownLocations.find((loc) =>
    new RegExp(`\\b${escapeRegex(loc)}\\b`, "i").test(lower),
  );

  // Match known category
  const category = knownCategories.find((cat) =>
    lower.includes(cat.name.toLowerCase()) || lower.includes(cat.slug.toLowerCase()),
  );

  // Remaining keywords
  const cleaned = lower
    .replace(/\d[\d,]*\s*k?\s*(?:bdt|taka|tk)?/gi, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ");
  const keywords = cleaned
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))
    .filter((w) => w !== condition && w !== location?.toLowerCase())
    .slice(0, 4);

  return { maxPrice, condition, location, categorySlug: category?.slug, keywords };
}

async function retrieveSafeListings(userQuery: string): Promise<SafeListingContext[]> {
  const [listings, categories] = await Promise.all([listingsCol(), categoriesCol()]);

  const [locRows, catRows] = await Promise.all([
    listings.distinct("location", { status: "approved", isDeleted: false }),
    categories.find({ isActive: true }, { projection: { name: 1, slug: 1 } }).toArray(),
  ]);

  const hints = extractSearchHints(
    userQuery,
    (locRows as string[]).filter(Boolean),
    catRows.map((c) => ({ name: c.name, slug: c.slug })),
  );

  const filter: Record<string, unknown> = { status: "approved", isDeleted: false };
  if (hints.maxPrice !== undefined) filter.price = { $lte: hints.maxPrice };
  if (hints.condition) filter.condition = hints.condition;
  if (hints.location) filter.location = { $regex: `^${escapeRegex(hints.location)}$`, $options: "i" };
  if (hints.categorySlug) {
    const matchedCat = catRows.find((c) => c.slug === hints.categorySlug);
    if (matchedCat) filter.categoryId = matchedCat._id;
  }
  if (hints.keywords.length > 0) {
    filter.$and = hints.keywords.map((word) => {
      const rx = { $regex: escapeRegex(word), $options: "i" };
      return { $or: [{ title: rx }, { description: rx }] };
    });
  }

  const rows = await listings
    .aggregate([
      { $match: filter },
      { $sort: { isFeatured: -1, createdAt: -1 } },
      { $limit: 8 },
      { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "cat" } },
      { $unwind: { path: "$cat", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          title: 1,
          price: 1,
          condition: 1,
          location: 1,
          category: { $ifNull: ["$cat.name", "Uncategorized"] },
          description: { $substrCP: ["$description", 0, 150] },
        },
      },
    ])
    .toArray();

  return rows.map((r) => ({
    id: String(r._id),
    title: String(r.title),
    price: Number(r.price),
    condition: r.condition as Condition,
    location: String(r.location),
    category: String(r.category),
    description: String(r.description),
  }));
}

export class GeminiAssistantClient implements AssistantModelClient {
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  constructor(apiKey: string, model = env.GEMINI_MODEL) {
    this.ai = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  async generate(input: {
    systemPrompt: string;
    messages: AssistantChatInput["messages"];
    contextJson: string;
  }): Promise<AssistantModelOutput> {
    const historyText = input.messages
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n");

    const prompt = `${input.systemPrompt}\n\nAvailable Listings JSON:\n${input.contextJson}\n\nConversation:\n${historyText}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              listingIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["reply", "listingIds"],
          },
          abortSignal: controller.signal,
        },
      });
      const text = response.text ?? "{}";
      const parsed = JSON.parse(text) as Partial<AssistantModelOutput>;
      return {
        reply: typeof parsed.reply === "string" ? parsed.reply : "Here is what I found.",
        listingIds: Array.isArray(parsed.listingIds) ? parsed.listingIds.map(String) : [],
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function getAssistantModelClient(): AssistantModelClient {
  if (!env.GEMINI_API_KEY) {
    throw new AppError(503, "ReHaat Assistant is not configured right now.");
  }
  return new GeminiAssistantClient(env.GEMINI_API_KEY);
}

const SYSTEM_PROMPT = `You are the ReHaat marketplace assistant (Bechedaw.com).
Rules:
1. Recommend ONLY listings present in the Available Listings JSON. Never invent listings, prices, availability, or sellers.
2. If no listings match, say so honestly and suggest browsing categories on ReHaat.
3. Explain conditions (new, like-new, used, refurbished), pricing, and buying/selling/payment/review processes using the FAQ below.
4. Answer in the user's language (English or Bangla). Keep replies concise and helpful.
5. Return JSON with { "reply": string, "listingIds": string[] }.

${REHAAT_FAQ}`;

export async function chatWithAssistant(
  input: AssistantChatInput,
  modelClient: AssistantModelClient,
) {
  const lastUserMessage = input.messages[input.messages.length - 1].content;
  const contextListings = await retrieveSafeListings(lastUserMessage);

  let modelOutput: AssistantModelOutput;
  try {
    modelOutput = await modelClient.generate({
      systemPrompt: SYSTEM_PROMPT,
      messages: input.messages,
      contextJson: JSON.stringify(contextListings),
    });
  } catch {
    throw new AppError(503, "ReHaat Assistant is temporarily unavailable. Please try again.");
  }

  // Keep only listingIds that were actually in the retrieved context.
  const allowedIds = new Set(contextListings.map((l) => l.id));
  const validIds = [...new Set(modelOutput.listingIds.filter((id) => allowedIds.has(id)))];

  if (validIds.length === 0) {
    return { reply: modelOutput.reply, listings: [] };
  }

  const cards = await (await listingsCol())
    .aggregate([
      {
        $match: {
          _id: { $in: validIds.map((id) => new ObjectId(id)) },
          status: "approved",
          isDeleted: false,
        },
      },
      { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
      { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          title: 1,
          price: 1,
          condition: 1,
          location: 1,
          images: 1,
          shortDescription: { $substrCP: ["$description", 0, 120] },
          category: { _id: "$category._id", name: "$category.name", slug: "$category.slug" },
        },
      },
    ])
    .toArray();

  return { reply: modelOutput.reply, listings: cards };
}
