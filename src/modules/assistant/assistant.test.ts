import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { assistantChatSchema } from "./assistant.schema.js";
import type { AssistantModelClient } from "./assistant.service.js";

const validId = new ObjectId();
const state = {
  lastMatchFilter: null as Record<string, unknown> | null,
  contextDocs: [] as Array<Record<string, unknown>>,
};

vi.mock("../../lib/collections.js", () => ({
  categoriesCol: async () => ({
    find: () => ({
      toArray: async () => [{ name: "Electronics", slug: "electronics" }],
    }),
  }),
  listingsCol: async () => ({
    distinct: async () => ["Dhaka", "Chattogram", "Sylhet"],
    aggregate: (pipeline: Array<Record<string, unknown>>) => ({
      toArray: async () => {
        const match = pipeline.find((s) => "$match" in s)?.$match as Record<string, unknown> | undefined;
        if (match && !("_id" in match)) {
          state.lastMatchFilter = match;
          return state.contextDocs;
        }
        const ids = ((match?._id as { $in?: ObjectId[] })?.$in ?? []).map((id) => id.toHexString());
        return state.contextDocs.filter((d) => ids.includes(String(d._id)));
      },
    }),
  }),
}));

const { chatWithAssistant, extractSearchHints } = await import("./assistant.service.js");

beforeEach(() => {
  state.lastMatchFilter = null;
  state.contextDocs = [
    {
      _id: validId,
      title: "iPhone 11 64GB",
      price: 28000,
      condition: "used",
      location: "Dhaka",
      category: "Electronics",
      description: "Clean phone",
    },
  ];
});

describe("assistant", () => {
  it("extracts price, condition, location, and keywords from natural language", () => {
    const hints = extractSearchHints(
      "I need a used iPhone under 30,000 BDT in Dhaka",
      ["Dhaka", "Sylhet"],
      [{ name: "Electronics", slug: "electronics" }],
    );
    expect(hints.maxPrice).toBe(30000);
    expect(hints.condition).toBe("used");
    expect(hints.location).toBe("Dhaka");
    expect(hints.keywords).toContain("iphone");
  });

  it("retrieves matching listings and drops unknown listingIds from the model", async () => {
    const fakeClient: AssistantModelClient = {
      generate: async () => ({
        reply: "Found an iPhone 11 in Dhaka.",
        listingIds: [validId.toHexString(), new ObjectId().toHexString()],
      }),
    };

    const res = await chatWithAssistant(
      { messages: [{ role: "user", content: "I need a used iPhone under 30,000 BDT in Dhaka" }] },
      fakeClient,
    );
    expect(state.lastMatchFilter?.price).toEqual({ $lte: 30000 });
    expect(state.lastMatchFilter?.condition).toBe("used");
    expect(res.listings).toHaveLength(1);
    expect(String(res.listings[0]._id)).toBe(validId.toHexString());
  });

  it("returns no listings when nothing matches", async () => {
    state.contextDocs = [];
    const fakeClient: AssistantModelClient = {
      generate: async () => ({
        reply: "No matching listings found. Try browsing Electronics.",
        listingIds: [],
      }),
    };
    const res = await chatWithAssistant(
      { messages: [{ role: "user", content: "Find a used Spaceship" }] },
      fakeClient,
    );
    expect(res.listings).toHaveLength(0);
    expect(res.reply).toContain("No matching");
  });

  it("returns 503 when the AI provider fails", async () => {
    const failingClient: AssistantModelClient = {
      generate: async () => {
        throw new Error("Quota exceeded");
      },
    };
    await expect(
      chatWithAssistant({ messages: [{ role: "user", content: "Hello" }] }, failingClient),
    ).rejects.toMatchObject({ statusCode: 503 });
  });

  it("rejects oversized input with validation error (400)", () => {
    const tooLong = assistantChatSchema.safeParse({
      messages: [{ role: "user", content: "a".repeat(501) }],
    });
    expect(tooLong.success).toBe(false);

    const tooMany = assistantChatSchema.safeParse({
      messages: Array.from({ length: 9 }, (_, i) => ({
        role: i % 2 === 0 ? "user" : "assistant",
        content: "hi",
      })),
    });
    expect(tooMany.success).toBe(false);
  });
});
