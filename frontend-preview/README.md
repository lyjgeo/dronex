# DRONEX Frontend Preview

This is an isolated frontend concept for review. It does not replace the current homepage and does not connect to Supabase, existing orders, payments, or legacy commerce functions.

## Preview

After the GitHub change is deployed by Cloudflare Pages, open:

`https://dronexchina.com/frontend-preview/`

## Current scope

- Responsive DRONEX storefront visual direction inspired by the SkyQuest information architecture.
- Mega-menu navigation and category browsing.
- Product listing, search, filters, sorting and pagination.
- Product detail modal with configuration selection and specifications.
- Cart drawer with quantity updates and removal.
- Checkout information step preview.
- Account entry point and newsletter interaction.

## Important

The products, prices, specifications and cart are frontend presentation data only. They are not live inventory or real offers. Cart data is stored in this browser's localStorage under `dronex-preview-cart`. No order is submitted and no payment is processed.

Product imagery currently reuses existing DRONEX repository assets. Replace with supplier-authorized product images and confirmed product data before launch.
