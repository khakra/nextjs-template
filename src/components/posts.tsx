import Link from "next/link";
import { formatDate, getSortedBlogPosts } from "@/app/blog/utils";

export function BlogPosts() {
  const allBlogs = getSortedBlogPosts();

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {allBlogs.map((post) => (
        <Link
          className="group border-border block rounded-lg border px-5 py-4 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900"
          href={`/blog/${post.slug}`}
          key={post.slug}
        >
          <p className="font-medium tracking-tight text-neutral-900 dark:text-neutral-100">
            {post.metadata.title}
          </p>
          <p className="text-muted-foreground mt-2 line-clamp-2 text-sm">
            {post.metadata.description}
          </p>
          <p className="mt-3 text-sm text-neutral-500 tabular-nums dark:text-neutral-400">
            {formatDate(post.metadata.publishedAt, false)}
          </p>
        </Link>
      ))}
    </div>
  );
}
