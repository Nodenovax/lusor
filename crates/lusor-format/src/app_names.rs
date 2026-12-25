//! Lusor app name lookup table mapping short `app://` hosts to Android and iOS identifiers.

use serde::{Deserialize, Serialize};

/// Mobile platform target for [`app_id_for`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Platform {
    /// Android package name.
    Android,
    /// iOS bundle identifier.
    Ios,
}

/// Platform-specific store identifiers for a single named app.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct AppIds {
    /// Android package name.
    pub android: &'static str,
    /// iOS bundle identifier.
    pub ios: &'static str,
}

/// Canonical app name table matching `@lusor/format`'s `APP_NAMES`.
pub const APP_NAMES: &[(&str, AppIds)] = &[
    // System apps.
    (
        "settings",
        AppIds {
            android: "com.android.settings",
            ios: "com.apple.Preferences",
        },
    ),
    (
        "photos",
        AppIds {
            android: "com.google.android.apps.photos",
            ios: "com.apple.mobileslideshow",
        },
    ),
    (
        "messages",
        AppIds {
            android: "com.google.android.apps.messaging",
            ios: "com.apple.MobileSMS",
        },
    ),
    (
        "safari",
        AppIds {
            android: "com.android.chrome",
            ios: "com.apple.mobilesafari",
        },
    ),
    (
        "calendar",
        AppIds {
            android: "com.google.android.calendar",
            ios: "com.apple.mobilecal",
        },
    ),
    // The app catalog.
    (
        "airbnb",
        AppIds {
            android: "com.airbnb.android",
            ios: "com.airbnb.app",
        },
    ),
    (
        "aliexpress",
        AppIds {
            android: "com.alibaba.aliexpresshd",
            ios: "com.alibaba.iAliexpress",
        },
    ),
    (
        "amazon",
        AppIds {
            android: "com.amazon.mShop.android.shopping",
            ios: "com.amazon.Amazon",
        },
    ),
    (
        "audible",
        AppIds {
            android: "com.audible.application",
            ios: "com.audible.iphone",
        },
    ),
    (
        "baemin",
        AppIds {
            android: "com.sampleapp",
            ios: "com.jawebs.baedal",
        },
    ),
    (
        "best-buy",
        AppIds {
            android: "com.bestbuy.android",
            ios: "com.bestbuy.buyphone",
        },
    ),
    (
        "bluesky",
        AppIds {
            android: "xyz.blueskyweb.app",
            ios: "xyz.blueskyweb.app",
        },
    ),
    (
        "booking",
        AppIds {
            android: "com.booking",
            ios: "com.booking.BookingApp",
        },
    ),
    (
        "bumble",
        AppIds {
            android: "com.bumble.app",
            ios: "com.moxco.bumble",
        },
    ),
    (
        "calm",
        AppIds {
            android: "com.calm.android",
            ios: "com.calm.calmapp",
        },
    ),
    (
        "canva",
        AppIds {
            android: "com.canva.editor",
            ios: "com.canva.canvaeditor",
        },
    ),
    (
        "capcut",
        AppIds {
            android: "com.lemon.lvoverseas",
            ios: "com.lemon.lvoverseas",
        },
    ),
    (
        "cash-app",
        AppIds {
            android: "com.squareup.cash",
            ios: "com.squareup.cash",
        },
    ),
    (
        "catchtable",
        AppIds {
            android: "co.kr.catchtable.android.catchtable_app",
            ios: "co.catchtable.m",
        },
    ),
    (
        "chatgpt",
        AppIds {
            android: "com.openai.chatgpt",
            ios: "com.openai.chat",
        },
    ),
    (
        "chrome",
        AppIds {
            android: "com.android.chrome",
            ios: "com.google.chrome.ios",
        },
    ),
    (
        "claude",
        AppIds {
            android: "com.anthropic.claude",
            ios: "com.anthropic.claude",
        },
    ),
    (
        "coupang",
        AppIds {
            android: "com.coupang.mobile",
            ios: "com.coupang.Coupang",
        },
    ),
    (
        "discord",
        AppIds {
            android: "com.discord",
            ios: "com.hammerandchisel.discord",
        },
    ),
    (
        "doordash",
        AppIds {
            android: "com.dd.doordash",
            ios: "doordash.DoorDashConsumer",
        },
    ),
    (
        "dropbox",
        AppIds {
            android: "com.dropbox.android",
            ios: "com.getdropbox.Dropbox",
        },
    ),
    (
        "duolingo",
        AppIds {
            android: "com.duolingo",
            ios: "com.duolingo.DuolingoMobile",
        },
    ),
    (
        "ebay",
        AppIds {
            android: "com.ebay.mobile",
            ios: "com.ebay.iphone",
        },
    ),
    (
        "etsy",
        AppIds {
            android: "com.etsy.android",
            ios: "com.etsy.etsyforios",
        },
    ),
    (
        "excel",
        AppIds {
            android: "com.microsoft.office.excel",
            ios: "com.microsoft.Office.Excel",
        },
    ),
    (
        "expedia",
        AppIds {
            android: "com.expedia.bookings",
            ios: "com.expedia.booking",
        },
    ),
    (
        "facebook",
        AppIds {
            android: "com.facebook.katana",
            ios: "com.facebook.Facebook",
        },
    ),
    (
        "firefox",
        AppIds {
            android: "org.mozilla.firefox",
            ios: "org.mozilla.ios.Firefox",
        },
    ),
    (
        "gemini",
        AppIds {
            android: "com.google.android.apps.bard",
            ios: "com.google.gemini",
        },
    ),
    (
        "gmail",
        AppIds {
            android: "com.google.android.gm",
            ios: "com.google.Gmail",
        },
    ),
    (
        "google-docs",
        AppIds {
            android: "com.google.android.apps.docs.editors.docs",
            ios: "com.google.Docs",
        },
    ),
    (
        "google-drive",
        AppIds {
            android: "com.google.android.apps.docs",
            ios: "com.google.Drive",
        },
    ),
    (
        "google-maps",
        AppIds {
            android: "com.google.android.apps.maps",
            ios: "com.google.Maps",
        },
    ),
    (
        "google-sheets",
        AppIds {
            android: "com.google.android.apps.docs.editors.sheets",
            ios: "com.google.Sheets",
        },
    ),
    (
        "hinge",
        AppIds {
            android: "co.hinge.app",
            ios: "co.hinge.mobile.ios",
        },
    ),
    (
        "instacart",
        AppIds {
            android: "com.instacart.client",
            ios: "com.instacart",
        },
    ),
    (
        "instagram",
        AppIds {
            android: "com.instagram.android",
            ios: "com.burbn.instagram",
        },
    ),
    (
        "kakaomap",
        AppIds {
            android: "net.daum.android.map",
            ios: "net.daum.maps",
        },
    ),
    (
        "kakaotalk",
        AppIds {
            android: "com.kakao.talk",
            ios: "com.iwilab.KakaoTalk",
        },
    ),
    (
        "kindle",
        AppIds {
            android: "com.amazon.kindle",
            ios: "com.amazon.Lassen",
        },
    ),
    (
        "korail",
        AppIds {
            android: "com.korail.talk",
            ios: "com.korail.KorailTalk",
        },
    ),
    (
        "life360",
        AppIds {
            android: "com.life360.android.safetymapd",
            ios: "com.life360.safetymap",
        },
    ),
    (
        "line",
        AppIds {
            android: "jp.naver.line.android",
            ios: "jp.naver.line",
        },
    ),
    (
        "linkedin",
        AppIds {
            android: "com.linkedin.android",
            ios: "com.linkedin.LinkedIn",
        },
    ),
    (
        "lyft",
        AppIds {
            android: "me.lyft.android",
            ios: "com.zimride.instant",
        },
    ),
    (
        "mcdonalds",
        AppIds {
            android: "com.mcdonalds.app",
            ios: "com.mcdonalds.gma",
        },
    ),
    (
        "messenger",
        AppIds {
            android: "com.facebook.orca",
            ios: "com.facebook.Messenger",
        },
    ),
    (
        "naver",
        AppIds {
            android: "com.nhn.android.search",
            ios: "com.nhncorp.NaverSearch",
        },
    ),
    (
        "naver-map",
        AppIds {
            android: "com.nhn.android.nmap",
            ios: "com.nhncorp.NaverMap",
        },
    ),
    (
        "nextdoor",
        AppIds {
            android: "com.nextdoor",
            ios: "com.nextdoor.Nextdoor",
        },
    ),
    (
        "notion",
        AppIds {
            android: "notion.id",
            ios: "notion.id",
        },
    ),
    (
        "olive-young",
        AppIds {
            android: "com.oliveyoung",
            ios: "com.cjmall.iphone-oliveyoung",
        },
    ),
    (
        "onedrive",
        AppIds {
            android: "com.microsoft.skydrive",
            ios: "com.microsoft.skydrive",
        },
    ),
    (
        "outlook",
        AppIds {
            android: "com.microsoft.office.outlook",
            ios: "com.microsoft.Office.Outlook",
        },
    ),
    (
        "pandora",
        AppIds {
            android: "com.pandora.android",
            ios: "com.pandora",
        },
    ),
    (
        "paypal",
        AppIds {
            android: "com.paypal.android.p2pmobile",
            ios: "com.yourcompany.PPClient",
        },
    ),
    (
        "perplexity",
        AppIds {
            android: "ai.perplexity.app.android",
            ios: "ai.perplexity.app",
        },
    ),
    (
        "pinterest",
        AppIds {
            android: "com.pinterest",
            ios: "pinterest",
        },
    ),
    (
        "reddit",
        AppIds {
            android: "com.reddit.frontpage",
            ios: "com.reddit.Reddit",
        },
    ),
    (
        "roblox",
        AppIds {
            android: "com.roblox.client",
            ios: "com.roblox.robloxmobile",
        },
    ),
    (
        "shazam",
        AppIds {
            android: "com.shazam.android",
            ios: "com.shazam.Shazam",
        },
    ),
    (
        "shein",
        AppIds {
            android: "com.zzkko",
            ios: "zzkko.com.ZZKKO",
        },
    ),
    (
        "signal",
        AppIds {
            android: "org.thoughtcrime.securesms",
            ios: "org.whispersystems.signal",
        },
    ),
    (
        "slack",
        AppIds {
            android: "com.Slack",
            ios: "com.tinyspeck.chatlyio",
        },
    ),
    (
        "snapchat",
        AppIds {
            android: "com.snapchat.android",
            ios: "com.toyopagroup.picaboo",
        },
    ),
    (
        "soundcloud",
        AppIds {
            android: "com.soundcloud.android",
            ios: "com.soundcloud.TouchApp",
        },
    ),
    (
        "spotify",
        AppIds {
            android: "com.spotify.music",
            ios: "com.spotify.client",
        },
    ),
    (
        "starbucks",
        AppIds {
            android: "com.starbucks.mobilecard",
            ios: "com.starbucks.mystarbucks",
        },
    ),
    (
        "strava",
        AppIds {
            android: "com.strava",
            ios: "com.strava.stravaride",
        },
    ),
    (
        "target",
        AppIds {
            android: "com.target.ui",
            ios: "com.target.Target",
        },
    ),
    (
        "teams",
        AppIds {
            android: "com.microsoft.teams",
            ios: "com.microsoft.skype.teams",
        },
    ),
    (
        "telegram",
        AppIds {
            android: "org.telegram.messenger",
            ios: "ph.telegra.Telegraph",
        },
    ),
    (
        "temu",
        AppIds {
            android: "com.einnovation.temu",
            ios: "com.einnovation.temu",
        },
    ),
    (
        "threads",
        AppIds {
            android: "com.instagram.barcelona",
            ios: "com.burbn.barcelona",
        },
    ),
    (
        "tiktok",
        AppIds {
            android: "com.zhiliaoapp.musically",
            ios: "com.zhiliaoapp.musically",
        },
    ),
    (
        "tinder",
        AppIds {
            android: "com.tinder",
            ios: "com.cardify.tinder",
        },
    ),
    (
        "tumblr",
        AppIds {
            android: "com.tumblr",
            ios: "com.tumblr.tumblr",
        },
    ),
    (
        "twitch",
        AppIds {
            android: "tv.twitch.android.app",
            ios: "tv.twitch",
        },
    ),
    (
        "uber",
        AppIds {
            android: "com.ubercab",
            ios: "com.ubercab.UberClient",
        },
    ),
    (
        "uber-eats",
        AppIds {
            android: "com.ubercab.eats",
            ios: "com.ubercab.UberEats",
        },
    ),
    (
        "venmo",
        AppIds {
            android: "com.venmo",
            ios: "net.kortina.labs.Venmo",
        },
    ),
    (
        "viber",
        AppIds {
            android: "com.viber.voip",
            ios: "com.viber",
        },
    ),
    (
        "walmart",
        AppIds {
            android: "com.walmart.android",
            ios: "com.walmart.electronics",
        },
    ),
    (
        "waze",
        AppIds {
            android: "com.waze",
            ios: "com.waze.iphone",
        },
    ),
    (
        "wechat",
        AppIds {
            android: "com.tencent.mm",
            ios: "com.tencent.xin",
        },
    ),
    (
        "whatsapp",
        AppIds {
            android: "com.whatsapp",
            ios: "net.whatsapp.WhatsApp",
        },
    ),
    (
        "word",
        AppIds {
            android: "com.microsoft.office.word",
            ios: "com.microsoft.Office.Word",
        },
    ),
    (
        "x",
        AppIds {
            android: "com.twitter.android",
            ios: "com.atebits.Tweetie2",
        },
    ),
    (
        "youtube",
        AppIds {
            android: "com.google.android.youtube",
            ios: "com.google.ios.youtube",
        },
    ),
    (
        "youtube-music",
        AppIds {
            android: "com.google.android.apps.youtube.music",
            ios: "com.google.ios.youtubemusic",
        },
    ),
    (
        "zoom",
        AppIds {
            android: "us.zoom.videomeetings",
            ios: "us.zoom.videomeetings",
        },
    ),
];

