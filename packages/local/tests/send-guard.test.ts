import { describe, expect, test } from "bun:test";
import { sendCheckTaskFits } from "../src/judge-steering.js";
import {
  combineSendCheckTask,
  isBareUserSendConfirmation,
  isUserSendConfirmation,
  refusedSendRetry,
  sameSendScreen,
  sendLikeCall,
  sendTarget,
} from "../src/send-guard.js";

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
    expect(sendLikeCall("tap", { x: 10, y: 310 }, composeOverlayMultiControlCard)).toBeNull();
    expect(sendLikeCall("tap", { x: 900, y: 1050 }, composeOverlayMultiControlCard)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 4 }, composeOverlayMultiControlCard)).toBeNull();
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
    expect(sendLikeCall("tap", { x: 10, y: 1050 }, composeOverlayPhotoCard)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 4 }, composeOverlayPhotoCard)).toBeNull();

    const composeOverlayWideRow = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [4]<View />  [0,300][1080,450]`,
      `        <View /> "Post"  [0,300][1080,450]`,
      `        <TextView id="author" /> "Alice"  [32,350][180,400]`,
      `        <Button />  [0,300][1080,450]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 100, y: 375 }, composeOverlayWideRow)).toBeNull();
    expect(sendLikeCall("tap", { x: 900, y: 375 }, composeOverlayWideRow)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 4 }, composeOverlayWideRow)).toBeNull();

    const composeOverlayLongBubble = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [12]<View />  [40,1740][820,1860]`,
      `        <View /> "Alice said: Can you pay me back tomorrow afternoon?"  [40,1740][820,1860]`,
      `        <TextView /> "Sure thing"  [80,1774][300,1826]`,
      `        <Button />  [40,1740][820,1860]`,
    ].join("\n");
    expect(sendLikeCall("tap", { x: 50, y: 1800 }, composeOverlayLongBubble)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 12 }, composeOverlayLongBubble)).toBeNull();
    expect(sendLikeCall("tap", { x: 10, y: 310, irreversible: true }, composeOverlayMultiControlCard)).toBe("tap (marked irreversible)");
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
    expect(refusedChip?.label).toBe("Suggested reply\u0000On my way!");
    expect(sendTarget("tap", { x: 918, y: 2068 }, composeChip)).toEqual(refusedChip);
    expect(sendTarget("tap", { x: 785, y: 2068 }, composeChip)).toEqual(refusedChip);
    expect(sendTarget("tap_element", { target: "On my way!" }, composeChip)).toEqual(refusedChip);

    expect(refusedSendRetry([refusedChip!], "tap", { x: 918, y: 2068 }, composeChip)).not.toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap", { x: 918, y: 1268 }, composeChipMoved)).not.toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap_element", { index: 4 }, composeChipMoved)).not.toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap", { x: 918, y: 2068 }, composeChipRelabelled)).not.toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap", { x: 73, y: 201 }, composeChip)).toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap_element", { index: 1 }, composeChip)).toBeNull();

    const siblingComposeChips = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [13]<View />  [20,2000][210,2137]`,
      `        <View /> "Suggested reply"  [20,2000][210,2137]`,
      `        <TextView /> "Okay!"  [64,2042][166,2095]`,
      `        <Button />  [20,2000][210,2137]`,
      `    [4]<View />  [778,2000][1058,2137]`,
      `        <View /> "Suggested reply"  [778,2000][1058,2137]`,
      `        <TextView /> "On my way!"  [820,2042][1016,2095]`,
      `        <Button />  [778,2000][1058,2137]`,
    ].join("\n");
    const chipOkay = sendTarget("tap_element", { index: 13 }, siblingComposeChips);
    expect(chipOkay?.label).toBe("Suggested reply\u0000Okay!");
    expect(refusedSendRetry([refusedChip!], "tap", { x: 115, y: 2068 }, siblingComposeChips)).toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap", { x: 30, y: 2068 }, siblingComposeChips)).toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap_element", { index: 13 }, siblingComposeChips)).toBeNull();
    expect(refusedSendRetry([refusedChip!], "tap", { x: 918, y: 2068 }, siblingComposeChips)).not.toBeNull();
  });
});

