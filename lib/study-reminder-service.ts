import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const REMINDER_CHANNEL_ID = "study-reminders";
const REMINDER_HOUR = 16;

const FUNNY_MESSAGES: { title: string; body: string }[] = [
  { title: "📚 Your notes miss you", body: "They've been sitting there all day. Come say hi." },
  { title: "🧠 Brain update available", body: "20 minutes of studying today will install it. Tap to update." },
  { title: "📞 Your future self called", body: "They said 'thanks for studying today.' Don't disappoint them." },
  { title: "👀 The exam is watching", body: "And it's taking notes on who's not studying. Open the app." },
  { title: "💪 Your flashcards are doing reps", body: "Without you. That's not fair to them. Come train." },
  { title: "💸 Fun fact", body: "Studying won't make you rich. But not studying will definitely make you broke." },
  { title: "🤝 GPA friend request", body: "Your GPA sent a friend request. Accept it by opening this app." },
  { title: "🎭 Plot twist", body: "The answer was in your notes the whole time. Open and find it." },
  { title: "⏰ Sasa utado what?", body: "Somewhere a CAT is being set and you haven't revised. Fix that." },
  { title: "📖 Your books called", body: "They said it's been a minute. They're not mad, just disappointed." },
  { title: "🎯 Target acquired", body: "A productive study session has been located. It's inside this app." },
  { title: "🔥 No streak today?", body: "Your study streak is about to break. Don't let it. Open the app." },
  { title: "🤔 Quick question", body: "If not now, when? Exactly. Open the app and study." },
  { title: "🚀 Launch sequence ready", body: "Today's study session is cleared for takeoff. Tap to launch." },
  { title: "☕ Coffee + Semestra", body: "That's the formula for a productive afternoon. You handle the coffee." },
  { title: "📱 Your phone is judging you", body: "It has Semestra installed but you haven't opened it today. Prove it wrong." },
  { title: "🎓 Degree loading...", body: "Progress bar moves faster when you study. Tap to accelerate." },
  { title: "🧩 Puzzle piece found", body: "That concept you struggled with? Today's the day it clicks. Open up." },
  { title: "🎵 Study playlist ready", body: "Just kidding, we don't have music. But we do have flashcards. Tap." },
  { title: "🌟 You're missing out", body: "Your classmates are studying right now. Don't be the one who didn't." },
  { title: "📝 The notes won't read themselves", body: "We tried. They refused. It has to be you. Open the app." },
  { title: "🏆 Champion's mindset", body: "Champions study even when they don't feel like it. Today is your day." },
  { title: "🧘 Deep breath", body: "Now open the app and study. That's the meditation for today." },
  { title: "🍕 Reward unlocked", body: "Study for 30 mins then treat yourself. First step: open this app." },
  { title: "⚠️ Gentle reminder", body: "Your units are waiting. They can't study themselves. Yet." },
  { title: "🦸 Hero mode activated", body: "Every hero needs training. Your training is studying. Tap to start." },
  { title: "💭 Imagine this", body: "You, acing the exam, feeling confident. That starts with studying today." },
  { title: "🔔 This is not a drill", body: "This is an actual reminder to study. We believe in you." },
  { title: "🌳 Growth happens daily", body: "Not weekly, not monthly. Daily. Today is daily. Open the app." },
  { title: "✨ You've got this", body: "One study session at a time. Today's session starts with a tap." },
];

function getRandomMessage() {
  return FUNNY_MESSAGES[Math.floor(Math.random() * FUNNY_MESSAGES.length)];
}

async function ensureChannel() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: "Study Reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
      description: "Daily reminders to study",
    });
  }
}

export async function scheduleDailyStudyReminder() {
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== "granted") return;
    }

    await ensureChannel();

    await Notifications.cancelAllScheduledNotificationsAsync();

    const trigger = {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: REMINDER_HOUR,
      minute: 0,
    } as Notifications.NotificationTriggerInput;

    const msg = getRandomMessage();

    await Notifications.scheduleNotificationAsync({
      content: {
        title: msg.title,
        body: msg.body,
        sound: "default",
        data: { type: "study_reminder" },
      },
      trigger,
    });

    console.log("[StudyReminder] Scheduled daily reminder at 4 PM");
  } catch (err) {
    console.warn("[StudyReminder] Failed to schedule:", err);
  }
}

export async function cancelStudyReminders() {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // ignore
  }
}

export async function scheduleTestReminder() {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") {
      const { status: newStatus } = await Notifications.requestPermissionsAsync();
      if (newStatus !== "granted") return;
    }

    await ensureChannel();

    const msg = getRandomMessage();

    const testTime = new Date();
    testTime.setHours(18, 0, 0, 0);
    if (testTime <= new Date()) {
      testTime.setDate(testTime.getDate() + 1);
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: msg.title,
        body: msg.body,
        sound: "default",
        data: { type: "study_reminder_test" },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: testTime,
        ...(Platform.OS === "android" ? { channelId: REMINDER_CHANNEL_ID } : {}),
      },
    });

    console.log("[StudyReminder] Test notification scheduled for 6:00 PM");
  } catch (err) {
    console.warn("[StudyReminder] Test scheduling failed:", err);
  }
}
