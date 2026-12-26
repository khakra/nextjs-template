import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { cache } from "react";
import { z } from "zod";

interface BlogImage {
  alt?: string;
  src: string;
}

export interface BlogMetadata {
  author?: string;
  canonical?: string;
  description: string;
  draft?: boolean;
  image?: BlogImage;
  noindex?: boolean;
  publishedAt: string;
  tags?: string[];
  title: string;
  updatedAt?: string;
}

const imageSchema = z
  .object({
    src: z.string(),
    alt: z.string().optional(),
  })
  .strict();

const frontmatterSchema = z
  .object({
    title: z.string(),
    description: z.string(),
    publishedAt: z.string(),
    updatedAt: z.string().optional(),
    image: imageSchema.optional(),
    tags: z.array(z.string()).optional(),
    canonical: z.string().optional(),
    draft: z.boolean().optional(),
    noindex: z.boolean().optional(),
    author: z.string().optional(),
  })
  .strict();

function parseBlogFrontmatter(fileContent: string, filePath: string) {
  const { data, content } = matter(fileContent);
  const result = frontmatterSchema.safeParse(data);

  if (!result.success) {
    throw new Error(
      `Invalid blog frontmatter in ${filePath}: ${z.prettifyError(result.error)}`
    );
  }

  return {
    metadata: result.data satisfies BlogMetadata,
    content: content.trim(),
  };
}

function getMDXFiles(dir: string) {
  return fs.readdirSync(dir).filter((file) => path.extname(file) === ".mdx");
}

function getBlogData(dir: string) {
  return getMDXFiles(dir).map((file) => {
    const filePath = path.join(dir, file);
    const rawContent = fs.readFileSync(filePath, "utf-8");
    const { metadata, content } = parseBlogFrontmatter(rawContent, filePath);
    const slug = path.basename(file, path.extname(file));

    return {
      metadata,
      slug,
      content,
    };
  });
}

// cache() dedupes the directory walk across generateMetadata, the page, and
// related-posts lookups within a single render
export const getBlogPosts = cache(() =>
  getBlogData(path.join(process.cwd(), "src", "app", "blog", "posts")).filter(
    (post) => !post.metadata.draft
  )
);

export function getSortedBlogPosts() {
  // toSorted, not sort: the array is shared through cache()
  return getBlogPosts().toSorted(
    (a, b) =>
      new Date(b.metadata.publishedAt).getTime() -
      new Date(a.metadata.publishedAt).getTime()
  );
}

export function getRelatedBlogPosts(slug: string, limit = 3) {
  const posts = getSortedBlogPosts();
  const currentPost = posts.find((post) => post.slug === slug);

  if (!currentPost) {
    return [];
  }

  const currentTags = new Set(currentPost.metadata.tags || []);

  return posts
    .filter((post) => post.slug !== slug)
    .map((post) => {
      const matchingTags = (post.metadata.tags || []).filter((tag) =>
        currentTags.has(tag)
      );

      return {
        ...post,
        relevance: matchingTags.length,
      };
    })
    .sort((a, b) => {
      if (b.relevance !== a.relevance) {
        return b.relevance - a.relevance;
      }

      return (
        new Date(b.metadata.publishedAt).getTime() -
        new Date(a.metadata.publishedAt).getTime()
      );
    })
    .slice(0, limit);
}

export function formatDate(date: string) {
  const dateString = date.includes("T") ? date : `${date}T00:00:00`;

  return new Date(dateString).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}
