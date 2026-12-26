"use client";

import { Dialog, DialogPanel } from "@headlessui/react";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { useState } from "react";
import { navMenuItems } from "@/lib/nav";
import { Logo } from "./logo";
import { Button } from "./ui/button";

export function HeaderMobileMenu() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <>
      <button
        className="text-foreground -m-2.5 inline-flex items-center justify-center rounded-md p-2.5"
        onClick={() => setMobileMenuOpen(true)}
        type="button"
      >
        <span className="sr-only">Open main menu</span>
        <Bars3Icon aria-hidden="true" className="size-6" />
      </button>
      <Dialog
        className="lg:hidden"
        onClose={setMobileMenuOpen}
        open={mobileMenuOpen}
      >
        <div className="fixed inset-0 z-50" />
        <DialogPanel className="bg-background fixed inset-y-0 right-0 z-50 w-full overflow-y-auto p-6 sm:max-w-sm sm:ring-1 sm:ring-gray-900/10">
          <div className="flex items-center gap-x-6">
            <Link
              className="-m-1.5 p-1.5"
              href="/"
              onClick={() => setMobileMenuOpen(false)}
            >
              <span className="sr-only">
                {process.env.NEXT_PUBLIC_PROJECT_NAME}
              </span>
              <Logo className="text-primary h-8 w-8" />
            </Link>
            <Button asChild className="ml-auto" variant="brutalist">
              <Link href="/register">Sign up</Link>
            </Button>
            <button
              className="text-foreground -m-2.5 rounded-md p-2.5"
              onClick={() => setMobileMenuOpen(false)}
              type="button"
            >
              <span className="sr-only">Close menu</span>
              <XMarkIcon aria-hidden="true" className="size-6" />
            </button>
          </div>
          <div className="mt-6 flow-root">
            <div className="divide-foreground -my-6 divide-y">
              <div className="space-y-2 py-6">
                {navMenuItems.map((item) => (
                  <Link
                    className="-mx-3 block rounded-lg px-3 py-2.5 text-base/7 font-semibold"
                    href={item.href}
                    key={item.id}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
              <div className="py-6">
                <Link
                  className="-mx-3 block rounded-lg px-3 py-2.5 text-base/7 font-semibold"
                  href="/login"
                >
                  Log in
                </Link>
              </div>
            </div>
          </div>
        </DialogPanel>
      </Dialog>
    </>
  );
}
