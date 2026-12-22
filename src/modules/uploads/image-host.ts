import { env } from "../../config/env.js";
import { AppError } from "../../middleware/error.js";

// The rest of the app only knows this interface, so switching from ImgBB to Cloudinary later
// means writing one new class and changing getImageHost().
export interface ImageHost {
  upload(input: { base64: string; name: string }): Promise<{ url: string }>;
}

type FetchLike = typeof fetch;

export class ImgbbHost implements ImageHost {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
  ) { }

  async upload({ base64, name }: { base64: string; name: string }): Promise<{ url: string }> {
    const form = new FormData();
    form.set("image", base64);
    form.set("name", name);

    let response: Response;
    try {
      response = await this.fetchImpl(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(this.apiKey)}`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      // Never log the request URL here: it contains the API key.
      throw new AppError(502, "The image host is unavailable. Please try again.");
    }

    const body = (await response.json().catch(() => null)) as {
      success?: boolean;
      data?: { url?: string };
    } | null;

    if (!response.ok || !body?.success || !body.data?.url) {
      throw new AppError(502, "The image host rejected the upload. Please try again.");
    }
    return { url: body.data.url };
  }
}

export function getImageHost(): ImageHost | null {
  return env.IMGBB_API_KEY ? new ImgbbHost(env.IMGBB_API_KEY) : null;
}