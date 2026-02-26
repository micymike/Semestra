# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
# Semestra - Admin/Rep Dashboard

React Native mobile app for Class Representatives with orange & black theme.

## Features Implemented

### [SEM-006] Bulletin Management Interface
- Rich-text editor for posting announcements
- Pin/unpin posts to top of feed
- Real-time bulletin list with pinned indicators

### [SEM-007] Rep Dashboard: Bulk File Management
- Drag-and-drop file upload interface
- Mandatory metadata modal (Category, Year, Tags)
- File list with metadata display

### [SEM-008] Invite System & Access Control
- Generate 24-hour expiring invite codes
- Copy-to-clipboard functionality
- Member list with Kick/Ban moderation tools

### [SEM-009] Announcement Analytics
- Read vs Unread counts per bulletin
- Visual progress bars for reach percentage
- Overview dashboard with aggregate stats

## Setup

```bash
cd Semestra
npm install
npm start
```

## Tech Stack
- React Native (Expo)
- NativeWind (Tailwind CSS)
- React Native Document Picker
- React Native Clipboard

## Color Scheme
- Primary: #FF6B00 (Orange)
- Secondary: #000000 (Black)
- Accent: #FF8C00 (Light Orange)
- Dark: #1A1A1A (Dark Gray)
