/**
 * Lusor app names: the host of an `app://` address (`app://amazon`), and the id the app has on each platform. One table for
 * every reader of an address: agent-service's `scrape` and `crawl` open the app by it, and the API's `map` finds the app's
 * recordings by it.
 *
 * The names cover the system apps and the app catalog's common apps. Each Android package and iPhone bundle id was looked up
 * in its own store; an app with no listing on one platform is not named here.
 */
export const APP_NAMES = {
    // System apps.
    settings: { android: "com.android.settings", ios: "com.apple.Preferences" },
    photos: { android: "com.google.android.apps.photos", ios: "com.apple.mobileslideshow" },
    messages: { android: "com.google.android.apps.messaging", ios: "com.apple.MobileSMS" },
    safari: { android: "com.android.chrome", ios: "com.apple.mobilesafari" },
    calendar: { android: "com.google.android.calendar", ios: "com.apple.mobilecal" },
    // The app catalog.
    airbnb: { android: "com.airbnb.android", ios: "com.airbnb.app" },
    aliexpress: { android: "com.alibaba.aliexpresshd", ios: "com.alibaba.iAliexpress" },
    amazon: { android: "com.amazon.mShop.android.shopping", ios: "com.amazon.Amazon" },
    audible: { android: "com.audible.application", ios: "com.audible.iphone" },
    baemin: { android: "com.sampleapp", ios: "com.jawebs.baedal" },
    "best-buy": { android: "com.bestbuy.android", ios: "com.bestbuy.buyphone" },
    bluesky: { android: "xyz.blueskyweb.app", ios: "xyz.blueskyweb.app" },
    booking: { android: "com.booking", ios: "com.booking.BookingApp" },
    bumble: { android: "com.bumble.app", ios: "com.moxco.bumble" },
    calm: { android: "com.calm.android", ios: "com.calm.calmapp" },
    canva: { android: "com.canva.editor", ios: "com.canva.canvaeditor" },
    capcut: { android: "com.lemon.lvoverseas", ios: "com.lemon.lvoverseas" },
    "cash-app": { android: "com.squareup.cash", ios: "com.squareup.cash" },
    catchtable: { android: "co.kr.catchtable.android.catchtable_app", ios: "co.catchtable.m" },
    chatgpt: { android: "com.openai.chatgpt", ios: "com.openai.chat" },
    chrome: { android: "com.android.chrome", ios: "com.google.chrome.ios" },
    claude: { android: "com.anthropic.claude", ios: "com.anthropic.claude" },
    coupang: { android: "com.coupang.mobile", ios: "com.coupang.Coupang" },
    discord: { android: "com.discord", ios: "com.hammerandchisel.discord" },
    doordash: { android: "com.dd.doordash", ios: "doordash.DoorDashConsumer" },
    dropbox: { android: "com.dropbox.android", ios: "com.getdropbox.Dropbox" },
    duolingo: { android: "com.duolingo", ios: "com.duolingo.DuolingoMobile" },
    ebay: { android: "com.ebay.mobile", ios: "com.ebay.iphone" },
    etsy: { android: "com.etsy.android", ios: "com.etsy.etsyforios" },
    excel: { android: "com.microsoft.office.excel", ios: "com.microsoft.Office.Excel" },
    expedia: { android: "com.expedia.bookings", ios: "com.expedia.booking" },
    facebook: { android: "com.facebook.katana", ios: "com.facebook.Facebook" },
    firefox: { android: "org.mozilla.firefox", ios: "org.mozilla.ios.Firefox" },
    gemini: { android: "com.google.android.apps.bard", ios: "com.google.gemini" },
    gmail: { android: "com.google.android.gm", ios: "com.google.Gmail" },
    "google-docs": { android: "com.google.android.apps.docs.editors.docs", ios: "com.google.Docs" },
    "google-drive": { android: "com.google.android.apps.docs", ios: "com.google.Drive" },
    "google-maps": { android: "com.google.android.apps.maps", ios: "com.google.Maps" },
    "google-sheets": { android: "com.google.android.apps.docs.editors.sheets", ios: "com.google.Sheets" },
    hinge: { android: "co.hinge.app", ios: "co.hinge.mobile.ios" },
    instacart: { android: "com.instacart.client", ios: "com.instacart" },
    instagram: { android: "com.instagram.android", ios: "com.burbn.instagram" },
    kakaomap: { android: "net.daum.android.map", ios: "net.daum.maps" },
    kakaotalk: { android: "com.kakao.talk", ios: "com.iwilab.KakaoTalk" },
    kindle: { android: "com.amazon.kindle", ios: "com.amazon.Lassen" },
    korail: { android: "com.korail.talk", ios: "com.korail.KorailTalk" },
    life360: { android: "com.life360.android.safetymapd", ios: "com.life360.safetymap" },
    line: { android: "jp.naver.line.android", ios: "jp.naver.line" },
    linkedin: { android: "com.linkedin.android", ios: "com.linkedin.LinkedIn" },
    lyft: { android: "me.lyft.android", ios: "com.zimride.instant" },
    mcdonalds: { android: "com.mcdonalds.app", ios: "com.mcdonalds.gma" },
    messenger: { android: "com.facebook.orca", ios: "com.facebook.Messenger" },
    naver: { android: "com.nhn.android.search", ios: "com.nhncorp.NaverSearch" },
    "naver-map": { android: "com.nhn.android.nmap", ios: "com.nhncorp.NaverMap" },
    nextdoor: { android: "com.nextdoor", ios: "com.nextdoor.Nextdoor" },
    notion: { android: "notion.id", ios: "notion.id" },
    "olive-young": { android: "com.oliveyoung", ios: "com.cjmall.iphone-oliveyoung" },
    onedrive: { android: "com.microsoft.skydrive", ios: "com.microsoft.skydrive" },
    outlook: { android: "com.microsoft.office.outlook", ios: "com.microsoft.Office.Outlook" },
    pandora: { android: "com.pandora.android", ios: "com.pandora" },
    paypal: { android: "com.paypal.android.p2pmobile", ios: "com.yourcompany.PPClient" },
    perplexity: { android: "ai.perplexity.app.android", ios: "ai.perplexity.app" },
    pinterest: { android: "com.pinterest", ios: "pinterest" },
    reddit: { android: "com.reddit.frontpage", ios: "com.reddit.Reddit" },
    roblox: { android: "com.roblox.client", ios: "com.roblox.robloxmobile" },
    shazam: { android: "com.shazam.android", ios: "com.shazam.Shazam" },
    shein: { android: "com.zzkko", ios: "zzkko.com.ZZKKO" },
    signal: { android: "org.thoughtcrime.securesms", ios: "org.whispersystems.signal" },
    slack: { android: "com.Slack", ios: "com.tinyspeck.chatlyio" },
    snapchat: { android: "com.snapchat.android", ios: "com.toyopagroup.picaboo" },
    soundcloud: { android: "com.soundcloud.android", ios: "com.soundcloud.TouchApp" },
    spotify: { android: "com.spotify.music", ios: "com.spotify.client" },
    starbucks: { android: "com.starbucks.mobilecard", ios: "com.starbucks.mystarbucks" },
    strava: { android: "com.strava", ios: "com.strava.stravaride" },
    target: { android: "com.target.ui", ios: "com.target.Target" },
    teams: { android: "com.microsoft.teams", ios: "com.microsoft.skype.teams" },
    telegram: { android: "org.telegram.messenger", ios: "ph.telegra.Telegraph" },
    temu: { android: "com.einnovation.temu", ios: "com.einnovation.temu" },
    threads: { android: "com.instagram.barcelona", ios: "com.burbn.barcelona" },
    tiktok: { android: "com.zhiliaoapp.musically", ios: "com.zhiliaoapp.musically" },
    tinder: { android: "com.tinder", ios: "com.cardify.tinder" },
    tumblr: { android: "com.tumblr", ios: "com.tumblr.tumblr" },
    twitch: { android: "tv.twitch.android.app", ios: "tv.twitch" },
    uber: { android: "com.ubercab", ios: "com.ubercab.UberClient" },
    "uber-eats": { android: "com.ubercab.eats", ios: "com.ubercab.UberEats" },
    venmo: { android: "com.venmo", ios: "net.kortina.labs.Venmo" },
    viber: { android: "com.viber.voip", ios: "com.viber" },
    walmart: { android: "com.walmart.android", ios: "com.walmart.electronics" },
    waze: { android: "com.waze", ios: "com.waze.iphone" },
    wechat: { android: "com.tencent.mm", ios: "com.tencent.xin" },
    whatsapp: { android: "com.whatsapp", ios: "net.whatsapp.WhatsApp" },
    word: { android: "com.microsoft.office.word", ios: "com.microsoft.Office.Word" },
    x: { android: "com.twitter.android", ios: "com.atebits.Tweetie2" },
    youtube: { android: "com.google.android.youtube", ios: "com.google.ios.youtube" },
    "youtube-music": { android: "com.google.android.apps.youtube.music", ios: "com.google.ios.youtubemusic" },
    zoom: { android: "us.zoom.videomeetings", ios: "us.zoom.videomeetings" },
};
/**
 * The app id an `app://` host names on `platform`: a raw package or bundle id (it has a dot) as written, a Lusor name as its
 * id there, or null for a name this table does not hold.
 */
export function appIdFor(host, platform) {
    const written = host.trim();
    if (written.includes("."))
        return written;
    const name = written.toLowerCase();
    if (!Object.hasOwn(APP_NAMES, name))
        return null;
    return APP_NAMES[name]?.[platform] ?? null;
}
//# sourceMappingURL=app-names.js.map