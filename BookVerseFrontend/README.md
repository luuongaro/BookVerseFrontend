# BookVerse Frontend

BookVerse Frontend is the web interface of BookVerse, a platform designed for readers and writers to discover books, publish original stories, manage their reading activity, participate in reading communities, and interact around literary content.

The frontend provides the user-facing experience of the platform and communicates with the BookVerse Backend through its REST API.

BookVerse was developed as a final degree project at Universidad Tecnológica Nacional (UTN), bringing together the technical and methodological knowledge acquired throughout the program.

## Live Application

BookVerse is currently deployed and available online at:

[Visit BookVerse](https://www.bookverse.com.ar)

## Overview

The BookVerse frontend provides the interface through which users interact with the platform's main features.

The application allows users to:

- Register and access their accounts
- Browse and discover books
- Read and manage original stories and chapters
- Maintain a personal reading library
- Track reading progress
- Manage reading goals and challenges
- View reading activity and streaks
- Participate in reading groups
- Interact in contextual group discussions
- Create and manage reviews
- Access user profiles
- Manage subscription-related functionality
- Support writers through Tips
- Access moderation and administrative functionality according to permissions

The application consumes the BookVerse REST API and presents backend functionality through a responsive web interface.

## Frontend Architecture

The frontend is built with Angular and follows a component-based architecture.

The application separates responsibilities across different frontend elements, including:

- **Components:** build the user interface and handle user interaction
- **Services:** communicate with the backend and centralize reusable frontend logic
- **Routing:** manages navigation between application views
- **Models and interfaces:** represent the data exchanged between the frontend and backend
- **Guards and security mechanisms:** restrict access to protected application areas where applicable
- **HTTP infrastructure:** manages communication with the BookVerse REST API

This structure helps keep presentation, navigation, API communication, and application logic separated.

## Backend Integration

BookVerse Frontend communicates with the BookVerse Backend through HTTP requests to its REST API.

The backend is responsible for:

- Business rules
- Authentication and authorization
- Data persistence
- Reading progress calculations
- Subscription management
- External service integrations

The frontend focuses on presenting these capabilities to the user and managing interaction and navigation.

## Authentication

Authentication is backed by the BookVerse API.

Authenticated requests use the JWT provided by the backend, allowing the frontend to access protected resources according to the authenticated user's permissions.

Different areas and actions of the application are displayed or restricted according to the permissions provided by the platform.

## Main Functional Areas

### Books & Discovery

Users can discover books and access information provided by the backend, including content retrieved through the Google Books integration.

### Stories & Chapters

Writers can create and manage original stories and chapters, while readers can access published content through the platform.

### Reading Library & Progress

Users can maintain their personal reading library and interact with the reading status and progress functionality provided by the backend.

### Reading Goals

The frontend provides access to BookVerse reading-tracking functionality, including reading goals, challenges, activity, and streak information.

### Reading Groups

Users can interact with collaborative reading communities, including group membership, shared reading activities, progress, goals, and contextual discussions.

### Reviews

Users can create and interact with reviews for books and stories through the corresponding BookVerse functionality.

### Subscriptions

The application exposes the functionality associated with the `FREE` and `PREMIUM` subscription plans.

Subscription operations are processed by the backend, including the corresponding Mercado Pago integration.

### Tips

The frontend allows users to access the platform's Tips functionality to support BookVerse writers.

## Technology Stack

- **Angular 22.2**
- **TypeScript 6.0**
- **RxJS 7.8**
- **Angular Router**
- **Angular Forms**
- **Angular CLI 22.2**
- **npm**
- **Vitest**
- **jsdom**
- **Prettier**

## Getting Started

### Prerequisites

To run the application locally, install:

- Node.js compatible with the project's Angular toolchain
- npm

### Installation

1. Clone the frontend repository:

```bash
git clone https://github.com/luuongaro/BookVerseFrontend
```

2. Navigate to the frontend project:

```bash
cd bookversefrontend
```

3. Install the project dependencies:

```bash
npm install
```

4. Start the development server:

```bash
npm start
```

Alternatively:

```bash
ng serve
```

5. Open the application at:

```text
http://localhost:4200
```

The development server automatically reloads the application when source files are modified.

## Available Scripts

### Development server

```bash
npm start
```

Runs the Angular development server.

### Production build

```bash
npm run build
```

Builds the application for deployment.

Build artifacts are generated in the `dist/` directory.

### Development watch

```bash
npm run watch
```

Builds the project in development mode and watches for file changes.

### Tests

```bash
npm test
```

Runs the project's test suite.

## Testing

The frontend uses Vitest as its test runner and jsdom to provide a browser-like testing environment.

Tests can be executed with:

```bash
npm test
```

## Code Formatting

Prettier is included as a development dependency to support consistent code formatting across the project.


## Related Backend

BookVerse Frontend depends on the BookVerse Backend REST API for business logic, authentication, persistence, and external integrations.

The backend should be configured and available for functionality that depends on server-side operations.

## Repository

Frontend repository:

https://github.com/luuongaro/BookVerseFrontend