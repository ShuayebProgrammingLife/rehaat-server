import Stripe from "stripe";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/error.js";
import type { OrderDoc } from "../../types/models.js";

export interface CheckoutResult {
  redirectUrl: string;
  sessionId: string;
}

export interface VerificationResult {
  paid: boolean;
  transactionId: string;
  amount: number;
  currency: string;
  method: string;
  gatewayResponse: Record<string, unknown>;
}

export interface PaymentGateway {
  createCheckout(order: OrderDoc): Promise<CheckoutResult>;
  verifySession(sessionId: string): Promise<VerificationResult>;
}

export class StripeGateway implements PaymentGateway {
  private readonly stripe: Stripe;
  private readonly clientUrl: string;
  private readonly chargeCurrency: string;
  private readonly bdtPerUsd: number;

  constructor(secretKey: string) {
    this.stripe = new Stripe(secretKey);
    this.clientUrl = env.CLIENT_URL.split(",")[0].trim().replace(/\/$/, "");
    this.chargeCurrency = env.PAYMENT_CURRENCY;
    this.bdtPerUsd = env.BDT_PER_USD;
  }

  private toMinorUnits(amountBdt: number): { unitAmount: number; currency: string } {
    if (this.chargeCurrency === "usd") {
      const usd = amountBdt / this.bdtPerUsd;
      return { unitAmount: Math.max(50, Math.round(usd * 100)), currency: "usd" };
    }
    return { unitAmount: Math.round(amountBdt * 100), currency: this.chargeCurrency };
  }

  private fromMinorUnits(unitAmount: number, currency: string): { amount: number; currency: string } {
    const normalized = currency.toLowerCase();
    if (normalized === "usd") {
      return { amount: Math.round((unitAmount / 100) * this.bdtPerUsd), currency: "bdt" };
    }
    return { amount: Math.round(unitAmount / 100), currency: normalized };
  }

  async createCheckout(order: OrderDoc): Promise<CheckoutResult> {
    const { unitAmount, currency } = this.toMinorUnits(order.amount);
    const orderId = order._id.toHexString();

    const session = await this.stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: orderId,
      metadata: { orderId },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency,
            unit_amount: unitAmount,
            product_data: {
              name: order.snapshot.title,
              images: order.snapshot.image.startsWith("https://") ? [order.snapshot.image] : undefined,
            },
          },
        },
      ],
      success_url: `${this.clientUrl}/checkout/success?order=${orderId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${this.clientUrl}/checkout/cancelled?order=${orderId}`,
    });

    if (!session.url) {
      throw new AppError(502, "Could not create Stripe checkout session");
    }
    return { redirectUrl: session.url, sessionId: session.id };
  }

  async verifySession(sessionId: string): Promise<VerificationResult> {
    const session = await this.stripe.checkout.sessions.retrieve(sessionId);
    const paid = session.payment_status === "paid";
    const transactionId =
      typeof session.payment_intent === "string" ? session.payment_intent : session.id;
    const { amount, currency } = this.fromMinorUnits(
      session.amount_total ?? 0,
      session.currency ?? this.chargeCurrency,
    );

    return {
      paid,
      transactionId,
      amount,
      currency,
      method: "stripe",
      gatewayResponse: {
        sessionId: session.id,
        paymentStatus: session.payment_status,
        status: session.status,
      },
    };
  }

  constructWebhookEvent(rawBody: Buffer, signature: string, webhookSecret: string) {
    return this.stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  }
}

export function getStripeGateway(): StripeGateway {
  if (!env.STRIPE_SECRET_KEY) {
    throw new AppError(503, "Stripe payments are not configured");
  }
  return new StripeGateway(env.STRIPE_SECRET_KEY);
}

export class SslCommerzGateway implements PaymentGateway {
  private readonly storeId: string;
  private readonly storePassword: string;
  private readonly baseUrl: string;
  private readonly serverUrl: string;

  constructor(storeId: string, storePassword: string, isLive: boolean) {
    this.storeId = storeId;
    this.storePassword = storePassword;
    this.baseUrl = isLive ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
    this.serverUrl = env.SERVER_URL ?? `http://localhost:${env.PORT}`;
  }

  async createCheckout(order: OrderDoc): Promise<CheckoutResult> {
    const orderId = order._id.toHexString();
    const tranId = `rehaat_${orderId}_${Date.now()}`;
    const body = new URLSearchParams({
      store_id: this.storeId,
      store_passwd: this.storePassword,
      total_amount: String(order.amount),
      currency: "BDT",
      tran_id: tranId,
      success_url: `${this.serverUrl}/api/v1/payments/sslcommerz/success?order=${orderId}`,
      fail_url: `${this.serverUrl}/api/v1/payments/sslcommerz/fail?order=${orderId}`,
      cancel_url: `${this.serverUrl}/api/v1/payments/sslcommerz/cancel?order=${orderId}`,
      ipn_url: `${this.serverUrl}/api/v1/payments/sslcommerz/ipn?order=${orderId}`,
      cus_name: order.shippingAddress.fullName,
      cus_email: "customer@rehaat.com",
      cus_add1: order.shippingAddress.address,
      cus_city: order.shippingAddress.city,
      cus_country: "Bangladesh",
      cus_phone: order.shippingAddress.phone,
      shipping_method: "NO",
      product_name: order.snapshot.title,
      product_category: order.snapshot.categoryName || "General",
      product_profile: "general",
    });

    const res = await fetch(`${this.baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(15_000),
    });

    const data = (await res.json().catch(() => null)) as {
      status?: string;
      GatewayPageURL?: string;
      failedreason?: string;
    } | null;

    if (!res.ok || data?.status !== "SUCCESS" || !data.GatewayPageURL) {
      throw new AppError(502, data?.failedreason || "Could not start SSLCommerz checkout");
    }

    return { redirectUrl: data.GatewayPageURL, sessionId: tranId };
  }

  async verifySession(valId: string): Promise<VerificationResult> {
    const params = new URLSearchParams({
      val_id: valId,
      store_id: this.storeId,
      store_passwd: this.storePassword,
      format: "json",
    });

    const res = await fetch(
      `${this.baseUrl}/validator/api/validationserverAPI.php?${params.toString()}`,
      { signal: AbortSignal.timeout(15_000) },
    );

    const data = (await res.json().catch(() => null)) as {
      status?: string;
      tran_id?: string;
      amount?: string;
      currency?: string;
      card_type?: string;
    } | null;

    const valid = data?.status === "VALID" || data?.status === "VALIDATED";
    return {
      paid: Boolean(valid),
      transactionId: data?.tran_id ?? valId,
      amount: Number(data?.amount ?? 0),
      currency: (data?.currency ?? "BDT").toLowerCase(),
      method: "sslcommerz",
      gatewayResponse: {
        status: data?.status,
        cardType: data?.card_type,
      },
    };
  }
}

export function getPaymentGateway(): PaymentGateway {
  if (env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD) {
    return new SslCommerzGateway(
      env.SSLCOMMERZ_STORE_ID,
      env.SSLCOMMERZ_STORE_PASSWORD,
      env.SSLCOMMERZ_IS_LIVE === "true",
    );
  }
  return getStripeGateway();
}