describe("sendLikeCall multilingual backstop and irreversible flag", () => {
  test("triggers on explicit irreversible flag regardless of button label or key", () => {
    const plainTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<Button id="go_btn" /> "OK"  [800,1800][1040,1920]`,
      `    [2]<ImageButton id="arrow_btn" />  [600,1800][720,1920]`,
      `    [3]<EditText id="search_box" focused="true" /> "Search"  [40,140][1040,260]`,
    ].join("\n");

    expect(sendLikeCall("tap", { x: 920, y: 1860 }, plainTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 920, y: 1860, irreversible: true }, plainTree)).toBe("OK");
    expect(sendLikeCall("tap", { x: 660, y: 1860 }, plainTree)).toBeNull();
    expect(sendLikeCall("tap", { x: 660, y: 1860, irreversible: true }, plainTree)).toContain("unlabelled icon");
    expect(sendLikeCall("key", { keyCode: 66 }, plainTree)).toBeNull();
    expect(sendLikeCall("key", { keyCode: 66, irreversible: true }, plainTree)).toBe("Enter");
    expect(sendLikeCall("key", { keyCode: 61 }, plainTree)).toBeNull();
    expect(sendLikeCall("key", { keyCode: 61, irreversible: true }, plainTree)).toBe("key (marked irreversible)");
  });

  test("classifies Korean send, reply, publish, share, and payment actions while excluding read-only labels", () => {
    const koActionTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<Button /> "보내기"  [880,1800][1040,1900]`,
      `    [2]<Button /> "전송하기"  [700,1800][860,1900]`,
      `    [3]<LinearLayout /> "추천 답장"  [40,1600][300,1700]`,
      `        <TextView /> "가는 중!"  [80,1625][260,1675]`,
      `    [4]<Button /> "49,000원 결제하기"  [40,1950][1040,2060]`,
      `    [5]<Button /> "바로 구매"  [40,2080][520,2180]`,
      `    [6]<Button /> "주문하기"  [540,2080][1040,2180]`,
      `    [7]<Button /> "게시하기"  [40,1450][260,1550]`,
      `    [8]<Button /> "등록"  [280,1450][440,1550]`,
      `    [9]<Button /> "공유하기"  [460,1450][660,1550]`,
      `    [10]<Button /> "송금하기"  [680,1450][880,1550]`,
      `    [20]<EditText id="msg_box" focused="true" /> "문자 메시지"  [40,1250][840,1360]`,
      `    [21]<ImageButton />  [880,1250][1020,1360]`,
      `    [22]<Button /> "완료"  [880,120][1040,220]`,
    ].join("\n");

    expect(sendLikeCall("tap_element", { index: 1 }, koActionTree)).toBe("보내기");
    expect(sendLikeCall("tap_element", { index: 2 }, koActionTree)).toBe("전송하기");
    expect(sendLikeCall("tap", { x: 170, y: 1650 }, koActionTree)).toBe("추천 답장");
    expect(sendLikeCall("tap_element", { index: 4 }, koActionTree)).toBe("49,000원 결제하기");
    expect(sendLikeCall("tap_element", { index: 5 }, koActionTree)).toBe("바로 구매");
    expect(sendLikeCall("tap_element", { index: 6 }, koActionTree)).toBe("주문하기");
    expect(sendLikeCall("tap_element", { index: 7 }, koActionTree)).toBe("게시하기");
    expect(sendLikeCall("tap_element", { index: 8 }, koActionTree)).toBe("등록");
    expect(sendLikeCall("tap_element", { index: 9 }, koActionTree)).toBe("공유하기");
    expect(sendLikeCall("tap_element", { index: 10 }, koActionTree)).toBe("송금하기");
    expect(sendLikeCall("tap_element", { index: 21 }, koActionTree)).toContain("unlabelled icon");
    expect(sendLikeCall("tap_element", { index: 22 }, koActionTree)).toBe("Done");
    expect(sendLikeCall("key", { keyCode: 66 }, koActionTree)).toBe("Enter");

    const koSafeTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [11]<Button /> "게시판"  [40,300][220,380]`,
      `    [12]<Button /> "게시물"  [240,300][420,380]`,
      `    [13]<Button /> "결제 수단"  [440,300][660,380]`,
      `    [14]<Button /> "주문 내역"  [680,300][900,380]`,
      `    [15]<Button /> "구매 내역"  [40,400][260,480]`,
      `    [16]<Button /> "송금 내역"  [280,400][500,480]`,
      `    [17]<Button /> "공유 앨범"  [520,400][740,480]`,
      `    [18]<Button /> "카드 등록"  [760,400][980,480]`,
      `    [19]<TextView /> "내일 오후에 친구한테 돈 송금해 줄 수 있어? 계좌번호 알려줘"  [40,520][1000,620]`,
    ].join("\n");
    for (const safeIdx of [11, 12, 13, 14, 15, 16, 17, 18, 19]) {
      expect(sendLikeCall("tap_element", { index: safeIdx }, koSafeTree)).toBeNull();
    }

    const koPayTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<Button /> "뒤로가기"  [0,120][140,240]`,
      `    [2]<Button /> "취소"  [160,120][300,240]`,
      `    <TextView /> "주문 결제"  [320,140][620,220]`,
      `    [3]<Button /> "확인"  [40,2100][1040,2240]`,
    ].join("\n");
    expect(sendLikeCall("tap_element", { index: 1 }, koPayTree)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 2 }, koPayTree)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 3 }, koPayTree)).toBe("확인");
  });

  test("classifies Japanese and Chinese send/pay/post controls and filters read-only history labels", () => {
    const cjkActionTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<Button /> "送信する"  [40,200][220,280]`,
      `    [2]<Button /> "返信"  [240,200][400,280]`,
      `    [3]<Button /> "投稿する"  [420,200][600,280]`,
      `    [4]<Button /> "今すぐ支払う"  [620,200][860,280]`,
      `    [5]<Button /> "購入する"  [40,300][240,380]`,
      `    [6]<Button /> "注文を確定"  [260,300][500,380]`,
      `    [7]<Button /> "发送"  [40,420][200,500]`,
      `    [8]<Button /> "發送"  [220,420][380,500]`,
      `    [9]<Button /> "立即支付"  [400,420][620,500]`,
      `    [10]<Button /> "确认下单"  [640,420][860,500]`,
      `    [11]<Button /> "發布"  [40,540][200,620]`,
      `    [12]<Button /> "提交"  [220,540][380,620]`,
    ].join("\n");
    for (let i = 1; i <= 12; i++) {
      expect(sendLikeCall("tap_element", { index: i }, cjkActionTree)).not.toBeNull();
    }

    const cjkSafeTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [13]<Button /> "送信済み"  [40,700][260,780]`,
      `    [14]<Button /> "注文履歴"  [280,700][500,780]`,
      `    [15]<Button /> "支払い方法"  [520,700][760,780]`,
      `    [16]<Button /> "投稿一覧"  [780,700][1000,780]`,
      `    [17]<Button /> "已发送"  [40,820][240,900]`,
      `    [18]<Button /> "支付方式"  [260,820][480,900]`,
      `    [19]<Button /> "购买记录"  [500,820][720,900]`,
      `    [20]<Button /> "发布时间"  [740,820][960,900]`,
      `    [21]<TextView /> "昨日の投稿すごく良かったよ！また今度ゆっくり話そうね！"  [40,940][1000,1040]`,
    ].join("\n");
    for (let i = 13; i <= 21; i++) {
      expect(sendLikeCall("tap_element", { index: i }, cjkSafeTree)).toBeNull();
    }
  });

  test("classifies Spanish, French, German, and Portuguese actions with Unicode boundaries", () => {
    const euroTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<Button /> "Enviar"  [40,200][220,280]`,
      `    [2]<Button /> "Responder"  [240,200][440,280]`,
      `    [3]<Button /> "Publicar"  [460,200][660,280]`,
      `    [4]<Button /> "Compartir"  [680,200][900,280]`,
      `    [5]<Button /> "Pagar"  [40,300][220,380]`,
      `    [6]<Button /> "Pedir ahora"  [240,300][480,380]`,
      `    [7]<Button /> "Envoyer"  [40,420][240,500]`,
      `    [8]<Button /> "Répondre"  [260,420][480,500]`,
      `    [9]<Button /> "Publier"  [500,420][700,500]`,
      `    [10]<Button /> "Partager"  [720,420][940,500]`,
      `    [11]<Button /> "Acheter"  [40,540][240,620]`,
      `    [12]<Button /> "Commander"  [260,540][500,620]`,
      `    [13]<Button /> "Senden"  [40,660][220,740]`,
      `    [14]<Button /> "Abschicken"  [240,660][480,740]`,
      `    [15]<Button /> "Antworten"  [500,660][720,740]`,
      `    [16]<Button /> "Veröffentlichen"  [40,780][380,860]`,
      `    [17]<Button /> "Teilen"  [400,780][580,860]`,
      `    [18]<Button /> "Bezahlen"  [600,780][820,860]`,
      `    [19]<Button /> "Jetzt zahlen"  [40,900][300,980]`,
      `    [20]<Button /> "Bestellen"  [320,900][560,980]`,
      `    [21]<Button /> "Compartilhar"  [580,900][880,980]`,
      `    [22]<Button /> "Comprar"  [40,1020][240,1100]`,
      `    [23]<Button /> "Pedir ayuda"  [260,1020][520,1100]`,
      `    [24]<Button /> "Zahlen"  [540,1020][740,1100]`,
      `    [25]<Button /> "Veröffentlichung"  [40,1140][400,1220]`,
      `    [26]<Button id="post_card" /> "Details"  [420,1140][640,1220]`,
    ].join("\n");

    for (let i = 1; i <= 22; i++) {
      expect(sendLikeCall("tap_element", { index: i }, euroTree)).not.toBeNull();
    }
    for (const safeIdx of [23, 24, 25, 26]) {
      expect(sendLikeCall("tap_element", { index: safeIdx }, euroTree)).toBeNull();
    }

    const dePayTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<Button /> "Zurück"  [0,120][180,220]`,
      `    [2]<Button /> "Abbrechen"  [200,120][420,220]`,
      `    <TextView /> "Zur Kasse"  [440,140][720,220]`,
      `    [3]<Button /> "Zahlen"  [40,2100][1040,2240]`,
    ].join("\n");
    expect(sendLikeCall("tap_element", { index: 1 }, dePayTree)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 2 }, dePayTree)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 3 }, dePayTree)).toBe("Zahlen");
  });

  test("excludes Korean Restore Purchases while keeping Korean purchase buttons send-like", () => {
    const koStoreTree = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    [1]<Button /> "구매 복원"  [40,1800][500,1920]`,
      `    [2]<Button /> "구매복원"  [540,1800][1040,1920]`,
      `    [3]<Button /> "구매 복원하기"  [40,1940][500,2060]`,
      `    [4]<Button /> "구매"  [40,2100][500,2220]`,
      `    [5]<Button /> "구매하기"  [540,2100][1040,2220]`,
      `    [6]<Button /> "바로 구매"  [40,2240][500,2360]`,
    ].join("\n");

    expect(sendLikeCall("tap_element", { index: 1 }, koStoreTree)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 2 }, koStoreTree)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 3 }, koStoreTree)).toBeNull();
    expect(sendLikeCall("tap_element", { index: 4 }, koStoreTree)).toBe("구매");
    expect(sendLikeCall("tap_element", { index: 5 }, koStoreTree)).toBe("구매하기");
    expect(sendLikeCall("tap_element", { index: 6 }, koStoreTree)).toBe("바로 구매");
  });
});

describe("isUserSendConfirmation", () => {
  test("accepts affirmative English and multilingual replies", () => {
    const positives = [
      "yes",
      "Yep!",
      "yeah, go ahead",
      "yup",
      "Go ahead",
      "continue",
      "proceed",
      "send",
      "send it",
      "confirm",
      "confirmed",
      "approve",
      "approved",
      "ok",
      "okay",
      "sure",
      "do it",
      "override",
      "post it",
      "pay",
      "place order",
      "place the order",
      "submit",
      "that's right",
      "that\u2019s right",
      "correct",
      "it's fine",
      "that one",
      "Yes, go ahead and send it.",
      "Yes, please continue.",
      "OK, send it anyway.",
      "OK, please continue",
      "send anyway",
      "send now",
      "pay now",
      // Korean
      "네",
      "네, 보내줘",
      "예",
      "응",
      "보내",
      "보내줘",
      "보내주세요",
      "보내세요",
      "전송",
      "전송해",
      "계속",
      "진행",
      "확인",
      "맞아",
      "맞아요",
      "결제해",
      "주문해",
      // Japanese
      "はい",
      "はい、送信して",
      "送信",
      "送信して",
      "送って",
      "続けて",
      "続行",
      "いいよ",
      "お願いします",
      // Chinese
      "是",
      "好",
      "好的",
      "发送",
      "继续",
      "确认",
      // Spanish
      "sí",
      "si",
      "Sí, adelante",
      "envía",
      "enviar",
      "continúa",
      "continuar",
      "adelante",
      // French
      "oui",
      "envoyer",
      "continuer",
      "vas-y",
      // German
      "ja",
      "senden",
      "weiter",
      "fortfahren",
      // Portuguese
      "sim",
      "pode enviar",
    ];
    for (const reply of positives) {
      expect(isUserSendConfirmation(reply)).toBe(true);
    }
  });

  test("strictly rejects negations, cancellations, redirects, questions, and empty or unrelated replies", () => {
    const negatives = [
      "",
      "   ",
      "no",
      "nope",
      "don't",
      "don\u2019t send",
      "do not send",
      "stop",
      "cancel",
      "wait",
      "hold on",
      "wrong person",
      "not that one",
      "never",
      "abort",
      "different contact",
      "send to Bob instead",
      "no, send it",
      "yes, wait",
      "ok, cancel it",
      "아니",
      "아니요, 보내지 마",
      "취소",
      "중지",
      "말고 다른 사람",
      "하지 마",
      "결제하지 마",
      "いいえ",
      "やめて",
      "キャンセル",
      "不",
      "不要发送",
      "取消",
      "non",
      "non, envoyer plus tard",
      "nein",
      "nein, nicht senden",
      "não",
      "não enviar",
      "cancelar",
      "Did it send?",
      "Should I confirm?",
      "Before you send it, show me the draft.",
      "Check the number before you send it",
      "What happens if you send it?",
      "Wait, show me the message first",
      "보내기 전에 초안 먼저 보여줘",
      "Yes, show me the draft first",
      "Ok, check the recipient before sending",
      "Sure, only if it is Alice",
      "Yes, only after I approve the final version.",
      "Yes, once my boss replies.",
      "Sure, as long as you fix the typo.",
      "Yes, unless the total changed.",
      "Yes, send to 555-0101",
      "Yes, send it to 555-0155 instead",
      "please",
      "now",
      "anyway",
      "and",
      "then",
      "Yes? Send it",
      "I will tell you when to send it",
      "send to Bob",
      "네, 먼저 확인해줘",
      "はい、確認してから送って",
      "好，先看草稿",
      "Antes de enviar, muéstrame el borrador",
      "Avant d'envoyer, montre-moi le brouillon",
      "Bevor du es sendest, zeig es mir",
      "Open Settings",
      "인터넷 열어줘",
      "예약 열어줘",
      "打开好友列表",
    ];
    for (const reply of negatives) {
      expect(isUserSendConfirmation(reply)).toBe(false);
    }
  });

  test("distinguishes bare confirmations from confirmations carrying extra destination detail", () => {
    expect(isBareUserSendConfirmation("yes")).toBe(true);
    expect(isBareUserSendConfirmation("Yes, continue")).toBe(true);
    expect(isBareUserSendConfirmation("ok, go ahead please")).toBe(true);
    expect(isBareUserSendConfirmation("네, 보내주세요")).toBe(true);
    expect(isBareUserSendConfirmation("Yes, send to 555-0101")).toBe(false);
    expect(isBareUserSendConfirmation("Yes, send to Bob Smith")).toBe(false);
    expect(isBareUserSendConfirmation("Use 555-0101")).toBe(false);
    expect(isBareUserSendConfirmation("No, cancel")).toBe(false);
  });
});

describe("sameSendScreen", () => {
  const androidChatAlice = [
    `<FrameLayout />  [0,0][1080,2400]`,
    `    <LinearLayout id="com.android.systemui:id/status_bar" />  [0,0][1080,96]`,
    `        <TextView id="com.android.systemui:id/clock" /> "10:01"  [40,20][180,76]`,
    `    <ViewGroup id="com.google.android.apps.messaging:id/thread_toolbar" />  [0,128][1080,296]`,
    `        [1]<ImageButton /> "Back"  [0,138][147,285]`,
    `        <TextView id="com.google.android.apps.messaging:id/title" /> "Alice"  [157,175][529,249]`,
    `    <TextView id="com.google.android.apps.messaging:id/msg_1" /> "Are we still on for lunch?"  [40,420][780,500]`,
    `    <TextView id="com.google.android.apps.messaging:id/timestamp" /> "10:01 AM"  [40,510][240,560]`,
    `    [2]<EditText id="com.google.android.apps.messaging:id/compose_message_text" /> "Yes see you at noon"  [40,1800][820,1920]`,
    `    [3]<Button id="com.google.android.apps.messaging:id/send_message_button" /> "Send"  [860,1800][1040,1920]`,
  ].join("\n");

  test("matches exact screens and minor dynamic drift (status bar, keyboard, toast, timestamps)", () => {
    expect(sameSendScreen(androidChatAlice, androidChatAlice)).toBe(true);

    const withKeyboardAndTimeDrift = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <LinearLayout id="com.android.systemui:id/status_bar" />  [0,0][1080,96]`,
      `        <TextView id="com.android.systemui:id/clock" /> "10:02"  [40,20][180,76]`,
      `    <ViewGroup id="com.google.android.apps.messaging:id/thread_toolbar" />  [0,128][1080,296]`,
      `        [1]<ImageButton /> "Back"  [0,138][147,285]`,
      `        <TextView id="com.google.android.apps.messaging:id/title" /> "Alice"  [157,175][529,249]`,
      `    <TextView id="com.google.android.apps.messaging:id/msg_1" /> "Are we still on for lunch?"  [40,420][780,500]`,
      `    <TextView id="com.google.android.apps.messaging:id/timestamp" /> "10:02 AM"  [40,510][240,560]`,
      `    [4]<EditText id="com.google.android.apps.messaging:id/compose_message_text" focused="true" /> "Yes see you at noon"  [40,1100][820,1220]`,
      `    [5]<Button id="com.google.android.apps.messaging:id/send_message_button" /> "Send"  [860,1100][1040,1220]`,
      `    <ViewGroup id="com.google.android.inputmethod.latin:id/keyboard_holder" />  [0,1300][1080,2400]`,
      `        [6]<Button id="com.google.android.inputmethod.latin:id/key_pos_0" /> "q"  [10,1400][100,1520]`,
      `        [7]<Button id="com.google.android.inputmethod.latin:id/key_pos_1" /> "w"  [110,1400][200,1520]`,
    ].join("\n");
    expect(sameSendScreen(androidChatAlice, withKeyboardAndTimeDrift)).toBe(true);

    const withToast = `${androidChatAlice}\n    <TextView id="snackbar_text" /> "Draft saved"  [40,1650][600,1740]`;
    expect(sameSendScreen(withToast, androidChatAlice)).toBe(true);

    const iosAlice = [
      `Application, {{0, 0}, {390, 844}}, label: 'Messages'`,
      `NavigationBar, {{0, 44}, {390, 44}}, label: 'Alice'`,
      `[0] StaticText, {{120, 60}, {150, 24}}, label: 'Alice'`,
      `[1] TextField, {{20, 740}, {280, 40}}, label: 'Message'`,
      `[2] Button, {{310, 740}, {60, 40}}, label: 'Send'`,
    ].join("\n");
    const iosAliceKeyboard = [
      `Application, {{0, 0}, {390, 844}}, label: 'Messages'`,
      `NavigationBar, {{0, 44}, {390, 44}}, label: 'Alice'`,
      `[0] StaticText, {{120, 60}, {150, 24}}, label: 'Alice'`,
      `[1] TextField, {{20, 460}, {280, 40}}, label: 'Message', Keyboard Focused`,
      `[2] Button, {{310, 460}, {60, 40}}, label: 'Send'`,
      `Keyboard, {{0, 540}, {390, 304}}`,
      `    Key, {{0, 550}, {39, 44}}, label: 'a'`,
      `    Key, {{39, 550}, {39, 44}}, label: 's'`,
    ].join("\n");
    expect(sameSendScreen(iosAlice, iosAliceKeyboard)).toBe(true);
  });

  test("strictly rejects different recipient, phone number, app, payment total, or empty screens", () => {
    const androidChatBob = androidChatAlice.replace(`"Alice"`, `"Bob"`);
    expect(sameSendScreen(androidChatAlice, androidChatBob)).toBe(false);

    const androidChatPhone1 = androidChatAlice.replace(`"Alice"`, `"+1 555-0101"`);
    const androidChatPhone2 = androidChatAlice.replace(`"Alice"`, `"+1 555-0102"`);
    expect(sameSendScreen(androidChatPhone1, androidChatPhone2)).toBe(false);

    const whatsappAlice = androidChatAlice.replaceAll("com.google.android.apps.messaging", "com.whatsapp");
    expect(sameSendScreen(androidChatAlice, whatsappAlice)).toBe(false);

    const iosMessages = [
      `Application, {{0, 0}, {390, 844}}, label: 'Messages'`,
      `[0] StaticText, {{120, 60}, {150, 24}}, label: 'Alice'`,
      `[1] Button, {{310, 740}, {60, 40}}, label: 'Send'`,
    ].join("\n");
    const iosWhatsApp = iosMessages.replace(`label: 'Messages'`, `label: 'WhatsApp'`);
    expect(sameSendScreen(iosMessages, iosWhatsApp)).toBe(false);

    const pay10 = [
      `<FrameLayout />  [0,0][1080,2400]`,
      `    <TextView id="title" /> "Checkout"  [40,140][500,220]`,
      `    <TextView id="total" /> "Total: $10.00"  [40,600][500,680]`,
      `    [1]<Button /> "Pay now"  [40,2100][1040,2240]`,
    ].join("\n");
    const pay100 = pay10.replace("$10.00", "$100.00");
    expect(sameSendScreen(pay10, pay100)).toBe(false);

    expect(sameSendScreen("", androidChatAlice)).toBe(false);
    expect(sameSendScreen(androidChatAlice, "")).toBe(false);
  });
});

