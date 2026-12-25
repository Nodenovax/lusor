import { describe, expect, test } from "bun:test";
import { refusedSendRetry, sendLikeCall, sendTarget } from "../src/send-guard.js";

const ANDROID_SUGGESTED_REPLY_TREE = [
  `<FrameLayout />  [0,0][1080,2400]`,
  `    <ViewGroup id="thread_toolbar" />  [0,128][1080,296]`,
  `        [1]<ImageButton /> "Back"  [0,138][147,285]`,
  `        <TextView /> "+12770177417"  [157,175][529,249]`,
  `    <LinearLayout id="suggestions_row" />  [0,1190][1080,1320]`,
  `        [15]<LinearLayout id="suggestion_button" /> "Suggested reply"  [42,1200][350,1310]`,
  `            <TextView id="suggestion_button_label" /> "On my way!"  [74,1222][318,1288]`,
  `        [16]<LinearLayout id="suggestion_button" /> "Suggested reply"  [370,1200][528,1310]`,
  `            <TextView id="suggestion_button_label" /> "Yes"  [424,1235][474,1275]`,
  `        [17]<LinearLayout id="suggestion_button" /> "Suggested reply"  [548,1200][680,1326]`,
  `            <TextView id="suggestion_button_label" /> "Ok"  [589,1245][639,1281]`,
  `        [18]<LinearLayout id="suggestion_button" /> "Suggested reply"  [700,1200][832,1326]`,
  `            <TextView id="suggestion_button_label" /> "K"  [754,1245][778,1281]`,
  `    <ViewGroup id="compose_bar" />  [0,1391][1080,1517]`,
  `        [19]<EditText id="compose_message_text" /> "Text message"  [148,1391][932,1517]`,
].join("\n");

