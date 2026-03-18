# Semestra Web

A modern, responsive landing page for Semestra - Smart Academic Management Platform.

## Features

- 🎯 **Modern Design**: Built with React, TypeScript, and Tailwind CSS
- 🌙 **Dark Theme**: Professional emerald green and black color scheme
- 📱 **Responsive**: Mobile-first design that works on all devices
- ⚡ **Fast**: Built with Vite for optimal performance
- 🔒 **TypeScript**: Full type safety and better developer experience

## Pages

- **Home**: Landing page explaining the app features
- **About**: Team information with 4 role descriptions
- **Terms**: Terms of service
- **Privacy**: Privacy policy

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm or yarn

### Installation

1. Install dependencies:
```bash
npm install
```

2. Start development server:
```bash
npm run dev
```

3. Build for production:
```bash
npm run build
```

4. Preview production build:
```bash
npm run preview
```

## Project Structure

```
web/
├── src/
│   ├── components/
│   │   └── Layout.tsx
│   ├── pages/
│   │   ├── Home.tsx
│   │   ├── About.tsx
│   │   ├── Terms.tsx
│   │   └── Privacy.tsx
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── index.html
├── package.json
├── tailwind.config.js
├── postcss.config.js
├── tsconfig.json
└── vite.config.ts
```

## Technologies Used

- **React 18** - UI framework
- **TypeScript** - Type safety
- **Vite** - Build tool and dev server
- **Tailwind CSS** - Utility-first CSS framework
- **React Router** - Client-side routing
- **Lucide React** - Icon library

## Color Scheme

- **Primary**: Emerald Green (#10b981)
- **Background**: Black (#000000)
- **Text**: White (#ffffff)
- **Accent**: Emerald variations for gradients and highlights

## Deployment

The app is ready for deployment to any static hosting service:

1. Run `npm run build`
2. Deploy the `dist` folder to your hosting provider

Recommended hosting:
- Vercel
- Netlify
- GitHub Pages
- AWS S3 + CloudFront

## License

© 2024 Semestra. All rights reserved.
