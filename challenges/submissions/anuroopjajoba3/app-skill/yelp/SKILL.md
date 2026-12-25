---
name: yelp
description: "Read and navigate the Yelp app on iPhone. Use when the task asks to find a restaurant or local business by name in a city, open its page, and report rating, review count, category, open status and address. Read only: never signs in, writes reviews, calls, books, orders or saves."
keywords: [yelp, restaurant, business, reviews, rating, hours, open now, local search]
platform: ios
app_package: com.yelp.yelpiphone
bundle_id: com.yelp.yelpiphone
author: anuroopjajoba3
---

# Yelp (iPhone): find a business and read its details

Core workflow: search a business by name in a city, open the right result, read its key details.

## Opening
- Open with `device_openApp({app: "com.yelp.yelpiphone"})`. "Yelp for Business" is a different app for owners. Do not use it.
- The first launch shows a sequence. Handle each one, then read the screen again:
  1. "Enable Location" screen with only a "Continue" button. Tap "Continue".
  2. The iOS prompt "Allow Yelp to use your location?". Tap "Don't Allow" unless the task asks to use the current location.
  3. The iOS prompt "Yelp Would Like to Send You Notifications". Tap "Don't Allow".
  4. "Welcome to Yelp" sign in screen. Tap "Skip" at the top. Never tap "Continue with Google", "Continue with Apple" or type an email.
- Later launches go straight to the home screen.

## Search
1. On the home screen, tap the search bar with id `Home.SearchBar`. Many other controls are also labeled "Search", such as the small icon on each feed card and the "Search" tab, so pick by id, not by label.
2. The home feed keeps loading after launch, so the first tap often returns a stale ref. Read the screen again and retry once.
3. On the search screen, tap the location field (id `SearchSuggest.TextField.LocationField`). Without location permission it already holds a default city that may not be the one the task asks for.
4. Type the city, then tap the matching suggestion such as "Manchester, NH". Typing alone does not change the location. Never tap "Current Location".
5. Type the business name in the term field (id `SearchSuggest.TextView.TermField`).
6. Suggestions show the name with the street address under it. Tap the one whose name and address both match. Similar names appear in the same list.

## Read the business page
- The header shows the name, the star rating such as "Rating 4.2 stars", and a line with categories and open status such as "Bars, American, Pizza. Closed until 5:00 PM tomorrow."
- The open status also sits in the label with id `BusinessDetails.Header.Label.hours`.
- The review count is in the Reviews summary further down, such as "Reviews, Four stars, 208 reviews".
- The address and website are in the info section under "Hours".
- Photos load after the page opens. Wait until the header text is present before reading.
- The lower part of the page lists other businesses (nearby, people also viewed) with their own ratings and addresses. Never report those as the requested business.
- Some businesses show no price level. Say it is missing instead of guessing.

## Do not act for the person
- Never tap Call, Website, Map, Add review, Save, Share, "Recommend this place?" (No, Maybe, Yes), Order, Reserve or Join waitlist.
- Never sign in, create an account or accept offers.

## Before reporting
Report the exact name, rating, review count, categories, open status and address as the screen shows them, and name any field that is missing.
