---
name: shopee
description: Search Shopee Philippines on Android, preview a requested product color and report the price shown on the listing. Use for read-only product checks before purchase.
keywords: [shopee, philippines, product search, variation, color, price, stock]
platform: android
app_package: com.shopee.ph
author: MarcEsteban04
---

# Shopee Philippines: check a color and price

Open Shopee. Read a fresh tree after each action. Use a ref only with its own `seq`. On `stale_ref`, resolve the target again.

1. **Search.** Tap Home's `pre_search_label` by description. The `preSearchInput` EditText can show a rotating hint as text. If empty and focused, use `type` without clearing. Replace any prior query. Verify the field itself matches the request before tapping `preSearchSubmitButton`. Ignore duplicate suggestion rows.
2. **Match the product.** In results, match title text under `itemCardItemTitle_<id>` with `itemCardPrice_<id>` by suffix. Ranking can change. Tap the matching title, then verify the full name in `labelProductPageProductName`. Go back on mismatch. Ask if the product is ambiguous.
3. **Preview the color.** Find the horizontal strip under `3 Variations Available` (count varies). Tap a thumbnail, then read the heading above it. For unlabeled images, try each visible thumbnail once at most. Stop when the heading matches the requested color. If none match, report the color as unconfirmed.
4. **Read the price.** Join the currency and amount under `sectionProductPrice`. Preserve any range. A color preview alone cannot confirm size, stock or an exact price.

Stop on the product page. Never use **Add to Cart** or **Buy Now** to reveal options. Ask before any cart change, purchase or seller message. Hand login or verification prompts back to the user.
