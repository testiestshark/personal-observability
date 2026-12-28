# Personal Observability

A single-user record of one person's activity, health and work, gathered from the
providers that already hold it. The record is private; a filtered part of it is
**published** on the **public site**.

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
The food energy the owner logged in MyFitnessPal for a day: the phone's figure from the **Switch-over day**, and Garmin's before it.
_Avoid_: Consumed calories (the storage/Garmin word, not a UI label), intake, food calories

**Protein eaten**, **Carbohydrates eaten**, **Fat eaten**:
The grams of each in the food the owner logged in MyFitnessPal for a day, as delivered by the owner's phone.
_Avoid_: Carbs, intake

**Macros**:
**Protein eaten**, **Carbohydrates eaten** and **Fat eaten** together. Calories are not one of them.
_Avoid_: Macronutrients, nutrition (which includes **Calories eaten**)

**Active calories**:
Garmin's estimate of the energy spent on movement in a day, excluding resting metabolism.
_Avoid_: Exercise calories, calories burned

**Calories expended**:
Garmin's estimate of all energy spent in a day, including resting metabolism. Still growing until the day has ended and the watch has synced. Stored as `total_calories_kcal`.
_Avoid_: Total calories (the former UI label), calories burned, TDEE

**Calorie goal**:
The daily food-energy target the owner sets in MyFitnessPal, as it stood on that day. A goal change does not rewrite past days.
_Avoid_: Target, budget, net calorie goal

**Untracked food day**:
An ended **Local day**, on or after the **Switch-over day**, with no **Calories eaten** from the phone. Today is never one, because food may still be logged. A day stops being one if the phone delivers it later. A broken Shortcut looks the same as not logging, so a day the owner did log can be called untracked; that is accepted. Before the **Switch-over day** the older rule stands: an ended day on or after the **MFP link date** with no **Calories eaten**, while Garmin is known to be working for it, meaning a Garmin **Worker run** completed after the day ended, the day was itself fetched after it ended, and Garmin has other daily data for it.
_Avoid_: Zero calories, missing intake

**MFP link date**:
2026-09-28, the first day MyFitnessPal passed food to Garmin. Before it, no day has **Calories eaten**, and that is expected rather than a gap in logging. From then until the **Switch-over day**, a day with no **Calories eaten** is unknown: nothing was logged, or the link broke. The two cannot be told apart, and neither one means nothing was eaten.

**Switch-over day**:
The earliest **Local day** the owner's phone has delivered nutrition for. From it on, **Calories eaten** and **Macros** come from the phone only, and Garmin's calorie figure is ignored, even on a day the phone missed. Earlier days keep Garmin's figure and have no **Macros**. Until the phone has delivered, there is none. The **Calorie goal** comes from Garmin on both sides of it.
_Avoid_: Link date (that is the **MFP link date**), cut-over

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
The UTC calendar date GitHub buckets contributions by. GitHub does not honour sub-day windows, so counts cannot be re-bucketed into a **Local day**; a contribution made between midnight and 01:00 BST sits on the GitHub day before.
_Avoid_: Local day (for GitHub counts), London day

**Detail level**:
Per **GitHub account**, `full` or `counts_only`. A `counts_only` account stores nothing but per-type daily counts: no repository names, headlines or repository counts.
_Avoid_: Privacy mode, visibility

### Reading

**Book**:
One title on the owner's Goodreads shelves. Reading includes audiobooks, which are not told apart: a book is a book.
_Avoid_: Title (for the whole book), audiobook (as a separate thing)

**Currently reading**:
The books on the owner's Goodreads `currently-reading` shelf as of the last good **Worker run**. A book that leaves the shelf stops being one, whether or not it was finished. If it is then on no shelf, it stops only once two runs in a row have missed it. A finished book can be one again while it is being re-read.
_Avoid_: In progress, active

**Read-through**:
One reading of a **Book** from start to finish. A book read twice has two, each with its own **Finish date**. One that the sync recorded is undone if the book goes back to being read within 7 days, as a finish marked by mistake.
_Avoid_: Read (as a noun), re-read (for the record itself)

