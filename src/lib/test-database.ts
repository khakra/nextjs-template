import { randomUUID } from "node:crypto";

// Test helper. Database tests run only against TEST_DATABASE_URL, never the
// DATABASE_URL already in the environment, so they can't touch real data.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

/** Pass to `describe` as options: skips the suite when no test database is set. */
export const databaseSuite = {
  skip: testDatabaseUrl ? false : "TEST_DATABASE_URL is not set",
};

// src/lib/prisma.ts reads DATABASE_URL on import, so it must be replaced first,
// which is why this module and the tests import app code dynamically. The
// fallback is unreachable on purpose; nothing connects until the first query.
process.env.DATABASE_URL =
  testDatabaseUrl || "postgresql://unused:unused@127.0.0.1:1/unused";

export const { default: prisma } = await import("@/lib/prisma");

export async function createTestUser(
  data: { credits?: number; creditsPeriodStart?: Date; usage?: number } = {}
) {
  const id = `test-${randomUUID()}`;
  await prisma.user.create({
    data: { id, name: "Test", email: `${id}@example.com`, ...data },
  });
  return id;
}

export async function deleteTestUser(id: string) {
  await prisma.subscription.deleteMany({ where: { referenceId: id } });
  await prisma.user.deleteMany({ where: { id } });
}
