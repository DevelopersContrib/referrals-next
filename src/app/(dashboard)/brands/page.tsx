import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { BrandLogo } from "@/components/brands/brand-logo";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  PlusIcon,
  DownloadIcon,
  GlobeIcon,
  SettingsIcon,
  LayoutDashboardIcon,
  ChevronRightIcon,
  HomeIcon,
  ExternalLinkIcon,
} from "lucide-react";
import { outboundBrandHref } from "@/lib/refer-links";
import {
  brandShouldShowUpgradeCta,
  getBrandEntitlement,
} from "@/lib/member-subscription";
import { BrandUpgradeCta } from "@/components/brands/brand-upgrade-cta";

export const metadata: Metadata = {
  title: "Manage brands",
  robots: { index: false, follow: false },
};

/** Network owners have 20k+ brands, so only ever load the ones on screen. */
const PAGE_SIZE = 50;

export default async function BrandsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");

  const memberId = parseInt(session.user.id, 10);

  const query = await searchParams;
  const search = (typeof query.search === "string" ? query.search : "").trim().slice(0, 100);
  const where = {
    member_id: memberId,
    ...(search && {
      OR: [{ domain: { contains: search } }, { url: { contains: search } }],
    }),
  };

  const total = await prisma.member_urls.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const asked = parseInt(typeof query.page === "string" ? query.page : "1", 10) || 1;
  const page = Math.min(Math.max(1, asked), totalPages);

  const brands = await prisma.member_urls.findMany({
    where,
    orderBy: [{ date_added: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      domain: true,
      url: true,
      logo_url: true,
      date_added: true,
      // outboundBrandHref needs these to credit clicks on network brands.
      in_vnoc: true,
      vnoc_id: true,
    },
  });

  const brandEntitlements = await Promise.all(
    brands.map((brand) =>
      getBrandEntitlement(brand.id, { applyAdminBypass: false }),
    ),
  );
  const entitlementByBrandId = new Map(
    brands.map((brand, index) => [brand.id, brandEntitlements[index]] as const),
  );

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-sm text-[#a7abc3]">
        <Link
          href="/dashboard"
          className="flex items-center gap-1 hover:text-brand transition-colors"
        >
          <HomeIcon className="size-3.5" />
          Home
        </Link>
        <ChevronRightIcon className="size-3" />
        <span className="font-medium text-[#575962]">Brand List</span>
      </nav>

      {/* Subheader */}
      <div className="subheader flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Manage Brands</h1>
          <p className="mt-0.5 text-sm text-white/70">
            {total.toLocaleString("en-US")} brand{total !== 1 ? "s" : ""}{" "}
            {search ? `matching “${search}”` : "registered"}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 lg:flex-row lg:flex-wrap lg:w-auto">
          {/* CSV download from an API route — not a page, so a plain anchor is correct. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/api/brands/export" className="w-full sm:w-auto">
            <Button className="min-h-11 w-full gap-2 bg-[#28a745] text-white hover:bg-[#218838] sm:w-auto">
              <DownloadIcon className="size-4" />
              Export CSV
            </Button>
          </a>
          <Link href="/brands/bulk" className="w-full sm:w-auto">
            <Button
              variant="outline"
              className="min-h-11 w-full gap-2 border-white/30 bg-white/10 text-white hover:bg-white/20 sm:w-auto"
            >
              <DownloadIcon className="size-4" />
              Bulk Import
            </Button>
          </Link>
          <Link href="/brands/new" className="w-full sm:w-auto">
            <Button className="min-h-11 w-full gap-2 bg-white font-semibold text-brand hover:bg-white/90 sm:w-auto">
              <PlusIcon className="size-4" />
              Create Brand
            </Button>
          </Link>
        </div>
      </div>

      {(search || totalPages > 1) && (
        <form action="/brands" className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="search"
            name="search"
            defaultValue={search}
            maxLength={100}
            placeholder="Search by brand or website"
            aria-label="Search your brands"
            className="min-h-11 bg-white sm:max-w-sm"
          />
          <Button
            type="submit"
            className="min-h-11 bg-brand text-white hover:bg-brand-hover"
          >
            Search
          </Button>
          {search && (
            <Link href="/brands">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
              >
                Show all
              </Button>
            </Link>
          )}
        </form>
      )}

      {/* Brands — mobile cards + desktop table */}
      <div className="min-w-0">
        {brands.length === 0 && search ? (
          <div className="portlet py-16 text-center">
            <h3 className="text-lg font-semibold text-[#575962]">
              No brands match “{search}”
            </h3>
            <p className="mt-1 text-sm text-[#a7abc3]">
              Try a shorter word, or part of the website address.
            </p>
          </div>
        ) : brands.length === 0 ? (
          <div className="portlet py-16 text-center">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-[#f2f3f8]">
              <GlobeIcon className="size-8 text-[#a7abc3]" />
            </div>
            <h3 className="mt-4 text-lg font-semibold text-[#575962]">
              No Brands Yet
            </h3>
            <p className="mt-1 text-sm text-[#a7abc3]">
              Add your first brand to start running referral campaigns.
            </p>
            <Link href="/brands/new" className="mt-4 inline-block">
              <Button className="min-h-11 gap-2 bg-brand text-white hover:bg-brand-hover">
                <PlusIcon className="size-4" />
                Add Your First Brand
              </Button>
            </Link>
          </div>
        ) : (
          <>
            {/* Mobile / tablet card stack */}
            <ul className="flex flex-col gap-3 lg:hidden">
              {brands.map((brand) => {
                const brandEntitlement = entitlementByBrandId.get(brand.id);
                const showBrandUpgrade =
                  brandShouldShowUpgradeCta(brandEntitlement);
                const planActive = Boolean(
                  brandEntitlement?.isPaid || brandEntitlement?.isGrowth,
                );
                const planLabel = brandEntitlement?.isVnoc
                  ? "Network"
                  : planActive
                    ? "Active"
                    : "Unpaid";
                return (
                  <li
                    key={brand.id}
                    className="min-w-0 overflow-hidden rounded-2xl border border-[#ebeef0] bg-white shadow-sm transition hover:border-brand/40 hover:shadow-md"
                  >
                    <div className="relative flex cursor-pointer items-start gap-3 p-4">
                      {/* Body → brand dashboard; website URL stays clickable above. */}
                      <Link
                        href={`/brands/${brand.id}`}
                        className="absolute inset-0 z-[1]"
                        aria-label={`Open ${brand.domain} dashboard`}
                      />
                      <div className="pointer-events-none relative z-[2] flex min-w-0 flex-1 items-start gap-3">
                        <BrandLogo
                          domain={brand.domain}
                          logoUrl={brand.logo_url}
                          imgClassName="size-11 shrink-0 rounded-lg border border-[#ebeef0] object-contain p-1"
                          fallbackClassName="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-base font-bold uppercase text-brand"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                href={`/brands/${brand.id}`}
                                className="pointer-events-auto block truncate font-semibold text-[#575962] hover:text-brand"
                              >
                                {brand.domain}
                              </Link>
                              <a
                                href={outboundBrandHref(brand)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="pointer-events-auto mt-0.5 flex min-w-0 items-center gap-1 text-xs text-[#36a3f7] hover:underline"
                              >
                                <span className="min-w-0 truncate">
                                  {brand.url}
                                </span>
                                <ExternalLinkIcon className="size-3 shrink-0" />
                              </a>
                            </div>
                            <Badge
                              className={
                                planActive
                                  ? "shrink-0 border-0 bg-[#28a745]/10 font-medium text-[#28a745]"
                                  : "shrink-0 border-0 bg-[#f2f3f8] font-medium text-[#a7abc3]"
                              }
                            >
                              {planLabel}
                            </Badge>
                          </div>
                          <p className="mt-2 text-xs text-[#a7abc3]">
                            Added{" "}
                            {new Date(brand.date_added).toLocaleDateString(
                              "en-US",
                              {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              },
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 border-t border-[#ebeef0] bg-[#fafbfc] p-3">
                      {showBrandUpgrade && (
                        <BrandUpgradeCta brandId={brand.id} variant="card" />
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <Link href={`/brands/${brand.id}`}>
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-11 w-full gap-1.5 border-[#ebeef0] text-[#575962]"
                          >
                            <LayoutDashboardIcon className="size-3.5" />
                            Open
                          </Button>
                        </Link>
                        <Link href={`/brands/${brand.id}/edit`}>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="min-h-11 w-full gap-1.5 text-[#a7abc3] hover:text-brand"
                          >
                            <SettingsIcon className="size-3.5" />
                            Edit
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop table */}
            <div className="portlet hidden overflow-hidden p-0 lg:block">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-[#ebeef0] bg-[#f7f8fa]">
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#a7abc3]">
                      Brand Name
                    </TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#a7abc3]">
                      Website
                    </TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#a7abc3]">
                      Date Added
                    </TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#a7abc3]">
                      Status
                    </TableHead>
                    <TableHead className="text-right text-[11px] font-bold uppercase tracking-wider text-[#a7abc3]">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {brands.map((brand) => {
                    const brandEntitlement = entitlementByBrandId.get(brand.id);
                    const showBrandUpgrade =
                      brandShouldShowUpgradeCta(brandEntitlement);
                    const planActive = Boolean(
                      brandEntitlement?.isPaid || brandEntitlement?.isGrowth,
                    );
                    return (
                      <TableRow
                        key={brand.id}
                        className="cursor-pointer border-b border-[#ebeef0] transition-colors hover:bg-[#f7f8fa]"
                      >
                        <TableCell className="relative">
                          {/*
                            Cell overlay + real brand-name Link (keyboard).
                            Website / actions cells stay separate targets.
                          */}
                          <Link
                            href={`/brands/${brand.id}`}
                            className="absolute inset-0 z-[1]"
                            aria-hidden
                            tabIndex={-1}
                          />
                          <div className="flex items-center gap-3">
                            <BrandLogo
                              domain={brand.domain}
                              logoUrl={brand.logo_url}
                              imgClassName="size-9 rounded-md border border-[#ebeef0] object-contain p-1"
                              fallbackClassName="flex size-9 items-center justify-center rounded-md bg-brand/10 text-sm font-bold uppercase text-brand"
                            />
                            <Link
                              href={`/brands/${brand.id}`}
                              className="relative z-[2] truncate font-semibold text-[#575962] hover:text-brand"
                            >
                              {brand.domain}
                            </Link>
                          </div>
                        </TableCell>
                        <TableCell className="relative z-[2]">
                          <a
                            href={outboundBrandHref(brand)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-w-0 max-w-[220px] items-center gap-1 text-sm text-[#36a3f7] hover:underline"
                          >
                            <span className="min-w-0 truncate">
                              {brand.url}
                            </span>
                            <ExternalLinkIcon className="size-3 shrink-0" />
                          </a>
                        </TableCell>
                        <TableCell className="relative text-sm text-[#a7abc3]">
                          <Link
                            href={`/brands/${brand.id}`}
                            className="absolute inset-0 z-[1]"
                            aria-hidden
                            tabIndex={-1}
                          />
                          {new Date(brand.date_added).toLocaleDateString(
                            "en-US",
                            {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            },
                          )}
                        </TableCell>
                        <TableCell className="relative">
                          <Link
                            href={`/brands/${brand.id}`}
                            className="absolute inset-0 z-[1]"
                            aria-hidden
                            tabIndex={-1}
                          />
                          <Badge
                            className={
                              planActive
                                ? "shrink-0 border-0 bg-[#28a745]/10 font-medium text-[#28a745]"
                                : brandEntitlement?.isVnoc
                                  ? "shrink-0 border-0 bg-[#f2f3f8] font-medium text-[#575962]"
                                  : brandEntitlement?.status === "unpaid"
                                    ? "shrink-0 border-0 bg-amber-100 font-medium text-amber-800"
                                    : "shrink-0 border-0 bg-[#f2f3f8] font-medium text-[#a7abc3]"
                            }
                          >
                            {brandEntitlement?.isVnoc
                              ? "Network"
                              : planActive
                                ? "Active"
                                : "Unpaid"}
                          </Badge>
                        </TableCell>
                        <TableCell className="relative z-[2] text-right">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {showBrandUpgrade && (
                              <BrandUpgradeCta
                                brandId={brand.id}
                                variant="row"
                              />
                            )}
                            <Link href={`/brands/${brand.id}`}>
                              <Button
                                variant="outline"
                                size="sm"
                                className="min-h-11 gap-1.5 border-[#ebeef0] text-[#575962] hover:border-brand hover:text-brand"
                              >
                                <LayoutDashboardIcon className="size-3.5" />
                                Dashboard
                              </Button>
                            </Link>
                            <Link href={`/brands/${brand.id}/edit`}>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="min-h-11 gap-1.5 text-[#a7abc3] hover:text-brand"
                              >
                                <SettingsIcon className="size-3.5" />
                                Edit
                              </Button>
                            </Link>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <AdminPagination
              page={page}
              totalPages={totalPages}
              basePath="/brands"
              params={{ search }}
            />
          </>
        )}
      </div>
    </div>
  );
}
