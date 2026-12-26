# DRONEX storefront frontend preview

An isolated front-end reconstruction based on the current public-facing SkyQuest storefront structure. It does not replace the current DRONEX production storefront and does not connect to Supabase or any legacy business endpoint.

## Local preview

`https://dronexchina.com/frontend-preview/` after Cloudflare Pages publishes the current `main` commit.

For local testing, serve the repository root with a static HTTP server and open `/frontend-preview/`.

## Implemented in this iteration

- Multi-level navigation with separate destination pages for Drones, Batteries & Charging, Docks, Payloads, Accessories, RTK & Mapping, Solutions and each support destination. Individual model/platform links route to their own filtered pages rather than jumping to homepage sections.
- Announcement strip and delivery / return / warranty information strip.
- Home sections: featured aircraft, model browsing, enterprise payloads, accessories, application solutions, product catalogue, mission finder, guides, support and business enquiries.
- Product catalogue based on currently visible public SkyQuest listing data. The live reference currently reports 59 products; this preview contains the product records captured so far and is not yet a complete 59-item catalogue.
- Product collection filtering, availability filters, price range, search, sorting and pagination on the main catalogue; dedicated navigation pages for collection and support destinations.
- Product detail overlay and a configurable Matrice 400 bundle with selectable payloads and accessories and a live price total.
- Cart drawer with quantity updates and removal.
- Checkout contact and delivery form preview.
- Four-step mission finder.

## Data and asset notes

- Product names, public listing prices and product categories are transcribed as factual catalogue fields for the preview. Prices and availability are a point-in-time snapshot and must be rechecked before any commercial use.
- Product photos currently use existing DRONEX repository imagery as temporary visual assets. They are not the matching SkyQuest product photographs. Replace them with supplier-provided or otherwise authorized product image assets before launch.
- Descriptive text is concise preview copy, not a reproduction of SkyQuest's proprietary long-form copy.
- Product configuration logic is currently implemented for the Matrice 400 bundle as a front-end demonstration. Other product configurations still need to be mapped against their live product pages.

## Strict backend isolation

No Supabase calls, database changes, RPC calls, Edge Function calls, live order creation, payment processing, or legacy business integration are present. Cart state is stored locally in the browser under `dronex-sq-preview-cart`. Checkout is a front-end-only preview and does not submit an order.