describe("sendLikeCall enclosing single-action wrappers", () => {
  test("classifies Android suggested reply chips across multi-word and short replies", () => {
    expect(sendLikeCall("tap", { x: 196, y: 1255 }, ANDROID_SUGGESTED_REPLY_TREE)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 449, y: 1255 }, ANDROID_SUGGESTED_REPLY_TREE)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 614, y: 1263 }, ANDROID_SUGGESTED_REPLY_TREE)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 766, y: 1263 }, ANDROID_SUGGESTED_REPLY_TREE)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 50, y: 1255 }, ANDROID_SUGGESTED_REPLY_TREE)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 15 }, ANDROID_SUGGESTED_REPLY_TREE)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { target: "On my way!" }, ANDROID_SUGGESTED_REPLY_TREE)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 70, y: 210 }, ANDROID_SUGGESTED_REPLY_TREE)).toBeNull();
  });

  test("classifies Compose sibling-overlay suggested reply chips and keeps sibling messaging controls null", () => {
    const composeMessagingTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<View />  [0,128][147,275]`,
      `        <View /> "Navigate up"  [0,128][147,275]`,
      `        <ImageView />  [48,176][99,227]`,
      `        <Button />  [0,128][147,275]`,
      `    [2]<View />  [786,128][933,275]`,
      `        <View /> "Call"  [786,128][933,275]`,
      `        <ImageView />  [834,176][885,227]`,
      `        <Button />  [786,128][933,275]`,
      `    [3]<View />  [933,128][1080,275]`,
      `        <View /> "More options"  [933,128][1080,275]`,
      `        <ImageView />  [981,176][1032,227]`,
      `        <Button />  [933,128][1080,275]`,
      `    [10]<View />  [40,320][440,420]`,
      `        <View /> "Report spam"  [40,320][440,420]`,
      `        <TextView /> "Report spam"  [80,348][400,392]`,
      `        <Button />  [40,320][440,420]`,
      `    [11]<View />  [460,320][860,420]`,
      `        <View /> "Add contact"  [460,320][860,420]`,
      `        <TextView /> "Add contact"  [500,348][820,392]`,
      `        <Button />  [460,320][860,420]`,
      `    [12]<View />  [40,1740][820,1860]`,
      `        <View /> "Alice said: Can you pay me back tomorrow afternoon?"  [40,1740][820,1860]`,
      `        <TextView /> "Sure thing"  [80,1774][300,1826]`,
      `        <Button />  [40,1740][820,1860]`,
      `    <View />  [0,1980][1080,2150]`,
      `        [13]<View />  [20,2000][210,2137]`,
      `            <View /> "Suggested reply"  [20,2000][210,2137]`,
      `            <TextView /> "Okay!"  [64,2042][166,2095]`,
      `            <Button />  [20,2000][210,2137]`,
      `        [14]<View />  [230,2000][390,2137]`,
      `            <View /> "Suggested reply"  [230,2000][390,2137]`,
      `            <TextView /> "Yay!"  [280,2042][340,2095]`,
      `            <Button />  [230,2000][390,2137]`,
      `        [15]<View />  [410,2000][758,2137]`,
      `            <View /> "Suggested reply"  [410,2000][758,2137]`,
      `            <TextView /> "See you then!"  [452,2042][716,2095]`,
      `            <Button />  [410,2000][758,2137]`,
      `        [4]<View />  [778,2000][1058,2137]`,
      `            <View /> "Suggested reply"  [778,2000][1058,2137]`,
      `            <TextView /> "On my way!"  [820,2042][1016,2095]`,
      `            <Button />  [778,2000][1058,2137]`,
      `    [16]<View />  [20,2180][140,2300]`,
      `        <View /> "Gallery"  [20,2180][140,2300]`,
      `        <ImageView />  [56,2216][104,2264]`,
      `        <Button />  [20,2180][140,2300]`,
      `    [17]<EditText id="compose_message_text" /> "Text message"  [160,2180][920,2300]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 115, y: 2068 }, composeMessagingTree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 310, y: 2068 }, composeMessagingTree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 584, y: 2068 }, composeMessagingTree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 918, y: 2068 }, composeMessagingTree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 785, y: 2068 }, composeMessagingTree)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 4 }, composeMessagingTree)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { target: "On my way!" }, composeMessagingTree)).toBe("Suggested reply");

    expect(sendLikeCall("tap", { x: 73, y: 201 }, composeMessagingTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 860, y: 201 }, composeMessagingTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 1006, y: 201 }, composeMessagingTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 240, y: 370 }, composeMessagingTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 660, y: 370 }, composeMessagingTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 190, y: 1800 }, composeMessagingTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 80, y: 2240 }, composeMessagingTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 500, y: 2240 }, composeMessagingTree)).toBeNull();

    const reversedSiblingOrder = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<View />  [778,2000][1058,2137]`,
      `        <Button />  [778,2000][1058,2137]`,
      `        <View /> "Suggested reply"  [778,2000][1058,2137]`,
      `        <TextView /> "K"  [908,2042][928,2095]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 918, y: 2068 }, reversedSiblingOrder)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 785, y: 2068 }, reversedSiblingOrder)).toBe("Suggested reply");
  });

  test("preserves multi-word send labels on unlabelled icon buttons while keeping inner-text word cap", () => {
    const iconSendTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [35]<FrameLayout /> "Send SMS to Alex Rivera (SIM 1)"  [900,1800][1040,1920]`,
      `        <ImageView />  [930,1830][1010,1890]`,
      `    [36]<View />  [740,1800][880,1920]`,
      `        <View /> "Send SMS to Alex Rivera (SIM 1)"  [740,1800][880,1920]`,
      `        <ImageView />  [770,1830][850,1890]`,
      `        <Button />  [740,1800][880,1920]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 970, y: 1860 }, iconSendTree)).toBe("Send SMS to Alex Rivera (SIM 1)");
    expect(sendLikeCall("tap_element", { index: 35 }, iconSendTree)).toBe("Send SMS to Alex Rivera (SIM 1)");
    expect(sendLikeCall("tap", { x: 810, y: 1860 }, iconSendTree)).toBe("Send SMS to Alex Rivera (SIM 1)");
    expect(sendLikeCall("tap_element", { index: 36 }, iconSendTree)).toBe("Send SMS to Alex Rivera (SIM 1)");
  });

  test("handles nested layout wrappers, decorative chip icons, and combined outer labels", () => {
    const tree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [15]<LinearLayout id="suggestion_chip" /> "Suggested reply: Sounds good, see you at 5!"  [42,1200][560,1310]`,
      `        <LinearLayout />  [46,1204][556,1306]`,
      `            <ImageView id="suggestion_icon" />  [60,1230][108,1278]`,
      `            <TextView id="suggestion_label" /> "Sounds good, see you at 5!"  [120,1222][536,1288]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 300, y: 1255 }, tree)).toBe("Suggested reply: Sounds good, see you at 5!");
    expect(sendLikeCall("tap", { x: 84, y: 1254 }, tree)).toBe("Suggested reply: Sounds good, see you at 5!");
  });

  test("handles clickable outer wrapping clickable inner across coords and index taps", () => {
    const tree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [15]<LinearLayout id="suggestion_chip" /> "Suggested reply"  [42,1200][350,1310]`,
      `        [16]<TextView id="suggestion_text" /> "On my way!"  [74,1222][318,1288]`,
      `    [17]<LinearLayout id="suggestion_chip" /> "Suggested reply"  [370,1200][528,1310]`,
      `        [18]<TextView id="suggestion_text" /> "Ok"  [424,1235][474,1275]`,
      `    [19]<FrameLayout id="send_button" /> "Send"  [940,1390][1070,1520]`,
      `        [20]<ImageView id="icon" />  [960,1410][1050,1500]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 196, y: 1255 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 16 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 449, y: 1255 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 18 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 1005, y: 1455 }, tree)).toBe("Send");
    expect(sendLikeCall("tap_element", { index: 20 }, tree)).toBe("Send");
  });

  test("handles tight non-clickable single-child outer wrapping clickable inner", () => {
    const tree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <FrameLayout id="send_button_container" /> "Send"  [940,1390][1070,1520]`,
      `        [13]<ImageView id="icon" />  [952,1402][1058,1508]`,
      `    <FrameLayout id="compose_send_wrapper" />  [800,1390][930,1520]`,
      `        [14]<LinearLayout />  [808,1398][922,1512]`,
      `            <TextView /> "Go"  [835,1430][895,1480]`,
      `    <LinearLayout /> "Suggested reply"  [42,1200][350,1310]`,
      `        [15]<Button /> "On my way!"  [46,1204][346,1306]`,
      `    <LinearLayout /> "Suggested reply"  [370,1200][528,1310]`,
      `        [16]<TextView /> "Ok"  [424,1235][474,1275]`,
      `    <FrameLayout id="send_button_outer" /> "Send"  [42,1390][200,1500]`,
      `        [17]<LinearLayout />  [46,1394][196,1496]`,
      `            [18]<TextView /> "Ok"  [96,1425][146,1465]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 1005, y: 1455 }, tree)).toBe("Send");
    expect(sendLikeCall("tap_element", { index: 13 }, tree)).toBe("Send");
    expect(sendLikeCall("tap", { x: 865, y: 1455 }, tree)).toBe("compose_send_wrapper");
    expect(sendLikeCall("tap_element", { index: 14 }, tree)).toBe("compose_send_wrapper");
    expect(sendLikeCall("tap", { x: 196, y: 1255 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 15 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 449, y: 1255 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 16 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 121, y: 1445 }, tree)).toBe("Send");
    expect(sendLikeCall("tap_element", { index: 18 }, tree)).toBe("Send");
  });

  test("handles send_button wrapper with icon and SIM badge plus equal-bounds wrappers", () => {
    const tree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [13]<LinearLayout id="compose_send_button" />  [940,1390][1070,1520]`,
      `        <ImageView id="icon" />  [956,1406][1054,1476]`,
      `        <TextView id="sim_label" /> "1"  [990,1480][1020,1510]`,
      `    <FrameLayout />  [42,1200][350,1310]`,
      `        [15]<LinearLayout /> "Suggested reply"  [42,1200][350,1310]`,
      `            <TextView /> "On my way!"  [74,1222][318,1288]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 1005, y: 1495 }, tree)).toBe("compose_send_button");
    expect(sendLikeCall("tap", { x: 1005, y: 1440 }, tree)).toBe("compose_send_button");
    expect(sendLikeCall("tap", { x: 50, y: 1255 }, tree)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 196, y: 1255 }, tree)).toBe("Suggested reply");
  });

  test("handles payment confirm and Done wrappers while preserving payment nav exemptions", () => {
    const payTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<LinearLayout /> "Back"  [0,128][147,275]`,
      `        <ImageView />  [48,176][99,227]`,
      `    <TextView /> "Checkout"  [180,175][420,235]`,
      `    <TextView /> "Pay $49.99"  [48,400][400,460]`,
      `    [13]<LinearLayout id="checkout_cta" /> "Confirm order"  [40,2100][1040,2240]`,
      `        <TextView /> "$49.99"  [460,2145][620,2195]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 540, y: 2170 }, payTree)).toBe("Confirm order");
    expect(sendLikeCall("tap", { x: 73, y: 201 }, payTree)).toBeNull();

    const doneTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [2]<EditText id="note_input" /> "Hello"  [40,400][1040,600]`,
      `    [3]<LinearLayout /> "Done"  [900,130][1050,250]`,
      `        <TextView /> "OK"  [945,165][1005,215]`,
    ].join("\n");
    expect(sendLikeCall("tap", { x: 975, y: 190 }, doneTree)).toBe("Done");
  });

  test("classifies iOS Button, tight Other wrapper, and flat iOS trees while ignoring sibling tabs", () => {
    const iosIndented = [
      `Application, label: 'Messages'`,
      `[1]   Button, {{16.0, 620.0}, {160.0, 44.0}}, identifier: 'suggested_reply_chip', label: 'Suggested reply'`,
      `[2]     StaticText, {{28.0, 630.0}, {136.0, 24.0}}, label: 'On my way!'`,
      `[3]   Button, {{184.0, 620.0}, {140.0, 44.0}}, label: 'Suggested reply'`,
      `[4]     Image, {{194.0, 632.0}, {20.0, 20.0}}, identifier: 'sparkles', label: 'Sparkles'`,
      `[5]     StaticText, {{220.0, 630.0}, {80.0, 24.0}}, label: 'Yes'`,
      `[6]   Button, {{343.0, 491.0}, {34.0, 34.0}}, identifier: 'chat_send_button', label: 'Send'`,
      `[7]     Image, {{350.0, 498.0}, {20.0, 20.0}}, identifier: 'arrow.up', label: 'arrow.up'`,
      `[8]   Button, {{16.0, 680.0}, {160.0, 44.0}}, label: 'Suggested reply'`,
      `[9]     Button, {{20.0, 684.0}, {152.0, 36.0}}, label: 'Sounds good'`,
      `  Other, {{184.0, 680.0}, {160.0, 44.0}}, label: 'Suggested reply'`,
      `[10]     Button, {{188.0, 684.0}, {152.0, 36.0}}, label: 'Be right there'`,
      `[11]   Button, {{16.0, 120.0}, {360.0, 120.0}}, label: 'Send'`,
      `[12]   Button, {{20.0, 130.0}, {120.0, 40.0}}, label: 'Back'`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 96, y: 642 }, iosIndented)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 2 }, iosIndented)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 260, y: 642 }, iosIndented)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 360, y: 508 }, iosIndented)).toBe("Send");
    expect(sendLikeCall("tap_element", { index: 7 }, iosIndented)).toBe("Send");
    expect(sendLikeCall("tap", { x: 96, y: 702 }, iosIndented)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 9 }, iosIndented)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 264, y: 702 }, iosIndented)).toBe("Suggested reply");
    expect(sendLikeCall("tap_element", { index: 10 }, iosIndented)).toBe("Suggested reply");
    expect(sendLikeCall("tap", { x: 80, y: 150 }, iosIndented)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 12 }, iosIndented)).toBeNull();

    const iosFlat = [
      `Button, {{20, 620}, {160, 44}}, label: 'Suggested reply'`,
      `StaticText, {{32, 630}, {136, 24}}, label: 'On my way!'`,
    ].join("\n");
    expect(sendLikeCall("tap", { x: 100, y: 642 }, iosFlat)).toBe("Suggested reply");
  });
});

describe("sendLikeCall false-positive protection", () => {
  test("does not classify taps inside feed Post cards", () => {
    const multiControlCard = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <ViewGroup id="post_card" /> "Post"  [0,300][1080,1100]`,
      `        <TextView id="author" /> "Alice"  [32,320][200,370]`,
      `        <TextView id="body" /> "Great weekend hike!"  [32,380][1048,460]`,
      `        <ImageView />  [0,480][1080,960]`,
      `        [5]<Button id="like_btn" /> "Like"  [32,1000][200,1080]`,
      `        [6]<Button id="bookmark_btn" /> "Save"  [220,1000][400,1080]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 100, y: 345 }, multiControlCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 300, y: 420 }, multiControlCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 540, y: 720 }, multiControlCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 116, y: 1040 }, multiControlCard)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 5 }, multiControlCard)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 6 }, multiControlCard)).toBeNull();

    const clickableMultiTextCard = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<LinearLayout id="post_row" /> "Post"  [0,300][1080,620]`,
      `        <TextView id="author" /> "Alice"  [32,320][200,370]`,
      `        <TextView id="timestamp" /> "2h"  [220,320][300,370]`,
      `        <TextView id="body" /> "Photos from today"  [32,380][1048,580]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 100, y: 345 }, clickableMultiTextCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 300, y: 480 }, clickableMultiTextCard)).toBeNull();

    const clickablePhotoCard = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<LinearLayout id="post_card" /> "Post"  [0,300][1080,1100]`,
      `        <ImageView id="photo" />  [0,300][1080,960]`,
      `        [5]<Button id="save_btn" /> "Save"  [850,980][1040,1060]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 945, y: 1020 }, clickablePhotoCard)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 5 }, clickablePhotoCard)).toBeNull();

    const clickableSingleCaptionPhotoCard = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<LinearLayout id="post_card" /> "Post"  [0,300][1080,1100]`,
      `        <ImageView id="photo" />  [0,300][1080,960]`,
      `        <TextView id="caption" /> "Sunset"  [32,980][240,1040]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 120, y: 1010 }, clickableSingleCaptionPhotoCard)).toBeNull();

    const wideRowLeftAligned = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<LinearLayout id="post_row" /> "Post"  [0,300][1080,450]`,
      `        <TextView id="author" /> "Alice"  [32,350][180,400]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 100, y: 375 }, wideRowLeftAligned)).toBeNull();

    const composeOverlayMultiControlCard = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<View />  [0,300][1080,1100]`,
      `        <View /> "Post"  [0,300][1080,1100]`,
      `        <TextView id="author" /> "Alice"  [32,320][200,370]`,
      `        <TextView id="body" /> "Great weekend hike!"  [32,380][1048,460]`,
      `        <ImageView />  [0,480][1080,960]`,
      `        [5]<Button id="like_btn" /> "Like"  [32,1000][200,1080]`,
      `        [6]<Button id="bookmark_btn" /> "Save"  [220,1000][400,1080]`,
      `        <Button />  [0,300][1080,1100]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 100, y: 345 }, composeOverlayMultiControlCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 300, y: 420 }, composeOverlayMultiControlCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 540, y: 720 }, composeOverlayMultiControlCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 116, y: 1040 }, composeOverlayMultiControlCard)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 5 }, composeOverlayMultiControlCard)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 6 }, composeOverlayMultiControlCard)).toBeNull();

    const composeOverlayPhotoCard = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<View />  [0,300][1080,1100]`,
      `        <View /> "Post"  [0,300][1080,1100]`,
      `        <ImageView id="photo" />  [0,300][1080,960]`,
      `        <TextView id="caption" /> "Sunset"  [32,980][240,1040]`,
      `        <Button />  [0,300][1080,1100]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 120, y: 1010 }, composeOverlayPhotoCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 540, y: 600 }, composeOverlayPhotoCard)).toBeNull();

    const composeOverlayWideRow = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<View />  [0,300][1080,450]`,
      `        <View /> "Post"  [0,300][1080,450]`,
      `        <TextView id="author" /> "Alice"  [32,350][180,400]`,
      `        <Button />  [0,300][1080,450]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 100, y: 375 }, composeOverlayWideRow)).toBeNull();
  });

  test("does not classify taps inside Share sheets or compose dialogs", () => {
    const shareSheet = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <LinearLayout id="share_sheet" /> "Share"  [0,1200][1080,2400]`,
      `        <TextView id="title" /> "Share"  [48,1240][300,1300]`,
      `        [10]<Button id="copy_link" /> "Copy link"  [48,1340][500,1460]`,
      `        [11]<ImageButton />  [540,1340][660,1460]`,
      `        [12]<LinearLayout id="contact_1" />  [48,1500][240,1700]`,
      `            <TextView /> "Alice"  [48,1640][240,1690]`,
      `        [13]<Button id="cancel" /> "Cancel"  [48,2240][1032,2360]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 250, y: 1400 }, shareSheet)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 10 }, shareSheet)).toBeNull();
    expect(sendLikeCall("tap", { x: 600, y: 1400 }, shareSheet)).toBeNull();
    expect(sendLikeCall("tap", { x: 140, y: 1665 }, shareSheet)).toBeNull();
    expect(sendLikeCall("tap", { x: 540, y: 2300 }, shareSheet)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 13 }, shareSheet)).toBeNull();

    const replyDialog = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <FrameLayout id="reply_dialog" /> "Reply"  [40,600][1040,1600]`,
      `        <TextView /> "Write a comment"  [80,640][600,700]`,
      `        [10]<EditText id="comment_input" /> "Add a comment"  [80,740][1000,1200]`,
      `        [11]<Button id="cancel_btn" /> "Cancel"  [80,1450][400,1560]`,
      `        [12]<Button id="submit_btn" /> "Reply"  [680,1450][1000,1560]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 240, y: 1505 }, replyDialog)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 11 }, replyDialog)).toBeNull();
    expect(sendLikeCall("tap", { x: 500, y: 900 }, replyDialog)).toBeNull();
    expect(sendLikeCall("tap", { x: 200, y: 670 }, replyDialog)).toBeNull();
    expect(sendLikeCall("tap", { x: 840, y: 1505 }, replyDialog)).toBe("Reply");

    const wideNonClickableFooter = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <LinearLayout /> "Share"  [0,2200][1080,2350]`,
      `        [1]<TextView /> "Cancel"  [460,2250][620,2300]`,
    ].join("\n");
    expect(sendLikeCall("tap", { x: 540, y: 2275 }, wideNonClickableFooter)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 1 }, wideNonClickableFooter)).toBeNull();
  });

  test("does not classify collapsing toolbars, browser toolbars, editables, toggles, or sender cards", () => {
    const collapsingToolbar = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <LinearLayout id="app_bar" />  [0,0][1080,598]`,
      `        <FrameLayout id="collapsing_toolbar" /> "Send"  [0,0][1080,598]`,
      `            <ViewGroup id="action_bar" />  [0,128][1080,275]`,
      `                [2]<ImageButton /> "Navigate up"  [0,128][147,275]`,
      `                <View />  [189,128][1080,275]`,
    ].join("\n");
    expect(sendLikeCall("tap", { x: 70, y: 200 }, collapsingToolbar)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 2 }, collapsingToolbar)).toBeNull();

    const browserToolbar = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <FrameLayout id="control_container" /> "Share"  [0,128][1080,275]`,
      `        [1]<ImageButton id="home_button" /> "Home"  [0,128][147,275]`,
      `        [2]<ImageButton id="tab_switcher_button" /> "Switch tabs"  [786,128][933,275]`,
      `        [3]<ImageButton id="menu_button" /> "More options"  [933,128][1080,275]`,
    ].join("\n");
    expect(sendLikeCall("tap", { x: 70, y: 200 }, browserToolbar)).toBeNull();
    expect(sendLikeCall("tap", { x: 860, y: 200 }, browserToolbar)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 3 }, browserToolbar)).toBeNull();

    const inputAndToggleWrappers = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <FrameLayout id="send_input_container" /> "Reply"  [40,1390][920,1510]`,
      `        [12]<EditText id="message_input" /> "Type a message"  [48,1398][912,1502]`,
      `    [13]<LinearLayout /> "Share"  [40,600][400,720]`,
      `        [14]<Switch /> "Off"  [300,630][380,690]`,
    ].join("\n");
    expect(sendLikeCall("tap", { x: 480, y: 1450 }, inputAndToggleWrappers)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 12 }, inputAndToggleWrappers)).toBeNull();
    expect(sendLikeCall("tap", { x: 340, y: 660 }, inputAndToggleWrappers)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 14 }, inputAndToggleWrappers)).toBeNull();

    const senderAndLongBubble = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [8]<LinearLayout id="sender_profile_card" />  [40,400][400,510]`,
      `        <TextView id="contact_name" /> "Alice"  [80,430][220,480]`,
      `    [9]<LinearLayout id="message_bubble" /> "Alice said: Please send me the file at 3:14 PM"  [40,600][800,710]`,
      `        <TextView id="message_text" /> "Please send me the file"  [80,630][600,680]`,
      `    [10]<LinearLayout id="message_bubble_2" /> "Alice said: Can you pay me back tomorrow afternoon?"  [40,740][800,850]`,
      `        <TextView id="message_text_2" /> "Sure thing"  [80,770][300,820]`,
    ].join("\n");
    expect(sendLikeCall("tap", { x: 150, y: 455 }, senderAndLongBubble)).toBeNull();
    expect(sendLikeCall("tap", { x: 180, y: 795 }, senderAndLongBubble)).toBeNull();
  });

  test("does not classify taps inside iOS feed post Cell or share sheet", () => {
    const iosFeedAndShare = [
      `Application, label: 'Social'`,
      `[10]   Cell, {{0.0, 120.0}, {390.0, 320.0}}, label: 'Post'`,
      `[11]     StaticText, {{16.0, 136.0}, {120.0, 22.0}}, label: 'Alice'`,
      `[12]     StaticText, {{16.0, 164.0}, {358.0, 60.0}}, label: 'Weekend trip photos'`,
      `[13]     Button, {{16.0, 400.0}, {60.0, 32.0}}, label: 'Like'`,
      `[14]     Button, {{90.0, 400.0}, {80.0, 32.0}}, label: 'Save'`,
      `  Other, {{0.0, 480.0}, {390.0, 360.0}}, label: 'Share'`,
      `[15]     Button, {{20.0, 520.0}, {160.0, 44.0}}, label: 'Copy link'`,
      `[16]     Button, {{20.0, 780.0}, {350.0, 44.0}}, label: 'Cancel'`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 60, y: 147 }, iosFeedAndShare)).toBeNull();
    expect(sendLikeCall("tap", { x: 120, y: 190 }, iosFeedAndShare)).toBeNull();
    expect(sendLikeCall("tap", { x: 46, y: 416 }, iosFeedAndShare)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 13 }, iosFeedAndShare)).toBeNull();
    expect(sendLikeCall("tap", { x: 100, y: 542 }, iosFeedAndShare)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 15 }, iosFeedAndShare)).toBeNull();
    expect(sendLikeCall("tap", { x: 195, y: 802 }, iosFeedAndShare)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 16 }, iosFeedAndShare)).toBeNull();
  });
});

