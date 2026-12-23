import { z } from "zod";

export const assistantMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1, "Message cannot be empty").max(500, "Message is too long (max 500 characters)"),
});

export const assistantChatSchema = z.object({
  messages: z
    .array(assistantMessageSchema)
    .min(1, "Provide at least one message")
    .max(8, "Conversation history is limited to 8 messages")
    .refine(
      (msgs) => msgs[msgs.length - 1]?.role === "user",
      "The last message must be from the user",
    ),
});

export type AssistantChatInput = z.infer<typeof assistantChatSchema>;
