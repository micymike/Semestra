# Timer alarm sound (TODO)

The study timer currently rings with the OS default notification sound +
alarm vibration (`lib/study-timer-service.ts`, `sound: 'default'`).

For a custom beep alarm:
1. Drop the file here as `beep.wav` (iOS) / `beep.mp3` (Android res — needs
   a config plugin mapping; plain assets/ does NOT ship into res/).
2. Custom sounds do NOT work in Expo Go — this needs an EAS dev build.
3. Then flip `sound: 'default'` to `sound: 'beep.wav'` in study-timer-service.