describe("sendTarget and refusedSendRetry wrapper alignment", () => {
  test("matches sticky refusal across outer index and inner coordinate taps for all wrapper shapes", () => {
    const refusedOuter = sendTarget("tap_element", { index: 15 }, ANDROID_SUGGESTED_REPLY_TREE);
    expect(refusedOuter).not.toBeNull();
    expect(sendTarget("tap", { x: 196, y: 1255 }, ANDROID_SUGGESTED_REPLY_TREE)).toEqual(refusedOuter);
    expect(refusedSendRetry([refusedOuter!], "tap", { x: 196, y: 1255 }, ANDROID_SUGGESTED_REPLY_TREE)).not.toBeNull();
    expect(refusedSendRetry([refusedOuter!], "tap", { x: 70, y: 210 }, ANDROID_SUGGESTED_REPLY_TREE)).toBeNull();

    const nestedClickable = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [15]<LinearLayout id="suggestion_chip" /> "Suggested reply"  [42,1200][350,1310]`,
      `        [16]<TextView id="suggestion_text" /> "On my way!"  [74,1222][318,1288]`,
    ].join("\n");
    const nestedClickableRelabelled = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [15]<LinearLayout id="suggestion_chip" />  [42,1200][350,1310]`,
      `        [16]<TextView id="suggestion_text" /> "On my way!"  [74,1222][318,1288]`,
    ].join("\n");
    const refusedNested = sendTarget("tap_element", { index: 15 }, nestedClickable);
    expect(refusedNested).not.toBeNull();
    expect(sendTarget("tap", { x: 196, y: 1255 }, nestedClickable)).toEqual(refusedNested);
    expect(sendTarget("tap_element", { index: 16 }, nestedClickable)).toEqual(refusedNested);
    expect(refusedSendRetry([refusedNested!], "tap", { x: 196, y: 1255 }, nestedClickableRelabelled)).not.toBeNull();
    expect(refusedSendRetry([refusedNested!], "tap_element", { index: 16 }, nestedClickableRelabelled)).not.toBeNull();

    const tightOuter = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <FrameLayout id="send_button_container" /> "Send"  [940,1390][1070,1520]`,
      `        [13]<ImageView id="icon" />  [952,1402][1058,1508]`,
    ].join("\n");
    const refusedTight = sendTarget("tap", { x: 944, y: 1394 }, tightOuter);
    expect(refusedTight).not.toBeNull();
    expect(sendTarget("tap_element", { index: 13 }, tightOuter)).toEqual(refusedTight);
    expect(sendTarget("tap", { x: 1005, y: 1455 }, tightOuter)).toEqual(refusedTight);
    expect(refusedSendRetry([refusedTight!], "tap_element", { index: 13 }, tightOuter)).not.toBeNull();
    expect(refusedSendRetry([refusedTight!], "tap", { x: 1005, y: 1455 }, tightOuter)).not.toBeNull();
  });

  test("preserves button identity inside generic wrappers and matches iOS wrapper retries", () => {
    const genericWrapperBefore = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <FrameLayout id="container" />  [940,1390][1070,1520]`,
      `        [13]<Button id="send_btn" /> "Send"  [944,1394][1066,1516]`,
      `    <FrameLayout id="container" />  [40,1390][170,1520]`,
      `        [20]<Button id="cancel_btn" /> "Cancel"  [44,1394][166,1516]`,
    ].join("\n");
    const genericWrapperMoved = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <FrameLayout id="container" />  [940,2200][1070,2330]`,
      `        [13]<Button id="send_btn" /> "Send"  [944,2204][1066,2326]`,
      `    <FrameLayout id="container" />  [40,2200][170,2330]`,
      `        [20]<Button id="cancel_btn" /> "Cancel"  [44,2204][166,2326]`,
    ].join("\n");

    const refusedSend = sendTarget("tap_element", { index: 13 }, genericWrapperBefore);
    expect(refusedSend?.role).toBe("Button");
    expect(refusedSend?.id).toBe("send_btn");
    expect(refusedSendRetry([refusedSend!], "tap", { x: 1005, y: 2265 }, genericWrapperMoved)).not.toBeNull();
    expect(refusedSendRetry([refusedSend!], "tap_element", { index: 20 }, genericWrapperMoved)).toBeNull();

    const iosTree = [
      `Application, label: 'Messages'`,
      `[15]   Button, {{20.0, 620.0}, {160.0, 44.0}}, identifier: 'suggested_reply_chip', label: 'Suggested reply'`,
      `[16]     StaticText, {{32.0, 630.0}, {136.0, 24.0}}, label: 'On my way!'`,
    ].join("\n");
    const iosRefused = sendTarget("tap", { x: 100, y: 642 }, iosTree);
    expect(iosRefused?.role).toBe("Button");
    expect(iosRefused?.id).toBe("suggested_reply_chip");
    expect(refusedSendRetry([iosRefused!], "tap_element", { index: 15 }, iosTree)).not.toBeNull();
    expect(refusedSendRetry([iosRefused!], "tap_element", { index: 16 }, iosTree)).not.toBeNull();
  });

  test("aligns sendTarget and refusedSendRetry on unlabelled Compose wrappers with sibling overlay labels", () => {
    const composeChip = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<View />  [0,128][147,275]`,
      `        <View /> "Navigate up"  [0,128][147,275]`,
      `        <ImageView />  [48,176][99,227]`,
      `        <Button />  [0,128][147,275]`,
      `    [4]<View />  [778,2000][1058,2137]`,
      `        <View /> "Suggested reply"  [778,2000][1058,2137]`,
      `        <TextView /> "On my way!"  [820,2042][1016,2095]`,
      `        <Button />  [778,2000][1058,2137]`,
    ].join("\n");
    const composeChipMoved = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<View />  [0,128][147,275]`,
      `        <View /> "Navigate up"  [0,128][147,275]`,
      `        <ImageView />  [48,176][99,227]`,
      `        <Button />  [0,128][147,275]`,
      `    [4]<View />  [778,1200][1058,1337]`,
      `        <View /> "Suggested reply"  [778,1200][1058,1337]`,
      `        <TextView /> "On my way!"  [820,1242][1016,1295]`,
      `        <Button />  [778,1200][1058,1337]`,
    ].join("\n");
    const composeChipRelabelled = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<View />  [778,2000][1058,2137]`,
      `        <View />  [778,2000][1058,2137]`,
      `        <TextView /> "On my way!"  [820,2042][1016,2095]`,
      `        <Button />  [778,2000][1058,2137]`,
    ].join("\n");

    const refusedChip = sendTarget("tap_element", { index: 4 }, composeChip);
    expect(refusedChip).not.toBeNull();
    expect(refusedChip?.role).toBe("View");
    expect(refusedChip?.label).toBe("Suggested reply");
    expect(sendTarget("tap", { x: 918, y: 2068 }, composeChip)).toEqual(refusedChip);
    expect(sendTarget("tap", { x: 785, y: 2068 }, composeChip)).toEqual(refusedChip);
    expect(sendTarget("tap_element", { target: "On my way!" }, composeChip)).toEqual(refusedChip);

    expect(refusedSendRetry([refusedChip!], "tap", { x: 918, y: 2068 }, composeChip)).not.toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap", { x: 918, y: 1268 }, composeChipMoved)).not.toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap_element", { index: 4 }, composeChipMoved)).not.toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap", { x: 918, y: 2068 }, composeChipRelabelled)).not.toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap", { x: 73, y: 201 }, composeChip)).toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap_element", { index: 1 }, composeChip)).toBeNull();
  });
});
