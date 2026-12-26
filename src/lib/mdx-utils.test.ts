import assert from "node:assert/strict";
import { test } from "node:test";
import { extractHeadings } from "@/lib/mdx-utils";

test("extractHeadings skips headings inside code blocks", () => {
  const content = [
    "# Title",
    "## First",
    "```md",
    "## Not a heading",
    "```",
    "### Second",
  ].join("\n");

  assert.deepEqual(extractHeadings(content), [
    { level: 2, slug: "first", text: "First" },
    { level: 3, slug: "second", text: "Second" },
  ]);
});
