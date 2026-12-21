import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, beforeEach, describe, it } from "node:test";
import type Stripe from "stripe";
import {
  createTestUser,
  databaseSuite,
  deleteTestUser,
  prisma,
} from "@/lib/test-database";

const { getInvoiceGrantPeriod, grantCreditsForInvoice, setPlanAllowance } =
  await import("@/lib/credit-grants");

const JANUARY = new Date("2026-01-15T00:00:00Z");
const MID_JANUARY = new Date("2026-01-30T00:00:00Z");
const FEBRUARY = new Date("2026-02-15T00:00:00Z");

const seconds = (date: Date) => date.getTime() / 1000;

function subscriptionLine(start: Date, proration = false) {
  return {
    parent: {
      type: "subscription_item_details",
      subscription_item_details: { proration },
    },
    period: { start: seconds(start), end: seconds(start) },
  };
}

function invoice({
  reason,
  lines,
  subscription = null,
}: {
  reason: Stripe.Invoice["billing_reason"];
  lines: object[];
  subscription?: string | null;
}) {
  return {
    billing_reason: reason,
    // Deliberately the previous period: a renewal must not be keyed on this.
    period_start: seconds(JANUARY),
    lines: { data: lines },
    parent: subscription ? { subscription_details: { subscription } } : null,
  } as unknown as Stripe.Invoice;
}

describe("getInvoiceGrantPeriod", () => {
  it("uses the line item period on a renewal", () => {
    const period = getInvoiceGrantPeriod(
      invoice({
        reason: "subscription_cycle",
        lines: [subscriptionLine(FEBRUARY)],
      })
    );
    assert.deepEqual(period, FEBRUARY);
  });

  it("ignores prorations billed on a renewal", () => {
    const period = getInvoiceGrantPeriod(
      invoice({
        reason: "subscription_cycle",
        lines: [
          subscriptionLine(MID_JANUARY, true),
          subscriptionLine(FEBRUARY),
        ],
      })
    );
    assert.deepEqual(period, FEBRUARY);
  });

  it("returns null for a mid-cycle upgrade", () => {
    const period = getInvoiceGrantPeriod(
      invoice({
        reason: "subscription_update",
        lines: [subscriptionLine(MID_JANUARY)],
      })
    );
    assert.equal(period, null);
  });

  it("returns null for a one-off invoice", () => {
    const period = getInvoiceGrantPeriod(
      invoice({ reason: "manual", lines: [] })
    );
    assert.equal(period, null);
  });
});

describe("credit grants", databaseSuite, () => {
  let userId: string;
  let stripeSubscriptionId: string;

  // A starter subscriber who checked out in January and has spent 15 credits.
  beforeEach(async () => {
    userId = await createTestUser({
      credits: 20,
      usage: 15,
      creditsPeriodStart: JANUARY,
    });
    stripeSubscriptionId = `sub_${randomUUID()}`;
    await prisma.subscription.create({
      data: {
        id: randomUUID(),
        plan: "starter",
        referenceId: userId,
        status: "active",
        stripeSubscriptionId,
      },
    });
  });
  afterEach(() => deleteTestUser(userId));
  after(() => prisma.$disconnect());

  const readUser = () =>
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { credits: true, usage: true, creditsPeriodStart: true },
    });

  const pay = (reason: Stripe.Invoice["billing_reason"], start: Date) =>
    grantCreditsForInvoice(
      invoice({
        reason,
        lines: [subscriptionLine(start)],
        subscription: stripeSubscriptionId,
      })
    );

  it("grants a fresh allowance on the first renewal", async () => {
    await pay("subscription_cycle", FEBRUARY);
    assert.deepEqual(await readUser(), {
      credits: 20,
      usage: 0,
      creditsPeriodStart: FEBRUARY,
    });
  });

  it("ignores replayed and older invoices", async () => {
    await pay("subscription_cycle", FEBRUARY);
    await prisma.user.update({ where: { id: userId }, data: { usage: 7 } });
    await pay("subscription_cycle", FEBRUARY);
    await pay("subscription_create", JANUARY);
    const user = await readUser();
    assert.equal(user.usage, 7);
    assert.deepEqual(user.creditsPeriodStart, FEBRUARY);
  });

  it("raises the allowance on an upgrade without refilling usage", async () => {
    await prisma.subscription.update({
      where: { stripeSubscriptionId },
      data: { plan: "pro" },
    });
    await setPlanAllowance(userId, "pro");
    await pay("subscription_update", MID_JANUARY);
    assert.deepEqual(await readUser(), {
      credits: 50,
      usage: 15,
      creditsPeriodStart: JANUARY,
    });
  });
});
