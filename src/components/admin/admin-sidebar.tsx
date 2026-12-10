"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
} from "@/components/ui/sidebar";

// Official Referrals.com logo (same asset as the main dashboard sidebar/header).
const REFERRALS_LOGO_URL =
  "https://d1p6j71028fbjm.cloudfront.net/logos/logo-new-referral-1.png";

const overviewNav = [
  { title: "Admin Dashboard", href: "/admin" },
];

const managementNav = [
  { title: "Members", href: "/admin/members" },
  { title: "Sign-ups", href: "/admin/signups" },
  { title: "Traction", href: "/admin/traction" },
  { title: "Brands", href: "/admin/brands" },
  { title: "Domains", href: "/admin/domains" },
  { title: "Campaigns", href: "/admin/campaigns" },
  { title: "Participants", href: "/admin/participants" },
  { title: "Coupons", href: "/admin/coupons" },
  { title: "Deals", href: "/admin/deals" },
  { title: "Contests", href: "/admin/contests" },
];

const billingNav = [
  { title: "Monetization Report", href: "/admin/monetization-report" },
  { title: "Plans", href: "/admin/plans" },
  { title: "Subscriptions", href: "/admin/subscriptions" },
  { title: "Transactions", href: "/admin/payments" },
  { title: "PayPal Errors", href: "/admin/paypal-errors" },
];

const contentNav = [
  { title: "Blog", href: "/admin/blog" },
  { title: "Forum", href: "/admin/forum" },
  { title: "Reviews", href: "/admin/reviews" },
  { title: "Testimonials", href: "/admin/testimonials" },
  { title: "Email Templates", href: "/admin/email-templates" },
];

const systemNav = [
  { title: "Integrations", href: "/admin/integrations" },
  { title: "Support Inbox", href: "/admin/support" },
  { title: "Emails & AI", href: "/admin/engagement" },
  { title: "API Keys", href: "/admin/api-keys" },
  { title: "Subdomains", href: "/admin/subdomains" },
  { title: "Cron Jobs", href: "/admin/cron" },
  { title: "Email Logs", href: "/admin/emails" },
  { title: "Settings", href: "/admin/settings" },
];

function NavGroup({ label, items }: { label?: string; items: { title: string; href: string }[] }) {
  const pathname = usePathname();

  return (
    <SidebarGroup>
      {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                isActive={
                  pathname === item.href ||
                  (item.href !== "/admin" && pathname.startsWith(item.href + "/"))
                }
                render={<Link href={item.href} />}
              >
                {item.title}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function AdminSidebar() {
  return (
    <Sidebar>
      <SidebarHeader className="border-b px-6 py-4">
        <Link href="/admin">
          <Image
            src={REFERRALS_LOGO_URL}
            alt="Referrals.com"
            width={142}
            height={45}
            className="h-[36px] w-auto"
            unoptimized
          />
        </Link>
        <span className="text-xs font-semibold text-red-600 mt-1">Admin Panel</span>
        <Link href="/dashboard" className="text-xs text-muted-foreground hover:underline">
          &larr; Back to Dashboard
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <NavGroup items={overviewNav} />
        <NavGroup label="Management" items={managementNav} />
        <NavGroup label="Billing" items={billingNav} />
        <NavGroup label="Content" items={contentNav} />
        <NavGroup label="System" items={systemNav} />
      </SidebarContent>
      <SidebarFooter className="border-t p-4">
        <p className="text-xs text-muted-foreground">Admin v1.0</p>
      </SidebarFooter>
    </Sidebar>
  );
}
