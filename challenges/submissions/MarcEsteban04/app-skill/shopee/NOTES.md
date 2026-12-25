# Shopee PH test notes

**Task.** From Home, search for `Pilot G2 0.5`, open the Pilot G2 Retractable Roller Ball Pen / Refill listing, preview Blue and read the price.

**Device.** 2026-12-21, physical Android 17 phone (24122RKC7C), Shopee PH 3.87.12, wireless ADB 37.0.3, Lusor CLI 0.2.3 in local direct mode. A Windows directory `fchmod` error required a local path-based `chmod` fallback after verifying directory identity. No driver or selector changes.

## Two runs from Home

1. **Right column.** The package-prefixed ID failed. The bare `preSearchInput` matched but `fill` left the hint visible. After confirming the field was empty and focused, I used `adb shell input text Pilot%sG2%s0.5` and checked the query before submitting. Tapping the variation heading did nothing. The thumbnails changed it to Black, then Blue.
2. **Left column.** On the focused empty field, Lusor `{"type":"type","text":"Pilot G2 0.5","clear":false}` worked. The listing moved. I matched its title again, opened it and verified Blue after tapping the thumbnail.

Filtered Lusor output from the final snapshots, keeping the color and price labels:

```jsonl
{"success":true,"type":"state","seq":20,"labels":["Blue","₱","46 - 68"]}
{"success":true,"type":"state","seq":33,"labels":["Blue","₱","46 - 68"]}
```

The card showed ₱46. Both runs showed Blue and a ₱46 to ₱68 range covering pens, refills and multiple sizes. Exact price and stock for a blue 0.5 mm pen remained unconfirmed. Both runs stopped before **Add to Cart** and **Buy Now**.
