# SEMESTRA — Revised Monetization & Subscription Plan

**Version:** 2.0
**Date:** 11 October 2026
**Status:** Approved for implementation
**Primary monetization strategy:** AI-powered learning subscriptions
**Initial market:** Kenyan university students
**Payment provider:** RevenueCat (Google Play Billing + cross-platform)

---

## 1. Executive Summary

Semestra is an AI-powered learning platform designed to help students organize academic resources, understand difficult concepts, prepare for examinations and improve their study habits.

The objective of monetization is to establish a sustainable revenue model without compromising Semestra's accessibility or weakening its core learning community.

The revised strategy separates Semestra into two value layers:

1. **Free Learning Infrastructure:** Class management, class participation, announcements, academic resource sharing and essential study tools remain accessible without a subscription.
2. **Premium Learning Capabilities:** Advanced AI tutoring, expanded AI usage, examination preparation, enhanced learning workflows and additional productivity capabilities drive subscription revenue.

### Guiding principle

**Students should not have to pay to participate in their academic community. They should pay for additional learning power, convenience and advanced AI capabilities.**

## 2. Subscription Structure

| Plan    | Monthly price | Annual price |
| ------- | ------------: | -----------: |
| Free    |         KES 0 |        KES 0 |
| Pro     |       KES 250 |    KES 2,500 |
| Premium |       KES 500 |    KES 5,000 |

Annual subscriptions offer the equivalent of two months free.

### 2.1 Free Plan

**Purpose:** Acquire users, establish study habits and demonstrate value.

Included capabilities:
- Create classes and academic units as a class representative
- Join classes using invitation codes
- Manage academic units, semesters and class information
- Publish and access class announcements and shared resources
- Upload and organize notes within a reasonable free storage allowance
- Access the AI Tutor in normal mode
- Generate a limited number of summaries and flashcard decks
- Complete practice quizzes and use basic revision tools
- Access the study timer, progress tracking and basic planning tools
- Maintain basic study history and account settings
- Receive essential academic notifications

| Resource                         | Free allowance              |
| -------------------------------- | --------------------------- |
| AI Tutor                         | 15 messages per day         |
| Vault AI queries                 | 5 per day                   |
| AI-generated summaries           | 3 per day                   |
| Flashcard generation             | 2 decks per month           |
| Complete mock examinations       | 1 per month                 |
| File attachments                 | 1 per message               |
| Image-based AI questions         | 3 per day                   |
| Study timer and class management | No subscription restriction |

### 2.2 Pro Plan — KES 250/month

**Purpose:** Students who regularly use Semestra as their primary AI study companion.

- All Free features
- Expanded AI Tutor access
- Deep Thinking mode
- Guided Learning mode
- Human-like conversational tutoring mode
- Expanded file and image attachments
- Higher flashcard and summary generation allowances
- Full mock examination access within fair-use limits
- AI-generated study plans and revision schedules
- Enhanced notes synchronization and storage allowances
- Extended conversation history
- AI-powered practice sessions and examination preparation
- Podcast generation within a monthly allowance
- An ad-free experience
- Class-rep functionality at no additional charge

### 2.3 Premium Plan — KES 500/month

**Purpose:** Power users who need intensive, personalized and advanced study support.

- Everything in Pro, plus:
- AI Essay Writer with document export and extended writing workflows
- Higher allowances for expensive AI operations
- Advanced AI-assisted answer marking
- Weak-topic identification and learning-gap analysis
- Personalized revision plans based on performance
- Increased podcast generation allowances
- Priority access to selected AI models
- Larger supported document-processing allowances
- Enhanced learning analytics and progress insights

## 3. Feature Access Policy

| Feature category                         | Free                     | Pro                    | Premium           |
| ---------------------------------------- | ------------------------ | ---------------------- | ----------------- |
| Class creation and joining               | Included                 | Included               | Included          |
| Class announcements and shared resources | Included                 | Included               | Included          |
| Class-rep management                     | Included                 | Included               | Included          |
| Basic notes and organization             | Included                 | Included               | Included          |
| Basic AI Tutor                           | Limited                  | Expanded               | Expanded          |
| Deep Thinking                            | Limited preview or trial | Included               | Included          |
| Guided Learning                          | Limited preview or trial | Included               | Included          |
| Summaries and flashcards                 | Limited                  | Expanded               | Higher allowances |
| Mock examinations                        | Limited                  | Expanded               | Expanded          |
| Essay Writer                             | Not included             | Not included initially | Included          |
| Study planning                           | Basic                    | AI-assisted            | Personalized      |
| Basic progress tracking                  | Included                 | Included               | Included          |
| Advanced learning analytics              | Not included             | Selected insights      | Included          |
| Podcast generation                       | Not included initially   | Limited                | Expanded          |
| Ads                                      | May be shown             | Removed                | Removed           |

### Implementation rules

1. Class participation and essential class-rep responsibilities must never require a subscription.
2. Free users must not lose access to content they previously created.
3. Paywalls should appear when a user requests a paid capability or reaches a clearly explained allowance.
4. Every limit must be communicated transparently.
5. Paid access must be enforced by trusted backend services, not only client-side UI.
6. Crisis intervention and essential safety-related support must remain accessible to everyone.

## 4. AI Usage and Cost Management

Fair-use model rather than literal unlimited access.

| Metric                            |      Initial target |
| --------------------------------- | ------------------: |
| Free-tier AI cost per active user |  Below KES 50/month |
| Pro AI cost per subscriber        | Below KES 125/month |
| Premium AI cost per subscriber    | Below KES 250/month |

## 5. Payment Infrastructure

- **Client:** RevenueCat SDK (react-native-purchases + react-native-purchases-ui)
- **Backend:** NestJS purchase verification + Google Play webhook handler
- **Database:** Supabase entitlements + usage counters tables with RLS
- **Cross-platform:** RevenueCat unifies Google Play, Apple IAP, and Stripe (web)

## 6. Implementation Roadmap

- Phase 1: Product and pricing decisions (COMPLETE)
- Phase 2: Subscription foundation (IN PROGRESS)
- Phase 3: Minimum viable monetization
- Phase 4: Paid pilot
- Phase 5: Optimization and growth

## 7. Success Metrics

| Metric                         | Purpose                           |
| ------------------------------ | --------------------------------- |
| Active users                   | Measure meaningful product usage  |
| Free-to-paid conversion        | Measure willingness to pay        |
| Monthly recurring revenue      | Track subscription growth         |
| Renewal and cancellation rates | Measure continuing value          |
| AI cost per subscriber         | Monitor unit economics            |
| Gross margin                   | Evaluate financial sustainability |
| Paywall-to-purchase conversion | Assess upgrade effectiveness      |
| Feature adoption by tier       | Identify what customers value     |
| Payment failure rate           | Detect checkout problems          |