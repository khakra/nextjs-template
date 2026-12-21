import assert from "node:assert/strict";
import { after, afterEach, beforeEach, describe, it } from "node:test";
import {
  createTestUser,
  databaseSuite,
  deleteTestUser,
  prisma,
} from "@/lib/test-database";

const {
  consumeCredits,
  getCredits,
  InsufficientCreditsError,
  refundCredits,
  withCredits,
} = await import("@/lib/credits");

describe("spending credits", databaseSuite, () => {
  let userId: string;

  beforeEach(async () => {
    userId = await createTestUser({ credits: 5, usage: 0 });
  });
  afterEach(() => deleteTestUser(userId));
  after(() => prisma.$disconnect());

  it("never overspends under parallel requests", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => consumeCredits(userId))
    );
    const rejected = results.filter((result) => result.status === "rejected");
    assert.equal(rejected.length, 15);
    for (const { reason } of rejected) {
      assert.ok(reason instanceof InsufficientCreditsError);
    }
    assert.deepEqual(await getCredits(userId), {
      credits: 5,
      usage: 5,
      remaining: 0,
    });
  });

  it("refunds when the wrapped work fails", async () => {
    await assert.rejects(
      withCredits(userId, 2, () => Promise.reject(new Error("work failed"))),
      { message: "work failed" }
    );
    assert.equal((await getCredits(userId))?.usage, 0);
  });

  it("does not refund below zero usage", async () => {
    await consumeCredits(userId, 1);
    const balance = await refundCredits(userId, 3);
    assert.equal(balance?.usage, 0);
  });
});
