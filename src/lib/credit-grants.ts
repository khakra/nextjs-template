import type Stripe from "stripe";
import { getPlanCredits } from "@/lib/plans";
import prisma from "@/lib/prisma";

// Credit policy
// -------------
// `credits` is the allowance for the current billing period and `usage` is what
// has been consumed within it. An allowance is granted once per period, keyed on
// the period start recorded in `creditsPeriodStart`.
//
// The keying matters: Stripe does not guarantee webhook ordering and retries
// freely, and `customer.subscription.updated` fires for cancellations, restores,
// card changes and metadata edits — none of which are payments. Granting on that
// event let a user mint credits by toggling cancel/restore. Grants therefore hang
// off `invoice.paid` (a real payment) and the initial checkout, and the write is
// conditional so a replayed or out-of-order event lands on nothing.
//
// referenceId is the user id because customerType defaults to "user"; updateMany
// keeps a webhook for a deleted user a no-op rather than an exception the plugin
// would swallow.
export async function grantPlanCredits({
  referenceId,
  planName,
  periodStart,
}: {
  referenceId: string;
  planName: string | null | undefined;
  periodStart: Date;
}) {
  const credits = getPlanCredits(planName);

  if (credits === undefined) {
    return;
  }

  // A no-op here means the period was already granted or the event is stale,
  // which is the expected outcome for a Stripe retry rather than an error.
  await prisma.user.updateMany({
    where: {
      id: referenceId,
      OR: [
        { creditsPeriodStart: null },
        { creditsPeriodStart: { lt: periodStart } },
      ],
    },
    data: { credits, usage: 0, creditsPeriodStart: periodStart },
  });
}

// Plan changes take effect immediately but must not reset `usage`, otherwise
// switching plans back and forth would refill the allowance for free.
export async function setPlanAllowance(
  referenceId: string,
  planName: string | null | undefined
) {
  const credits = getPlanCredits(planName);

  if (credits === undefined) {
    return;
  }

  await prisma.user.updateMany({
    where: { id: referenceId },
    data: { credits },
  });
}

/**
 * Start of the billing period an invoice pays for, or null when the invoice
 * should not grant credits.
 *
 * Mid-cycle invoices (upgrades, one-off charges) are excluded by billing
 * reason: they are real payments, but not for a new period. The date comes from
 * the subscription line item because the invoice's own `period_start` is not the
 * service period. Prorations billed on a renewal start mid-way through the
 * previous period, so they are skipped.
 */
export function getInvoiceGrantPeriod(
  invoice: Pick<Stripe.Invoice, "billing_reason" | "lines">
) {
  if (
    invoice.billing_reason !== "subscription_create" &&
    invoice.billing_reason !== "subscription_cycle"
  ) {
    return null;
  }

  const starts = invoice.lines.data
    .filter(
      (line) => line.parent?.subscription_item_details?.proration === false
    )
    .map((line) => line.period.start);

  return starts.length > 0 ? new Date(Math.max(...starts) * 1000) : null;
}

/** Grants the allowance for the period a paid subscription invoice covers. */
export async function grantCreditsForInvoice(
  invoice: Pick<Stripe.Invoice, "billing_reason" | "lines" | "parent">
) {
  const periodStart = getInvoiceGrantPeriod(invoice);
  const subscriptionRef = invoice.parent?.subscription_details?.subscription;
  const stripeSubscriptionId =
    typeof subscriptionRef === "string" ? subscriptionRef : subscriptionRef?.id;

  if (!(periodStart && stripeSubscriptionId)) {
    return;
  }

  const subscription = await prisma.subscription.findUnique({
    where: { stripeSubscriptionId },
    select: { referenceId: true, plan: true },
  });

  if (!subscription) {
    return;
  }

  await grantPlanCredits({
    referenceId: subscription.referenceId,
    planName: subscription.plan,
    periodStart,
  });
}
