import Image from "next/image";
import Link from "next/link";
import type { MDXRemoteProps } from "next-mdx-remote/rsc";
import { MDXRemote } from "next-mdx-remote/rsc";
import React from "react";
import remarkGfm from "remark-gfm";
import { highlight } from "sugar-high";
import { slugify } from "@/lib/mdx-utils";

function Table({ data }: { data: { headers: string[]; rows: string[][] } }) {
  const headers = data.headers.map((header) => <th key={header}>{header}</th>);
  // Index keys are safe here: the rows come from static MDX read at build time,
  // so the list never reorders, grows, or shrinks between renders.
  const rows = data.rows.map((row, rowIndex) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: static build-time table, see above
    <tr key={`row-${rowIndex}-${row[0]}`}>
      {row.map((cell, cellIndex) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static build-time table, see above
        <td key={`cell-${rowIndex}-${cellIndex}-${cell}`}>{cell}</td>
      ))}
    </tr>
  ));

  return (
    <table>
      <thead>
        <tr>{headers}</tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>
  );
}

function CustomLink(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { href, ...restProps } = props;

  if (href?.startsWith("/")) {
    return (
      <Link href={href} {...restProps}>
        {props.children}
      </Link>
    );
  }

  if (href?.startsWith("#")) {
    return <a {...props} />;
  }

  return <a rel="noopener noreferrer" target="_blank" {...props} />;
}

// Plain markdown `![alt](src)`. It carries no dimensions, and a template can't
// know which remote hosts to allow-list, so next/image can't be used here:
// declaring stand-in dimensions stretches small images to the column width, and
// an un-allow-listed remote URL builds fine then 400s at runtime. Authors who
// want optimization use the <Image> component below and supply real dimensions.
function MarkdownImage({
  alt,
  src,
  ...restProps
}: {
  alt: string;
  src: string;
}) {
  return (
    // biome-ignore lint/performance/noImgElement: dimensions and remote hosts are unknown for markdown images; see comment above
    // biome-ignore lint/correctness/useImageSize: markdown supplies no dimensions
    <img
      alt={alt}
      className="h-auto max-w-full rounded-lg"
      src={src}
      {...restProps}
    />
  );
}

// For explicit <Image src="..." width={…} height={…} /> in MDX, where the author
// has supplied real dimensions and (for remote hosts) configured remotePatterns.
function RoundedImage(props: { alt: string; src: string }) {
  const { alt, ...restProps } = props;
  return <Image alt={alt} className="rounded-lg" {...restProps} />;
}

function Code({ children, ...props }: React.HTMLAttributes<HTMLElement>) {
  const codeHTML = highlight(String(children ?? ""));
  // biome-ignore lint/security/noDangerouslySetInnerHtml: Required for syntax highlighting from trusted MDX content
  return <code dangerouslySetInnerHTML={{ __html: codeHTML }} {...props} />;
}

function YouTubeEmbed({
  title = "YouTube video",
  videoId,
}: {
  title?: string;
  videoId: string;
}) {
  return (
    <iframe
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowFullScreen
      className="my-8 aspect-video w-full rounded-lg"
      frameBorder="0"
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
      // What the YouTube player needs: its own scripts and storage, casting,
      // and "Watch on YouTube" opening as a normal, unsandboxed tab.
      sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
      src={`https://www.youtube.com/embed/${videoId}`}
      title={title}
    />
  );
}

function Heading({
  children,
  level,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement> & { level: number }) {
  const slug = slugify(String(children ?? ""));
  return React.createElement(
    `h${level}`,
    { id: slug, ...props },
    [
      React.createElement("a", {
        href: `#${slug}`,
        key: `link-${slug}`,
        className: "anchor",
      }),
    ],
    children
  );
}

const components: MDXRemoteProps["components"] = {
  h1: (props) => <Heading level={1} {...props} />,
  h2: (props) => <Heading level={2} {...props} />,
  h3: (props) => <Heading level={3} {...props} />,
  h4: (props) => <Heading level={4} {...props} />,
  h5: (props) => <Heading level={5} {...props} />,
  h6: (props) => <Heading level={6} {...props} />,
  Image: RoundedImage,
  img: MarkdownImage,
  a: CustomLink,
  code: Code,
  Table,
  YouTubeEmbed,
};

export function CustomMDX(props: MDXRemoteProps) {
  return (
    <MDXRemote
      {...props}
      components={{ ...components, ...(props.components || {}) }}
      options={{
        mdxOptions: {
          remarkPlugins: [remarkGfm],
        },
      }}
    />
  );
}
