# Building the nutrition Shortcut on the iPhone

**Status: built and running on the owner's iPhone, on iOS 27.2.1, since 2026-12-27 (#242).
The guide was corrected afterwards where it had caused trouble. See
[What was proven](#what-was-proven).**

The Shortcut runs when you close MyFitnessPal. It reads your calories, protein, carbohydrates
and fat from Apple Health and sends the last 3 days to the site. It says nothing when it
works and shows a notification when it does not.

Allow about 45 minutes. Do the parts in order: each ends with a check, and the automation
comes last.

**Before you start** you need:

- the way in working on the live site: [NUTRITION.md, Owner steps on hosted](NUTRITION.md#owner-steps-on-hosted)
- the site's address, exactly as Safari shows it once the page has loaded. An address that
  forwards to another one can lose the token on the way.
- this page open on the phone, so that you can copy text from it

**Turn off curly quotes while you build:** iPhone _Settings → General → Keyboard → Smart
Punctuation_. Otherwise the keyboard types `“ ”` in place of `"`, and the site cannot read it.

## 1. Link MyFitnessPal to Apple Health

1. In MyFitnessPal, tap **More** (or your profile picture), then **Settings → Sharing &
   Privacy → HealthKit Sharing**.
2. Turn on every nutrition category, at least Dietary Energy, Protein, Carbohydrates and
   Total Fat, and allow it.
3. If MyFitnessPal was linked before, it does not show those switches again. They are in
   iPhone _Settings → Health → Data Access & Devices → MyFitnessPal_.
4. Log some food, or change an entry. Only food logged after linking reaches Health.

**Check:** in the Health app, search for **Protein** and open it. Today's figure matches
MyFitnessPal. Leave the MyFitnessPal link to Garmin on as well: the Calorie goal still comes
that way.

## 2. Build the Shortcut

In the Shortcuts app, open **Shortcuts** (or **Library**), tap **+**, and name the new one
**Send nutrition**. To add an action, search for its name at the bottom of the screen. Hold
and drag an action to move it.

To put a **variable** in a box, tap the box and pick it from the bar above the keyboard. If it
is not there, choose **Select Variable** and tap the action it comes from. Below, `[square
brackets]` mean a variable, never typed text, except in the `{"days":[ ]}` text of 2c.

**Check every variable that Shortcuts fills in for you.** A new action often takes the result
of the action above it, which can be the wrong one, and nothing warns you. Two results can also
share a name, such as Combined Text. **Select Variable** shows which action each one belongs to.
If you delete an action, every variable that came from it is lost: pick it again wherever it
was used. The **Set Variable** actions below give the important results a name of their own.

### 2a. Read the four totals

Add these four actions:

1. **Find Health Samples**. Tap the arrow to show everything, and set:
   - Type is **Dietary Energy** (some versions say Dietary Calories)
   - Start Date **is in the last 14 days**
   - **Add Filter**: Source **is MyFitnessPal**
   - Unit **kcal**. Check this one: kJ would be stored as a number four times too big
   - Group by **Day**, which adds the day's meals together
   - Fill Missing **off**, and Limit **off**
2. **Repeat with Each**, on the **Health Samples** from action 1.
3. **Text**, dragged _inside_ the repeat, above **End Repeat**. Paste this:

   ```text
   DATE,"calories_kcal":VALUE
   ```

   Replace `DATE` with the variable **Repeat Item**, then tap it and choose **Start Date**,
   Date Format **Custom**, and the format `yyyy-MM-dd`. Replace `VALUE` with a second **Repeat
   Item**, tap it and choose **Value**. Leave no spaces.

4. **Add to Variable**, _below_ End Repeat. Add **Repeat Results** to a variable named
   `Lines`.

Now add the same four actions three more times. Each time, make sure that Repeat with Each uses
the Health Samples just above it, and that Add to Variable uses the Repeat Results just above it.

| Type          | Unit | Text                           |
| ------------- | ---- | ------------------------------ |
| Protein       | g    | `DATE,"protein_g":VALUE`       |
| Carbohydrates | g    | `DATE,"carbohydrates_g":VALUE` |
| Total Fat     | g    | `DATE,"fat_g":VALUE`           |

Fat is listed under T, as **Total Fat**. Add the actions fresh: a duplicated block can keep
pointing at the first one's data.

Then add, once:

1. **Combine Text**: combine `Lines` with **New Lines**.
2. **Set Variable**, directly below it: set `AllLines` to that `[Combined Text]`. If it says
   **Input**, tap that and pick the Combined Text with **Select Variable**.

**Check:** add **Show Result** with `[AllLines]` at the end for now, tap ▶, and allow
Shortcuts to read each type when asked. You see a list like
this, with one line for each day and type, and your own numbers:

```text
2026-01-30,"calories_kcal":1890.5
2026-01-31,"calories_kcal":2000.25
2026-01-30,"protein_g":120.4
```

Compare it with MyFitnessPal, then delete the Show Result.

It searches 14 days, not 3, on purpose: a Health search that finds nothing stops the whole
Shortcut with "No Samples Found". The next part picks out the 3 days.

### 2b. Pick out the last 3 days

Add **Repeat** and set it to **3 times**. Put all of these inside it, in this order:

1. **Calculate**: `[Repeat Index]` **−** `1`. This gives 0, 1 and 2 days ago. Clear whatever
   is filled in first, and pick Repeat Index under **Repeat 3 times** with **Select Variable**.
   If the text from 2a is left there, it is read as the year, and the dates come out years ago.
2. **Adjust Date**: **Subtract** `[Calculation Result]` **days** from **Current Date**.
3. **Format Date**: `[Adjusted Date]`, Date Format **Custom**, `yyyy-MM-dd`.
4. **Set Variable**: set `ThisDay` to `[Formatted Date]`.
5. **Match Text**: match the pattern below in `[AllLines]`. Replace `DATE` with
   `[Formatted Date]`. It finds that day's lines and drops the date from each.

   ```text
   (?<=DATE).*
   ```

6. **If** `[Matches]` **has any value**. Delete the **Otherwise** part, or leave it empty. Put
   these two inside the If:
   1. **Combine Text**: `[Matches]` with **Custom**, and leave the custom box empty.
   2. **Text**: paste this, then replace `DATE` with `[ThisDay]` and `VALUES` with the
      Combined Text _just above_, not the one from 2a:

      ```text
      {"day":"DATE"VALUES}
      ```

That Text must be the last action inside the repeat. The repeat then keeps one result for each
day by itself. Do not collect the days with Add to Variable here: on the phone that gave today,
then today and yesterday, then all three, six entries in all.

Below the last **End Repeat**, and not indented, add **Set Variable**: set `FinalDays` to
`[Repeat Results]`.

A day with nothing in Health has no lines, so the If leaves it out.

**Check:** add **Show Result** with `[FinalDays]` at the end for now, and tap ▶. You see one line
for each day with food logged, newest first, each starting with its date:

```text
{"day":"2026-01-31","calories_kcal":2000.25,"protein_g":150,"carbohydrates_g":200,"fat_g":60.1}
```

Delete the Show Result. If the lines are wrong or nothing appears, put a Show Result after one
action at a time and tap ▶:

| Show Result with       | You should see                             | If not                                                                                 |
| ---------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `[AllLines]`           | Every line from 2a                         | Set Variable is still set to Input, or sits above Combine Text                         |
| `[Calculation Result]` | 0, 1, 2                                    | Calculate is not using Repeat Index                                                    |
| `[ThisDay]`            | Today, then the two days before            | Adjust Date is not using the Calculation Result, or Format Date not the Adjusted Date  |
| `[Matches]`            | Four pieces a day, like `,"protein_g":150` | The pattern is mistyped, has lost its Formatted Date, or is not searching `[AllLines]` |

### 2c. Make the request text

Below **Set Variable** `FinalDays`, add **If** `[FinalDays]` **has any value** and delete its
**Otherwise**, or leave it empty. Everything from here to the end of the build goes inside this If, so nothing is
sent when there is nothing to send. Add:

1. **Combine Text**: `[FinalDays]` with **Custom**, and a single comma `,` in the custom box.
2. **Text**: paste this, and replace `DAYS` with the Combined Text just above:

   ```text
   {"days":[DAYS]}
   ```

**Check:** put **Show Result** with that Text after it for now, and tap ▶. You see your own
figures in exactly this shape, though on one line, with no blank values and no curly quotes:

```json
{
  "days": [
    {
      "day": "2026-01-31",
      "calories_kcal": 2000.25,
      "protein_g": 150,
      "carbohydrates_g": 200,
      "fat_g": 60.1
    }
  ]
}
```

Compare today with MyFitnessPal, then delete the Show Result. Nothing has been sent yet.

### 2d. Send it

You need the token now. On the computer, run `bun run nutrition:token --live` in your own
terminal, not through an agent. It is shown once. Move it to the phone with your password
manager, not by email or chat.

Still inside the If, add **Get Contents of URL**, show its options, and set:

| Setting      | Value                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------- |
| URL          | `https://<your site>/api/nutrition`                                                          |
| Method       | **POST**                                                                                     |
| Headers      | One: key `Authorization`, value `Bearer <token>`. One space after Bearer, none after the key |
| Request Body | **File**, and as the file the Text from 2c                                                   |

This Headers box is the only place the token goes. **Never share this Shortcut or copy an
iCloud link to it: the token goes with it.**

Choose **File** even though the text is JSON. The JSON choice makes you build the list of days
field by field, and Shortcuts handles lists inside it badly. The site reads the text either way.

The whole request is then:

```http
POST /api/nutrition
Authorization: Bearer <token>

{"days":[{"day":"2026-01-31","calories_kcal":2000.25,"protein_g":150,"carbohydrates_g":200,"fat_g":60.1}]}
```

The site rounds to whole numbers. The rules and answers are in
[NUTRITION.md](NUTRITION.md#the-request).

### 2e. Speak up only on failure

Still inside the same If, after Get Contents of URL:

1. **Get Dictionary Value**: the **Value** for `stored` in `[Contents of URL]`.
2. **If** that Dictionary Value **does not have any value**. Delete its **Otherwise**, or leave it
   empty, and put these inside:
   1. **Get Dictionary Value**: the **Value** for `error` in `[Contents of URL]`. Pick the
      Contents of URL again, not the Dictionary Value.
   2. **Show Notification**: `Nutrition not sent:` followed by that second Dictionary Value.

It looks for `stored`, which only a success has, so an answer it does not understand counts as
a failure.

Check that every block is closed in the right place:

```text
4 × ( Find Health Samples, Repeat with Each [ Text ], Add to Variable Lines )
Combine Text, Set Variable AllLines
Repeat 3 times
    Calculate, Adjust Date, Format Date, Set Variable ThisDay, Match Text
    If Matches has any value
        Combine Text, Text
Set Variable FinalDays
If FinalDays has any value
    Combine Text, Text, Get Contents of URL, Get Dictionary Value stored
    If Dictionary Value does not have any value
        Get Dictionary Value error, Show Notification
```

## 3. Test it by hand

Do this before making the automation. It also answers the permission questions, which could
otherwise stop a run that nobody is watching.

1. Add **Show Result** with `[Contents of URL]` just after Get Contents of URL.
2. Tap ▶. When asked to connect to your site, choose **Always Allow**.
3. You see `{"ok":true,"stored":3}`. The number is how many days were sent, so it is lower if
   you logged nothing on one of them.
4. In the Headers, change one letter of the token and tap ▶. You get the notification
   **Nutrition not sent: The token is wrong. It may have been replaced by a newer one.** This
   proves that failures reach you.
5. Put the right token back, tap ▶, and see `stored` again.
6. Delete the Show Result and tap ▶ once more. Nothing appears. That is success.

Send only real figures to the live site. The earliest day it receives is the first day
it trusts the phone over Garmin (#239).

## 4. Make the automation

### On iOS 26

1. In Shortcuts, tap **Automation** at the bottom, then **+**.
2. Choose **App**. For the app, choose **MyFitnessPal**.
3. Untick **Is Opened** and tick **Is Closed**.
4. On the _same_ page, choose **Run Immediately**, not Run After Confirmation. Leave **Notify
   When Run** off. Scroll down if you cannot see them: this settings page is easy to miss.
5. Tap **Next**, at the top right. Nothing is saved until you do.
6. On the page that follows, tap **Send nutrition** in your own shortcuts. **Do not tap New
   Blank Automation**: it attaches a new, empty shortcut that runs and does nothing.
7. Tap **Done** if it is offered.

Open the automation again. It shows MyFitnessPal, Is Closed, Run Immediately, and **Send
nutrition**. If it shows an empty shortcut, delete the automation and start again.

### On iOS 27

Apple moved automations into the shortcut itself:

1. Open **Send nutrition**, tap **Edit**, then **Automation**, and choose **App**.
2. Choose **MyFitnessPal** and **Is Closed**.
3. Tap the arrow beside the trigger. Turn **Automation** on, which makes it run without asking,
   and **Notify** off. If there is a choice between running immediately and after confirmation,
   choose immediately.

### Check it

Today shows the figures, and Sources when they were last received. To see the answer itself, put
**Show Notification** with `[Contents of URL]` just after Get Contents of URL. Then:

1. Open MyFitnessPal, change something you logged, and swipe up to the Home Screen.
2. A notification shows `stored`, with no tap from you.
3. Delete that Show Notification, and turn Smart Punctuation back on if you want it.

Leave the app by swiping to the Home Screen or to another app. Locking the phone with
MyFitnessPal open may not start the run, and Health cannot be read while the phone is locked.
The next close makes up for it, because every run sends 3 days.

## What a notification means

"Nutrition not sent" is followed by the site's own words:

| It says                                                                       | What it means                                                                                                                       | What to do                                                                                          |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| The token is wrong…                                                           | It was mistyped, or a newer one was made                                                                                            | [Replace the token](#replacing-the-token)                                                           |
| No token was sent.                                                            | The header is missing, or the word `Bearer` is                                                                                      | Check the header in 2d                                                                              |
| The request is not JSON with a list of days.                                  | The text is broken: curly quotes, a missing bracket, a blank value or one with its unit, or a decimal comma from the phone's region | Show the text as in 2c and compare it                                                               |
| fat_g for 2026-01-31 is missing or is not a number.                           | Health has calories for that day but none of that nutrient, or the name is misspelt in 2a                                           | If the name is right, log the day's other food and close the app again. If it lasts, open an issue  |
| … is not between 0 and …                                                      | A figure is too large to be a real day                                                                                              | Correct the entry in MyFitnessPal, and check the units in 2a                                        |
| … is not a date written as YYYY-MM-DD.                                        | The dates in 2a and 2b share the same wrong format                                                                                  | Set both to `yyyy-MM-dd`                                                                            |
| … is more than 7 days old, or is in the future.                               | The phone's date is wrong, or step 1 or 2 of 2b is                                                                                  | Check both                                                                                          |
| … was sent twice.                                                             | The three dates in 2b are not different                                                                                             | Check that 2b subtracts the Calculation Result                                                      |
| No days were sent, Too many days were sent, or Each day must be a dictionary. | The brackets or the repeat count are wrong                                                                                          | Check 2c, and that 2b repeats 3 times                                                               |
| The site had a problem…                                                       | The database could not be reached, or the migration is not applied                                                                  | Close MyFitnessPal again later. If it lasts, see [NUTRITION.md](NUTRITION.md#owner-steps-on-hosted) |
| Nothing after the colon, or an iOS error about a dictionary                   | Something other than the endpoint answered                                                                                          | Check the address in 2d, and that the site opens in Safari                                          |

One refused day stops the whole request, and nothing from it is stored.

Shortcuts can also fail before it reaches the site. The message then comes from iOS and does
not start with "Nutrition not sent". How it looks during an automation has not been tested, so
run the Shortcut by hand to see the full error:

- **No Samples Found:** Health has none of that type from MyFitnessPal in the last 14 days.
  Check the link in part 1, and that Shortcuts may read all four types in iPhone _Settings →
  Health → Data Access & Devices → Shortcuts_. After 14 days without logging, it is expected.
- **A connection error:** the phone was offline. The next close sends the same days.

**No notification does not prove that anything was sent.** Nothing tells you when:

- the automation is off or never starts
- there is no food in the last 3 days, so there is nothing to send
- the date formats in 2a and 2b differ, so no day is ever found. Both must be `yyyy-MM-dd`.

To find out, add **Show Result** with `[Contents of URL]` just after Get Contents of URL, and tap ▶
on a day with food logged. If no result appears, nothing was sent.

## Replacing the token

Do this if the token may have leaked, or if you lost it:

1. On the computer, run `bun run nutrition:token --live` in your own terminal. The old token
   stops working at once.
2. On the phone, open **Send nutrition** for editing and find **Get Contents of URL**.
3. In Headers, replace everything after `Bearer ` with the new token. Keep the one space.
4. Add **Show Result** with `[Contents of URL]` just after it and tap ▶, on a day with food
   logged. You see `stored`. Then delete the Show Result.

The automation needs no change, because it runs the same Shortcut. Runs between steps 1 and 3
fail with "The token is wrong", and the next good run sends those days again.

## What was proven

On the owner's iPhone, on iOS 27.2.1, on 2026-12-27, with the finished Shortcut (#242):

- **Closing MyFitnessPal sends the last 3 days** to the live site with no tap, and the database
  received them within seconds.
- **A good run is silent**, and a wrong token gives the "Nutrition not sent" notification.

Earlier the same day, before anything was built (#25):

- **The automation runs with no tap** when MyFitnessPal is closed, and it read MyFitnessPal's
  protein figure from Health.
- **Deletions reach Health.** Food deleted in MyFitnessPal went from Health too, so the next
  run corrects the total.
- **Meal names cannot be read by a Shortcut.** Health stores them, but Shortcuts does not offer
  them, so only daily totals are sent.

One known limit: if you delete _all_ of a day's food, that day has nothing in Health and is not
sent, so the site keeps the old total.

## Sources

The build was followed on the owner's phone on iOS 27.2.1. The iOS 26 steps and the background
are from these pages, read on 2026-12-27:

- Apple: [create an automation on iOS 26](https://support.apple.com/guide/shortcuts/apdfbdbd7123/9.0/ios/26),
  [add automations on iOS 27](https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios),
  [Get Contents of URL](https://support.apple.com/guide/shortcuts/request-your-first-api-apd58d46713f/ios)
- MyFitnessPal: [Apple Health connection and syncing](https://support.myfitnesspal.com/hc/en-us/articles/360032271092-Apple-Health-connection-and-syncing),
  seen only as a search summary because the page refuses automated reading
- "No Samples Found" stops a Shortcut: [Health to Grok](https://angel-baez.com/blog/health-to-grok/)
  and [habit-rings](https://github.com/naveendas96/habit-rings/pull/14), which also reads food by
  day in the way used here
- iOS 26 and 27 automation screens: [Calpaper](https://calpaper.app/guides/shortcuts-automation-not-running/)
- Find Health Samples settings: [Matthew Cassinelli](https://matthewcassinelli.com/actions/find-health-samples/)
