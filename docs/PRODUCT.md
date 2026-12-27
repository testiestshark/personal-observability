# Product

Personal Observability is a private, mobile-first web application for one person to collect and analyse their own life data.

## Purpose

A single-user dashboard that brings together data that's normally scattered across separate apps, so patterns across health, work, and mood become visible in one place. It is not a multi-user product. A filtered part of the record is published on a read-only public site; everything else stays private (see [ADR 0002](adr/0002-public-site-reads-owner-run-views.md)).

## Data domains

- GitHub activity, across two accounts
- Garmin fitness activities, daily health, sleep, resting heart rate, and VO2 max
- Hevy strength workouts and set-level exercise history
- Reading, from Goodreads shelves
- Weight (implemented locally)
- Computer activity
- Manually recorded iPhone Screen Time
- Mood, energy, focus, stress, and meaning
- Journal entries and daily reflections
- Weekly personal reviews

## Current stage

The application shell and authentication are implemented. Weight is wired
end-to-end, and Garmin health/activity sync is operational against the hosted data;
cloud scheduling is ready for Railway account setup. See [ROADMAP.md](ROADMAP.md)
for the exact status.

## Explicit non-goals (for now)

- No OAuth integrations
- No AI features
- No payments
- No social features, and no public pages beyond the read-only public site
- No unnecessary dependencies

These are current-stage constraints, not permanent restrictions — revisit them as the roadmap progresses.
