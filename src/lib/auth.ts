import { stripe } from "@better-auth/stripe";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin, emailOTP } from "better-auth/plugins";
import { emailHarmony } from "better-auth-harmony";
import { render } from "react-email";
import Stripe from "stripe";
import VerifyOtp from "@/emails/verify-otp";
import {
  grantCreditsForInvoice,
  grantPlanCredits,
  setPlanAllowance,
} from "@/lib/credit-grants";
import { normalizeEmailForIdentity } from "@/lib/email-normalization";
import { sendEmail } from "@/lib/mail";
import { FREE_PLAN_CREDITS, PLANS } from "@/lib/plans";
import prisma from "@/lib/prisma";

if (process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_WEBHOOK_SECRET) {
  throw new Error(
    "STRIPE_WEBHOOK_SECRET must be set when STRIPE_SECRET_KEY is set, otherwise subscription webhooks are silently dropped"
  );
}

const PRICE_IDS: Record<string, string | undefined> = {
  starter: process.env.STRIPE_PRICE_ID_STARTER,
  pro: process.env.STRIPE_PRICE_ID_PRO,
  expert: process.env.STRIPE_PRICE_ID_EXPERT,
};

const stripeConfig = process.env.STRIPE_SECRET_KEY
  ? stripe({
      stripeClient: new Stripe(process.env.STRIPE_SECRET_KEY),
      stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET as string,
      createCustomerOnSignUp: true,
      // Renewals are granted here rather than from onSubscriptionUpdate:
      // invoice.paid is the only event that means money actually moved.
      onEvent: async (event) => {
        if (event.type === "invoice.paid") {
          await grantCreditsForInvoice(event.data.object);
        }
      },
      subscription: {
        enabled: true,
        getCheckoutSessionParams: async () => ({
          params: {
            allow_promotion_codes: true,
          },
        }),
        plans: PLANS.map((plan) => ({
          name: plan.name,
          priceId: PRICE_IDS[plan.name] as string,
          limits: {
            credits: plan.credits,
          },
        })),
        // Fires once when checkout completes — the first period's allowance.
        // Subsequent periods come from the invoice.paid handler above.
        onSubscriptionComplete: async ({ subscription, plan }) => {
          if (!subscription) {
            return;
          }

          await grantPlanCredits({
            referenceId: subscription.referenceId,
            planName: plan.name,
            periodStart: subscription.periodStart ?? new Date(),
          });
        },
        // Deliberately does NOT grant: this fires for cancellations, restores,
        // card updates and metadata edits, none of which are payments. It only
        // re-points the allowance at the current plan after an upgrade or
        // downgrade, leaving usage intact.
        onSubscriptionUpdate: async ({ subscription }) => {
          if (subscription.status !== "active") {
            return;
          }

          await setPlanAllowance(subscription.referenceId, subscription.plan);
        },
        onSubscriptionDeleted: async ({ subscription }) => {
          // A user can hold more than one subscription row; only fall back to
          // the free allowance once none of them are live.
          const stillSubscribed = await prisma.subscription.findFirst({
            where: {
              referenceId: subscription.referenceId,
              status: { in: ["active", "trialing"] },
              NOT: { id: subscription.id },
            },
            select: { id: true },
          });

          if (stillSubscribed) {
            return;
          }

          await prisma.user.updateMany({
            where: { id: subscription.referenceId },
            data: {
              credits: FREE_PLAN_CREDITS,
              usage: 0,
              creditsPeriodStart: null,
            },
          });
        },
      },
    })
  : null;

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
    // Signup writes user, then account, then session. Without this they are
    // three standalone statements, so a failure between the first two leaves a
    // user row with no account — and because the email is now taken, that
    // person can neither sign in nor sign up again.
    transaction: true,
  }),
  trustedOrigins: [process.env.BETTER_AUTH_URL || "http://localhost:3000"],
  user: {
    additionalFields: {
      // input: false keeps these server-controlled — without it the public
      // update-user endpoint would let any user rewrite their own balance
      credits: {
        type: "number",
        required: true,
        defaultValue: FREE_PLAN_CREDITS,
        input: false,
      },
      usage: {
        type: "number",
        required: true,
        defaultValue: 0,
        input: false,
      },
      // Billing period the current allowance was granted for. Makes credit
      // grants idempotent against Stripe's retries and out-of-order delivery.
      creditsPeriodStart: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
  plugins: [
    // Mailchecker blocks throwaway domains by default; the normaliser closes
    // plus-tagging on the providers validator.js does not know about.
    emailHarmony({ normalizer: normalizeEmailForIdentity }),
    emailOTP({
      async sendVerificationOTP({ email, otp }) {
        const emailHtml = await render(VerifyOtp({ validationCode: otp }));
        const text = await render(VerifyOtp({ validationCode: otp }), {
          plainText: true,
        });
        await sendEmail(
          `${otp} is your email verification code`,
          emailHtml,
          text,
          email
        );
      },
    }),
    // Admins are users with role "admin" in the db. Defaults: impersonation
    // sessions last an hour and admins can't impersonate other admins.
    admin(),
    ...(stripeConfig ? [stripeConfig] : []),
  ],
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },
});