**Finish date**:
The **Local day** a **Read-through** ended: the day the book was first seen on the `read` shelf, or seen back on it after a re-read, or the date in a Goodreads export. It can be unknown, and is then said to be unknown, never guessed.
_Avoid_: Date read, completed date, date added

**Want to read**:
The books on the owner's Goodreads `to-read` shelf: not being read, and no promise that they will be. One finished before can be wanted again, and keeps its **Read-throughs**. One taken off every shelf goes once two runs in a row have missed it.
_Avoid_: To-read (outside the shelf's name), wishlist, backlog

### Sync

**Worker run**:
One completed scheduled pull of a source (Garmin, Hevy, GitHub or Goodreads) into the app. A run that finds nothing new still counts: it proves the pipeline is alive.
_Avoid_: Sync (alone, when the watch could be meant), update, refresh

**Failed run**:
A **Worker run** that could not fetch or store a dataset the source is the only route to, such as Garmin's daily summary or its activities, or a Hevy workout. It is failed even if it stored everything else. A workout stored without a readable **Set** field its totals need also fails the run, and so does a Hevy event the worker cannot use. Data that only decorates a record, such as splits or **Run weather**, is retried later and never fails a run.
_Avoid_: Partial run, partial success

**Device sync**:
The moment the owner's Garmin watch last synced to Garmin Connect, which is the only way Garmin has new data to hand over. It happens when the owner opens the Garmin app, not on a schedule, so an old one means "open the app", not "something is broken".
_Avoid_: Sync (alone), watch sync (ambiguous with **Worker run**)

**Stale**:
A source whose latest **Worker run** is older than its threshold, meaning something of ours has stopped. A quiet day is never stale, and an old **Device sync** is not stale: it only prompts a nudge to the owner.
_Avoid_: Out of date, outdated, offline

**Broken source**:
A source with no good **Worker run** for 24 hours, or that has never had one. The owner is sent a message about it. Not the same as **Stale**, which is a label in the app with a shorter threshold.
_Avoid_: Stale (for the message), down

**Missing Garmin field**:
Steps, resting heart rate, sleep or **Calories expended** when Garmin has stopped giving it while still giving other data from the watch: empty on 3 ended **Local days** in a row, after being there on most of the 14 before. It stays missing until a day has a value again. The owner is sent a message about it.
_Avoid_: Broken source (its **Worker runs** still succeed), gap

### Backup

**Irreplaceable data**:
The part of the private record that no **Worker run** can fetch again: weigh-ins, **Unpublished days**, **Calories eaten** and **Macros** delivered by the phone, and **Books** with their **Read-throughs**. It is what a backup holds. Everything else can be synced again from its source.
_Avoid_: Hand-entered data (nutrition and books are not), manual data

### Time

**Local day**:
The `Europe/London` calendar date a record counts towards, taken from when it started, never from when it was created or synced.

### Publishing

**Published**:
Allowed to leave the private app: a field or record that may appear on the **public site**. Anything not explicitly published is private.
_Avoid_: Public (alone, which also names the database schema), shared, visible

**Published view**:
A live, filtered window onto the private record, and the only thing the public site can read. It shows published fields of the owner's records, minus **Unpublished days** (which never affect reading), as they stand now: there is no deliberate delay.
_Avoid_: Snapshot, copy, export, public data

**Public site**:
The pages anyone can open without signing in. They carry the **Site name**, as the private pages do.
_Avoid_: Public profile, front end (for the whole app)

**Site name**:
"Rhys Frampton", the owner's name. It is what every page title, the home-screen app and the icon carry. "Personal Observability" names the project and its repository, never the site.
_Avoid_: Personal Observability (for anything a visitor or the owner's phone shows), Observability (as an app label)

**Unpublished day**:
A **Local day** the owner has hidden from the public site. Everything that counts towards it is withheld from the published views, including the GitHub day with the same date, while the private record keeps it. It can be republished. Reading is the one exception: an Unpublished day never affects it, so a book finished on that day still shows.
_Avoid_: Deleted day, hidden data
