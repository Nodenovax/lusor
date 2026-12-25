# Yelp (iPhone) notes

## Setup used
- Device: iPhone 16 Pro, iOS 27.2.1, connected over USB
- Mac: macOS 27.3.1, Xcode 27.3
- Lusor CLI: lusor-ai 0.2.5, local mode, no Lusor account and no model key
- Runner: Lusor WebDriverAgent from `apps/ios-wda`, signed with a free personal team, reached with `iproxy 8100 8100`
- Yelp app: com.yelp.yelpiphone, version 26.51.0
- Mode: `interact --direct` turns only (state, tap, fill, swipe), signed out of Yelp

## UI traps found on the phone
- Wrong app risk. The App Store also lists "Yelp for Business". With only that installed, `app://com.yelp.yelpiphone` failed with `app_open_failed ... FBSOpenApplicationServiceErrorDomain Code=4`. The consumer app fixed it.
- First launch runs four screens in a row: an "Enable Location" screen whose only button is "Continue", the iOS location prompt, the iOS notifications prompt, then a "Welcome to Yelp" sign in screen with "Skip" at the top. Lusor reads both iOS prompts in the tree, so they can be handled by ref. A second launch went straight to home.
- The search bar is a Button with id `Home.SearchBar`. The same screen has many other "Search" labels: an Image on every feed card and the Search tab. Picking by label alone would hit the wrong control.
- The home feed keeps loading after launch. The first tap on the search bar returned `stale_ref` in two separate sessions (snapshot seq 6 vs 7, then 3 vs 4). One fresh read and a retry worked both times.
- Without location permission the location field already held a default city. Filling the field with a city did not change it. Only tapping the matching suggestion did. The suggestion list also offers "Current Location", which the skill never taps.
- Name suggestions mix similar names. Typing "The Crown Tavern" listed The Crown Tavern (with its street address), Rose and Crown Tavern, Triple Crown Tavern and Ole Crow Tavern. The skill matches on name and address.
- Tab labels change between launches. The tab read "Collections" in one session and "My Lists New" in the next. Its id `CollectionsTabBarButton` stayed the same.
- The business page tree includes content below the fold, including other businesses with their own ratings and addresses (one at 100 Hanover St, next to the target at 99 Hanover St). Photos show "In progress" indicators while loading.
- This business shows no price level on its page, so the skill reports it as missing.
- The tree also includes iOS status bar items (carrier, Wi-Fi network, battery). They are filtered out of the outputs below.

## Safety gates
- Read only. The skill never taps Call, Website, Map, Add review, Save, Share or "Recommend this place?".
- Location permission and notifications are declined. "Current Location" is never tapped. The city is typed and picked from suggestions.
- Sign in is skipped. No account, email or password is ever entered.

## How I verified it
Task: find The Crown Tavern in Manchester, NH and report its rating, review count, categories, open status and address.

Steps (each tap used a fresh `state` read and its `seq`):
```bash
npx lusor-ai devices --wda-url http://127.0.0.1:8100
npx lusor-ai interact app://com.yelp.yelpiphone --wda-url $LUSOR_WDA_URL --direct '{"type":"state"}'
# tap Home.SearchBar (stale_ref once, retried)
# fill SearchSuggest.TextField.LocationField with "Manchester, NH", tap the "Manchester, NH" suggestion
# fill SearchSuggest.TextView.TermField with "The Crown Tavern", tap the suggestion with "99 Hanover St, Manchester"
# read the business page, swipe up once, read again
```

Sanitized output from the business page:
```
e4   StaticText  The Crown Tavern
e5   Button      Rating 4.2 stars
e20  Button      Bars, American, Pizza. Closed until 5:00 PM tomorrow. Verified 2 months ago.
e21  StaticText  BusinessDetails.Header.Label.hours  Closed until 5:00 PM tomorrow • See hours
e81  StaticText  99 Hanover St, Manchester, NH 03101
e108 StaticText  Reviews, Four stars, 208 reviews, 5 stars: 125 reviews, ...
```

Stale ref seen on the first search bar tap:
```
stale_ref: StaleRefError: snapshot ref "e12" is stale because the phone screen changed between turns (current snapshot seq is 4); read the fresh snapshot and retry
```

Result: pass. Reported The Crown Tavern, 4.2 stars, 208 reviews, Bars, American, Pizza, closed until 5:00 PM tomorrow, 99 Hanover St, Manchester, NH 03101, no price level shown. Matches the screen.


## Limits
- Tested on one iPhone, signed out. Signed in screens may add prompts.
- Android was not tested.
