# Interview Saathi AI

An AI-powered multilingual mock-interview practice platform for students, freshers, and job seekers.

Practice Java, Python, JavaScript, React, and HR interviews in English, Hindi, or Hinglish. Answer by typing or recording audio, receive structured AI feedback, and listen to the feedback through Sarvam Bulbul.

## Features

- Topic selection for Java, Python, JavaScript, React, and HR
- English, Hindi, and Hinglish question and feedback generation
- AI-generated interview questions
- Written and voice-based answers
- Sarvam Saaras v4 speech-to-text for recorded answers
- Sarvam Bulbul v3 text-to-speech for feedback playback
- AI feedback with technical accuracy, communication, and missing-concept scores
- Role-aware interview questions and 10 daily successful answer evaluations
- Daily credit indicator, Skip Question, and Next Question controls
- Responsive dark and light themes
- Server-side Sarvam API key handling

## Tech Stack

- Next.js App Router
- React
- TypeScript
- Tailwind CSS
- Sarvam 105B
- Sarvam Saaras v4
- Sarvam Bulbul v3

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure the environment

Create `.env.local` in the project root:

```env
SARVAM_API_KEY=your_sarvam_api_key
```

You can copy the provided example:

```bash
cp .env.example .env.local
```

### 3. Run the app

```bash
npm run dev
```

Open `http://localhost:3000`.

## Voice and Microphone Support

Microphone access requires localhost or HTTPS. Allow microphone permission in the browser before recording.

Recording is sent to the Next.js backend and transcribed with Sarvam Saaras v4. Feedback audio is generated through the Sarvam Bulbul v3 API and played in the browser.

## Project Structure

- `src/app/page.tsx` - application entry point
- `src/components/InterviewWorkspace.tsx` - interview interface and voice interactions
- `src/app/api/interview/route.ts` - secure Sarvam chat, speech-to-text, and text-to-speech API routes
- `src/app/globals.css` - global and theme styles
- `src/lib/dailyCredits.ts` - server-side IST daily practice quota storage

## Daily Practice Credits

The app uses an HTTP-only signed anonymous session cookie to identify practice
users. Credits and duplicate submission IDs are stored in
`.data/daily-credits.json` by the local server implementation. This file is
excluded from Git and should not be used as the source of truth for production
serverless deployments.

For a durable deployment, replace the file store with a persistent database and
use an atomic transaction or compare-and-increment operation for quota updates.
A signed cookie still does not replace real authentication; the remaining
identity is anonymous until authentication is added.

## Scripts

```bash
npm run dev
npm run lint
npm run build
npm start
```

## Author

Built with ❤️ by [Payal Kumari](https://www.linkedin.com/in/payalkumari10/)

- LinkedIn: https://www.linkedin.com/in/payalkumari10/
- X: https://x.com/PayalKumar89652
- Email: kumaripayal7488@gmail.com

© 2026 Payal Kumari

Built for the Sarvam Year-End Hackathon 2026

## Security

Never commit `.env.local` or an API key. Keep `SARVAM_API_KEY` on the server and use the `/api/interview` route for Sarvam requests.
