import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findDocBySlug, findSectionBySlug } from "@/app/docs/config";
import { getDocBySlug } from "@/app/docs/utils";
import { TableOfContents } from "@/components/docs/table-of-contents";
import { CustomMDX } from "@/components/mdx";
import { baseUrl } from "@/lib/base-url";
import { extractHeadings } from "@/lib/mdx-utils";

function sectionHref(title: string) {
  return `/docs/${title.toLowerCase().replace(/\s+/gu, "-")}`;
}

export function generateDocMetadata(slug: string): Metadata {
  const doc = getDocBySlug(slug);
  const navItem = findDocBySlug(slug);

  if (!(doc && navItem)) {
    return {
      title: "Not Found",
    };
  }

  const { title } = doc.metadata;
  // Setting openGraph or twitter replaces the root layout's, images included
  const ogImage = `/og?title=${encodeURIComponent(title)}`;

  return {
    title,
    description: doc.metadata.description,
    alternates: {
      canonical: `/docs/${slug}`,
    },
    openGraph: {
      title,
      description: doc.metadata.description,
      type: "article",
      url: `${baseUrl}/docs/${slug}`,
      images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: doc.metadata.description,
      images: [ogImage],
    },
  };
}

export function DocsContentPage({ slug }: { slug: string }) {
  const doc = getDocBySlug(slug);
  const navItem = findDocBySlug(slug);
  const section = findSectionBySlug(slug);

  if (!(doc && navItem)) {
    notFound();
  }

  const headings = extractHeadings(doc.content);

  return (
    <div className="flex gap-8">
      <div className="min-w-0 flex-1">
        <nav className="mb-6 flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
          <Link
            className="hover:text-neutral-900 dark:hover:text-neutral-100"
            href="/docs"
          >
            Docs
          </Link>
          <span>/</span>
          {section?.title && (
            <>
              <Link
                className="hover:text-neutral-900 dark:hover:text-neutral-100"
                href={sectionHref(section.title)}
              >
                {section.title}
              </Link>
              <span>/</span>
            </>
          )}
          <span className="text-neutral-900 dark:text-neutral-100">
            {navItem.title}
          </span>
        </nav>

        <article className="prose prose-neutral dark:prose-invert prose-headings:scroll-mt-20 max-w-none">
          <CustomMDX source={doc.content} />
        </article>
      </div>

      {headings.length > 0 && (
        <aside className="sticky top-20 hidden h-fit w-48 flex-shrink-0 xl:block">
          <TableOfContents headings={headings} />
        </aside>
      )}
    </div>
  );
}
