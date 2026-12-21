import Link from "next/link";

export default function CTA() {
  return (
    <div className="">
      <div className="px-6 py-24 sm:py-32 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-secondary-foreground text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Boost your productivity. Start using our app today.
          </h2>
          <p className="text-muted-foreground mx-auto mt-6 max-w-xl text-lg/8 text-pretty">
            Incididunt sint fugiat pariatur cupidatat consectetur sit cillum
            anim id veniam aliqua proident excepteur commodo do ea.
          </p>
          <div className="mt-10 flex items-center justify-center gap-x-6">
            <Link
              className="bg-primary text-primary-foreground hover:bg-primary rounded-md px-3.5 py-2.5 text-sm font-semibold shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              href="/register"
            >
              {" "}
              Get started{" "}
            </Link>
            <Link
              className="text-secondary-foreground text-sm/6 font-semibold"
              href="#"
            >
              Learn more
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
