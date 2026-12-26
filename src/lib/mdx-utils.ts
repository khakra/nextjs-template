import fs from "node:fs";
import matter from "gray-matter";
import { z } from "zod";

const docFrontmatterSchema = z
  .object({
    title: z.string(),
    description: z.string(),
  })
  .strict();

export type DocMetadata = z.infer<typeof docFrontmatterSchema>;

// Parses a docs markdown file; invalid frontmatter fails the build instead of
// rendering undefined titles
export function readMDXFile(filePath: string) {
  const rawContent = fs.readFileSync(filePath, "utf-8");
  const { data, content } = matter(rawContent);
  const result = docFrontmatterSchema.safeParse(data);

  if (!result.success) {
    throw new Error(
      `Invalid doc frontmatter in ${filePath}: ${z.prettifyError(result.error)}`
    );
  }

  return {
    metadata: result.data satisfies DocMetadata,
    content: content.trim(),
  };
}

export interface Heading {
  level: number;
  slug: string;
  text: string;
}

export function slugify(str: string) {
  return str
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/gu, "-")
    .replace(/&/gu, "-and-")
    .replace(/[^\w-]+/gu, "")
    .replace(/--+/gu, "-");
}

export function extractHeadings(content: string): Heading[] {
  const headingRegex = /^(?<hashes>#{2,3})\s+(?<title>.+)$/gmu;
  const headings: Heading[] = [];
  const prose = content.replace(/^```[\s\S]*?^```/gmu, "");

  for (const match of prose.matchAll(headingRegex)) {
    const { hashes = "", title = "" } = match.groups ?? {};
    const level = hashes.length;
    const text = title.trim();
    headings.push({
      level,
      text,
      slug: slugify(text),
    });
  }

  return headings;
}
