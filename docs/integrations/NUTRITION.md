# Nutrition from the phone

**Status: live since 2026-12-27. The way in is built (#238), and the owner's phone sends to it
with the Shortcut in [NUTRITION_SHORTCUT.md](NUTRITION_SHORTCUT.md) (#242). Today
and Sources read the rows (#239); the public site does not yet (#240).**

```text
MyFitnessPal -> Apple Health -> iPhone Shortcut -> POST /api/nutrition -> receive_nutrition() -> daily_nutrition
```

Why this route was chosen is in [MYFITNESSPAL.md](MYFITNESSPAL.md) and #25. Why it needs no
signed-in user, and what a leaked token can do, is in
[ADR 0003](../adr/0003-phone-writes-nutrition-with-a-token.md).

## The request

`POST /api/nutrition` with the header `Authorization: Bearer <token>` and this JSON:

```json
{
  "days": [
    {
      "day": "2026-01-31",
      "calories_kcal": 2000,
      "protein_g": 150,
      "carbohydrates_g": 200,
      "fat_g": 60
    }
  ]
}
```

- All four values are needed, as numbers and not as text. They are rounded to whole numbers.
- Each day sent replaces what is stored for that day. A day not sent is never changed.
- One bad day refuses the whole request, and nothing is stored.

## The answer

Always JSON. `ok` says whether it worked, and `error` why not, in words fit for a notification.

| Status | Body                                                  | When                                                                                                                           |
| ------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 200    | `{"ok": true, "stored": 1}`                           | Every day was stored                                                                                                           |
| 401    | `{"ok": false, "error": "The token is wrong. ..."}`   | The token is wrong or replaced. A missing one says so                                                                          |
| 400    | `{"ok": false, "error": "2026-01-31 is ..."}`         | The body is not JSON, no days or more than 10, a day more than 7 days old, in the future or sent twice, or a value not allowed |
| 503    | `{"ok": false, "error": "The site had a problem..."}` | The database could not be reached or had an error, as it does before the migration is applied                                  |

The largest values let in are 15,000 kcal, 1,000 g of protein, 2,000 g of carbohydrates and
1,000 g of fat. An empty list of days is refused, so the Shortcut should not send one.

`daily_nutrition.received_at` holds when each day was last sent. The latest of them is when
nutrition was last received.

## Making a token

```powershell
bun run nutrition:token          # for the local database
bun run nutrition:token --live   # for hosted
```

It prints a new token once and stores only its hash. The old token stops working at once, so
put the new one in the Shortcut straight away
([how](NUTRITION_SHORTCUT.md#replacing-the-token)). Run it yourself in a terminal, not through an
agent, whose transcript would keep the token. It needs a published owner to be set, and
`--live` needs the Supabase CLI signed in to the right account
([ARCHITECTURE.md](../ARCHITECTURE.md#the-public-sites-read-path)).

## Trying it

```powershell
$body = @{ days = @(@{ day = (Get-Date -Format yyyy-MM-dd); calories_kcal = 2000; protein_g = 150; carbohydrates_g = 200; fat_g = 60 }) } | ConvertTo-Json -Depth 3
Invoke-RestMethod http://localhost:8080/api/nutrition -Method Post -Body $body -ContentType application/json -Headers @{ Authorization = "Bearer <token>" }
```

## Owner steps on hosted

1. Review and apply the migration: `bunx supabase db push --dry-run`, then
   `bunx supabase db push`.
2. Run `scripts/verify-nutrition.sql`, `scripts/verify-table-privileges.sql` and
   `scripts/verify-published-views.sql` against hosted, as described in
   [ARCHITECTURE.md](../ARCHITECTURE.md#roles-and-ownership-policy).
3. Make a token with `bun run nutrition:token --live`. Until then every request is refused.
