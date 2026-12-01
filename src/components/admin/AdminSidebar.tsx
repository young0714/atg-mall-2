"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { Permission } from "@/lib/rbac";
import { PERMISSIONS } from "@/lib/rbac";

interface NavItem {
  href: string;
  label: string;
  permission: Permission;
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "Overview",
    items: [{ href: "/admin", label: "Dashboard", permission: PERMISSIONS.VIEW_ADMIN_DASHBOARD }],
  },
  {
    section: "Catalog",
    items: [
      { href: "/admin/products", label: "Products", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/hero-images", label: "Hero Images", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/sale", label: "Sale", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/coupons", label: "Coupons", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/cart-reminders", label: "Cart Reminders", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/push-notifications", label: "Send Notification", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/product-sources", label: "Product Sources", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/categories", label: "Categories", permission: PERMISSIONS.MANAGE_CATEGORIES },
      { href: "/admin/suppliers", label: "Suppliers", permission: PERMISSIONS.MANAGE_SUPPLIERS },
      { href: "/admin/international-stores", label: "International Stores", permission: PERMISSIONS.MANAGE_STORES },
      { href: "/admin/cj-import", label: "Import from CJdropshipping", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/aliexpress-import", label: "Import from AliExpress", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/matterhorn-import", label: "Import from Matterhorn", permission: PERMISSIONS.MANAGE_PRODUCTS },
      { href: "/admin/aliexpress-variant-check", label: "Check AliExpress options", permission: PERMISSIONS.MANAGE_PRODUCTS },
    ],
  },
  {
    section: "Sourcing",
    items: [
      { href: "/admin/shop-for-me", label: "Shop for Me", permission: PERMISSIONS.MANAGE_SHOP_FOR_ME },
      { href: "/admin/sourcing", label: "Source a Product", permission: PERMISSIONS.MANAGE_SOURCING },
    ],
  },
  {
    section: "Orders & Logistics",
    items: [
      { href: "/admin/orders", label: "Orders", permission: PERMISSIONS.MANAGE_ORDERS },
      { href: "/admin/packages", label: "Packages", permission: PERMISSIONS.MANAGE_WAREHOUSE },
      { href: "/admin/warehouse", label: "Warehouse", permission: PERMISSIONS.MANAGE_WAREHOUSE },
      { href: "/admin/consolidation", label: "Consolidation", permission: PERMISSIONS.MANAGE_CONSOLIDATION },
      { href: "/admin/shipments", label: "Shipments", permission: PERMISSIONS.MANAGE_SHIPMENTS },
      { href: "/admin/shipping-rates", label: "Shipping Rates (Legacy)", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
    ],
  },
  {
    section: "Shipping Management",
    items: [
      { href: "/admin/shipping-origins", label: "Shipping Origins", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
      { href: "/admin/destination-countries", label: "Destination Countries", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
      { href: "/admin/carriers", label: "Carriers", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
      { href: "/admin/service-levels", label: "Service Levels", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
      { href: "/admin/shipping-rate-cards", label: "Rate Cards", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
      { href: "/admin/shipping-test-quote", label: "Test Quote", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
      { href: "/admin/customs-settings", label: "Customs Settings", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
      { href: "/admin/currency-rates", label: "Currency Rates", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
      { href: "/admin/shipping-settings", label: "Global Settings", permission: PERMISSIONS.MANAGE_SHIPPING_RATES },
    ],
  },
  {
    section: "Finance",
    items: [
      { href: "/admin/payments", label: "Payments", permission: PERMISSIONS.MANAGE_PAYMENTS },
      { href: "/admin/wallets", label: "Wallets", permission: PERMISSIONS.MANAGE_WALLETS },
      { href: "/admin/refunds", label: "Refunds", permission: PERMISSIONS.MANAGE_REFUNDS },
      { href: "/admin/digital-services", label: "Digital Services", permission: PERMISSIONS.MANAGE_DIGITAL_SERVICES },
    ],
  },
  {
    section: "People",
    items: [
      { href: "/admin/customers", label: "Customers", permission: PERMISSIONS.MANAGE_CUSTOMERS },
      { href: "/admin/sellers", label: "Sellers", permission: PERMISSIONS.MANAGE_SELLERS },
    ],
  },
  {
    section: "Marketplace",
    items: [
      { href: "/admin/reviews", label: "Reviews", permission: PERMISSIONS.MANAGE_REVIEWS },
    ],
  },
  {
    section: "Operations",
    items: [
      { href: "/admin/support", label: "Support", permission: PERMISSIONS.MANAGE_SUPPORT },
      { href: "/admin/reports", label: "Reports", permission: PERMISSIONS.VIEW_REPORTS },
      { href: "/admin/settings", label: "Settings", permission: PERMISSIONS.MANAGE_SETTINGS },
      { href: "/admin/audit-log", label: "Audit Log", permission: PERMISSIONS.VIEW_AUDIT_LOG },
    ],
  },
];

export function AdminSidebar({ allowed }: { allowed: Permission[] }) {
  const pathname = usePathname();

  return (
    <nav className="space-y-5">
      {NAV.map((section) => {
        const items = section.items.filter((i) => allowed.includes(i.permission));
        if (items.length === 0) return null;
        return (
          <div key={section.section}>
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-navy-500">{section.section}</p>
            <div className="space-y-0.5">
              {items.map((item) => {
                const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "block rounded-lg px-3 py-2 text-sm font-medium",
                      active ? "bg-white/10 text-white" : "text-navy-300 hover:bg-white/5 hover:text-white",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
