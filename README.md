# Nexus Chat

A modern, lightweight chat application built with Next.js and Firebase.

## Security Features

Nexus Chat includes comprehensive security protections:

### Built-in Security Measures
- **Input Validation**: All user inputs are validated and sanitized
- **XSS Protection**: Prevents cross-site scripting attacks
- **SQL Injection Protection**: Prevents SQL injection attempts
- **Rate Limiting**: DDOS protection with configurable limits
- **IP Blocking**: Automatic blocking of suspicious IPs
- **Content Security Policy**: Security headers for browser protection
- **Message Length Limits**: Prevents abuse with oversized messages
- **Username/Email Validation**: Strict validation for user data

### Rate Limiting Configuration
- **Authentication**: 5 requests per minute
- **Messages**: 100 requests per minute  
- **Search**: 20 requests per minute
- **Other endpoints**: 60 requests per minute

### Security Testing
The application includes automated security testing:
```bash
# Run security tests (development mode only)
npm run dev
# Check console for security test results
```

### Security Headers
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `X-XSS-Protection: 1; mode=block`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`

## Features

- **Secure Authentication**: Email/password authentication with signup and login
- **Real-time Messaging**: Instant chat with Firebase Firestore real-time updates
- **Friend System**: User search by username, friend requests, and friend management
- **Private Messaging**: End-to-end encrypted private messages between friends
- **Message Management**: Delete individual messages with trash icon
- **Auto-Delete System**: Automatic deletion of messages after 30 days for privacy
- **Smart Notifications**: Red badge notifications for unread messages
- **Online Status**: Real-time online/offline status indicators with last seen
- **Message Caching**: Instant message loading with intelligent caching system
- **Modern UI**: Beautiful gradient design with Tailwind CSS
- **Responsive Design**: Optimized for both mobile and desktop devices
- **TypeScript**: Full type safety throughout the application
- **Privacy First**: Clear privacy notices and automatic data cleanup

## Setup Instructions

### 1. Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Create a new project
3. Enable Authentication (Email/Password method)
4. Create a Firestore database in test mode

### 2. Configure Firebase

1. In your Firebase project settings, get your configuration
2. Copy `.env.local.example` to `.env.local`:
```bash
cp .env.local.example .env.local
```
3. Replace the placeholder values in `.env.local` with your actual Firebase configuration:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=your-actual-api-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project-id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your-project-id.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
NEXT_PUBLIC_FIREBASE_APP_ID=your-app-id
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=your-measurement-id
```

**Important**: Never commit `.env.local` to version control as it contains sensitive credentials.

### 3. Deploy Firestore Security Rules

**Important**: You must deploy the security rules to enable database access:

```bash
# Install Firebase CLI (if not already installed)
npm install -g firebase-tools

# Login to Firebase
firebase login

# Initialize Firebase in your project (if not done)
firebase init

# Deploy security rules
npm run deploy:rules
```

The security rules are defined in `firestore.rules` and include:
- Users can read/write their own profiles
- Users can read other users' profiles (for search)
- Authenticated users can read/write global messages
- Only chat participants can access private messages

### 4. Install Dependencies

```bash
npm install
```

### 5. Run the Application

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Security Rules for Production

The `firestore.rules` file contains comprehensive production-ready security rules:

**User Management:**
- Users can read their own profile and others' profiles (for search/friends)
- Users can create their own profile with proper validation
- Users can update their own profile or add themselves to friends' lists
- Status and lastSeen updates are allowed for real-time presence

**Message Security:**
- Global messages: Authenticated users can read, create, and delete their own messages
- Private messages: Only chat participants can access messages
- Users can only delete messages they sent
- Message creation requires all required fields (text, uid, email, timestamp, chatId)
- Read status updates allowed for message recipients

**Chat Messages:**
- Chat participants can read messages in their conversations
- Users can create messages with their own UID
- Users can delete their own messages from any chat

**Privacy Protection:**
- All message access is restricted to authenticated users
- Chat participation is verified through chatId splitting
- Message deletion is restricted to original senders

## Project Structure

- `app/` - Next.js app router pages
- `components/` - React components
- `lib/` - Firebase configuration and caching
- `firestore.rules` - Firestore security rules
- `styles/` - Global styles and Tailwind CSS
- `package.json` - Dependencies and scripts

## Technologies Used

- Next.js 14 with App Router
- Firebase Authentication and Firestore
- TypeScript
- Tailwind CSS
- React Context API
- Message caching system

## Development

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run lint` - Run ESLint
- `npm run deploy:rules` - Deploy Firestore security rules

## Troubleshooting

### "Missing or insufficient permissions" Error

If you see this error, it means the Firestore security rules haven't been deployed:

1. Make sure you've deployed the security rules: `npm run deploy:rules`
2. Ensure Authentication is enabled in your Firebase project
3. Check that users are properly authenticated

### Firebase Setup Issues

1. Verify your Firebase configuration in `.env.local`
2. Ensure Email/Password authentication is enabled
3. Make sure Firestore database is created

---

**Nexus Chat** - Connect instantly, chat seamlessly.
