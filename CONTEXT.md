# Personal Observability

A private, single-user record of one person's activity, health and work, gathered
from the providers that already hold it.

## Language

### Training

**Fitness activity**:
One recorded training session from any source, such as a run or a workout.
_Avoid_: Session, exercise (for the whole session)

**Run**:
A running fitness activity, recorded by Garmin.

**Run weather**:
The conditions during an outdoor foot activity, averaged over its duration, from Open-Meteo's record of what the weather actually was for the area the activity took place in. It is an area reading, not a measurement at the runner's position, and never a forecast. An indoor activity has none, and a recent activity has none yet.
_Avoid_: Forecast, conditions (for the stored values)

**Workout**:
A strength-training fitness activity, recorded in Hevy. Strength training is only ever recorded in Hevy.
_Avoid_: Using "workout" for a Garmin run or other non-Hevy activity

**Exercise**:
One movement performed within a workout, such as "Bench Press (Barbell)", identified by its position in the workout.
_Avoid_: Lift, movement

**Set**:
One performance of an exercise: its weight, reps and type, identified by its position within that exercise.

**Superset**:
Two or more consecutive exercises in a workout that share a Hevy `superset_id`. Lettered A, B, C in the order they appear, not by id. The same id either side of another exercise is two supersets, and a lone exercise carrying an id is not one.

### Energy

**Calories eaten**:
The food energy the owner logged in MyFitnessPal for a day, as passed on by Garmin.
_Avoid_: Consumed calories (the storage/Garmin word, not a UI label), intake, food calories

**Active calories**:
Garmin's estimate of the energy spent on movement in a day, excluding resting metabolism.
_Avoid_: Exercise calories, calories burned

**Calories expended**:
Garmin's estimate of all energy spent in a day, including resting metabolism. Still growing until the day has ended and the watch has synced. Stored as `total_calories_kcal`.
_Avoid_: Total calories (the former UI label), calories burned, TDEE

**Calorie goal**:
The daily food-energy target the owner sets in MyFitnessPal, as it stood on that day. A goal change does not rewrite past days.
_Avoid_: Target, budget, net calorie goal

**MFP link date**:
2026-09-28, the first day MyFitnessPal passed food to Garmin. Before it, no day has **Calories eaten**, and that is expected rather than a gap in logging. After it, a day with no **Calories eaten** is unknown: nothing was logged, or the link broke. The two cannot be told apart, and neither one means nothing was eaten.

### GitHub

**GitHub account**:
One GitHub user the app reads activity for. The owner has two, kept apart everywhere they appear. Each has an owner-chosen label and a **detail level**.
_Avoid_: Connection, installation (the superseded GitHub App wording)

**Contribution**:
One piece of GitHub activity on a **GitHub day**, of one of four types: commit, pull request opened, pull request review, issue opened. Totals are always called "contributions", never "commits".
_Avoid_: Commit (for a total), event, push

**Unsplit contribution**:
A contribution the account's token cannot see into, so it is counted but not typed. For a full-detail account a non-zero count means the token is missing repositories. For the counts-only account it means the token has lost its `read:user` scope, because only that scope lets GitHub split private work by type.

**GitHub day**:
The UTC calendar date GitHub buckets contributions by. GitHub does not honour sub-day windows, so counts cannot be re-bucketed into a **Local day**; a late-evening BST contribution can sit on the next GitHub day.
_Avoid_: Local day (for GitHub counts), London day

**Detail level**:
Per **GitHub account**, `full` or `counts_only`. A `counts_only` account stores nothing but per-type daily counts: no repository names, headlines or repository counts.
_Avoid_: Privacy mode, visibility

### Sync

**Worker run**:
One completed scheduled pull of a source (Garmin, Hevy or GitHub) into the app. A run that finds nothing new still counts: it proves the pipeline is alive.
_Avoid_: Sync (alone, when the watch could be meant), update, refresh

**Failed run**:
A **Worker run** that could not fetch or store a dataset the source is the only route to, such as Garmin's daily summary or its activities, or a Hevy workout. It is failed even if it stored everything else. Data that only decorates a record, such as splits or **Run weather**, is retried later and never fails a run.
_Avoid_: Partial run, partial success

**Device sync**:
The moment the owner's Garmin watch last synced to Garmin Connect, which is the only way Garmin has new data to hand over. It happens when the owner opens the Garmin app, not on a schedule, so an old one means "open the app", not "something is broken".
_Avoid_: Sync (alone), watch sync (ambiguous with **Worker run**)

**Stale**:
A source whose latest **Worker run** is older than its threshold, meaning something of ours has stopped. A quiet day is never stale, and an old **Device sync** is not stale: it only prompts a nudge to the owner.
_Avoid_: Out of date, outdated, offline

### Time

**Local day**:
The `Europe/London` calendar date a record counts towards, taken from when it started, never from when it was created or synced.