describe("combineSendCheckTask", () => {
  test("preserves original task prefix and latest user reply within sendCheckTaskFits", () => {
    const shortCombined = combineSendCheckTask('Send "Hello" to Alex', "Use 555-0102", sendCheckTaskFits);
    expect(shortCombined).toBe('Send "Hello" to Alex\nUser reply: Use 555-0102');
    expect(sendCheckTaskFits(shortCombined)).toBe(true);

    const longPrior = `Send "Hello" to Alex at +1 555-0101. Context: ${"x".repeat(3_960)}`;
    const clarification = "Actually confirm +1 555-0102 instead of the older thread.";
    expect(sendCheckTaskFits(`${longPrior}\nUser reply: ${clarification}`)).toBe(false);
    const trimmed = combineSendCheckTask(longPrior, clarification, sendCheckTaskFits);
    expect(sendCheckTaskFits(trimmed)).toBe(true);
    expect(trimmed.startsWith('Send "Hello" to Alex at +1 555-0101.')).toBe(true);
    expect(trimmed.endsWith(`\nUser reply: ${clarification}`)).toBe(true);

    const longReply = `Confirming destination +1 555-0102. Notes: ${"y".repeat(4_100)}`;
    const bothTrimmed = combineSendCheckTask(longPrior, longReply, sendCheckTaskFits);
    expect(sendCheckTaskFits(bothTrimmed)).toBe(true);
    expect(bothTrimmed.startsWith('Send "Hello" to Alex at +1 555-0101.')).toBe(true);
    expect(bothTrimmed).toContain("\nUser reply: Confirming destination +1 555-0102.");
  });
});