/// Returns `true` if `c` is an ECMAScript `WhiteSpace` or `LineTerminator` code point.
///
/// Unlike [`char::is_whitespace`], `U+0085` (NEL) is excluded to match JavaScript `String.prototype.trim()`.
#[inline]
#[must_use]
pub const fn is_js_whitespace(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'
            | '\u{000A}'
            | '\u{000B}'
            | '\u{000C}'
            | '\u{000D}'
            | '\u{0020}'
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'
            ..='\u{200A}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202F}'
                | '\u{205F}'
                | '\u{3000}'
                | '\u{FEFF}'
    )
}

/// Trims leading and trailing ECMAScript whitespace from `s`.
#[inline]
#[must_use]
pub fn trim_js_whitespace(s: &str) -> &str {
    s.trim_matches(is_js_whitespace)
}

/// Resolves an `app://` host name to a platform app identifier.
///
/// Returns the trimmed host unchanged when it already contains a dot (a raw package or
/// bundle ID), resolves known Lusor app names case-insensitively, and returns `None` for
/// unknown names.
#[must_use]
pub fn app_id_for(host: &str, platform: Platform) -> Option<&str> {
    let written = trim_js_whitespace(host);
    if written.contains('.') {
        return Some(written);
    }
    let name = written.to_lowercase();
    APP_NAMES
        .iter()
        .find(|(key, _)| *key == name)
        .map(|(_, ids)| match platform {
            Platform::Android => ids.android,
            Platform::Ios => ids.ios,
        })
}
