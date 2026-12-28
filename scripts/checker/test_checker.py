import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import date, datetime, timedelta, timezone
from email.message import Message
from http.client import InvalidURL
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit

import checker
from checker import (
    Backup,
    BackupFolder,
    Check,
    CheckerError,
    Problem,
    StateFile,
    backup_check,
    broken_sources,
    expiring_tokens,
    missing_fields,
    run,
)

# Invented secrets, which no output may contain.
TOPIC = "invented-topic-4f9a1c"
PING_URL = "https://ping.example.com/invented-ping-77aa"
PASSWORD = "invented-password-31"

# Winter, so London time is UTC.
MORNING = datetime(2026, 12, 28, 8, 2, tzinfo=timezone.utc)
HOUR = timedelta(hours=1)
DAY = timedelta(days=1)
MESSAGE = "-----BEGIN PGP MESSAGE-----\n\ninvented+ciphertext\n=abcd\n-----END PGP MESSAGE-----\n"


def counts(**rows):
    """Row counts as the database gives them, with some of every table."""
    return {
        "weight_entries": 100,
        "unpublished_days": 2,
        "daily_nutrition": 30,
        "books": 40,
        "read_throughs": 20,
        **rows,
    }


def runs(now=MORNING, **ages):
    """Rows of sync_runs. Every source ran an hour before `now` unless given another age."""
    ages = {"garmin": HOUR, "hevy": HOUR, "github": HOUR, "goodreads": HOUR, **ages}
    return [
        {"source": source, "last_succeeded_at": (now - age).isoformat()}
        for source, age in ages.items()
        if age is not None
    ]


class BrokenSourcesTests(unittest.TestCase):
    def test_a_source_is_broken_from_exactly_24_hours_without_a_good_run(self) -> None:
        just_under = DAY - timedelta(seconds=1)
        self.assertEqual(broken_sources(runs(garmin=just_under), MORNING), [])
        self.assertEqual(
            broken_sources(runs(garmin=DAY), MORNING),
            [Problem("garmin", "Garmin", "no good worker run for 24 hours")],
        )

    def test_says_how_long_it_has_been(self) -> None:
        for age, expected in (
            (timedelta(hours=47, minutes=59), "47 hours"),
            (timedelta(hours=48), "2 days"),
            (timedelta(days=9, hours=23), "9 days"),
        ):
            with self.subTest(age=age):
                [problem] = broken_sources(runs(hevy=age), MORNING)
                self.assertEqual(problem.detail, f"no good worker run for {expected}")

    def test_a_source_that_has_never_had_a_good_run_is_broken(self) -> None:
        self.assertEqual(
            broken_sources(runs(goodreads=None), MORNING),
            [Problem("goodreads", "Goodreads", "no good worker run yet")],
        )

    def test_watches_all_four_sources_and_no_other(self) -> None:
        names = [problem.name for problem in broken_sources([], MORNING)]
        self.assertEqual(names, ["Garmin", "Hevy", "GitHub", "Goodreads"])
        self.assertEqual(broken_sources(runs(unknown=9 * DAY), MORNING), [])

    def test_a_clock_change_does_not_alter_the_24_hours(self) -> None:
        # 08:30 BST the day before the clocks go back is 24.5 hours before 08:00 GMT.
        now = datetime(2027, 10, 31, 8, 0, tzinfo=checker.LONDON)
        rows = runs(now)
        rows[0]["last_succeeded_at"] = "2027-10-30T08:30:00+01:00"
        self.assertEqual([p.id for p in broken_sources(rows, now)], ["garmin"])


TODAY = date(2026, 12, 28)
MEASURED = {
    "steps": 9000,
    "resting_heart_rate_bpm": 50,
    "total_sleep_seconds": 27000,
    "total_calories_kcal": 2500,
    "active_calories_kcal": 600,
}


def garmin_days(empty=None, length=40):
    """Rows of daily_health_metrics by how many days ago, with the fields in `empty` null.

    `empty` maps a field to the days ago on which it has no value. Today is 0.
    """
    rows = {
        ago: {"day": (TODAY - ago * DAY).isoformat(), **MEASURED} for ago in range(length)
    }
    for field, days in (empty or {}).items():
        for ago in days:
            rows[ago][field] = None
    return rows


def missing(rows, now=MORNING):
    return missing_fields(list(rows.values()), now)


class MissingFieldsTests(unittest.TestCase):
    def test_a_watched_field_is_missing_after_3_empty_ended_days(self) -> None:
        for field, name in (
            ("steps", "Garmin steps"),
            ("resting_heart_rate_bpm", "Garmin resting heart rate"),
            ("total_sleep_seconds", "Garmin sleep"),
            ("total_calories_kcal", "Garmin calories expended"),
        ):
            with self.subTest(field=field):
                self.assertEqual(missing(garmin_days({field: [1, 2]})), [])
                self.assertEqual(
                    missing(garmin_days({field: [1, 2, 3]})),
                    [Problem(field, name, "no value for 3 days")],
                )

    def test_a_value_on_any_of_the_3_days_means_it_is_not_missing(self) -> None:
        for present in (1, 2, 3):
            with self.subTest(present=present):
                empty = {1, 2, 3, 4} - {present}
                self.assertEqual(missing(garmin_days({"steps": empty})), [])

    def test_today_never_counts(self) -> None:
        # Neither as a third empty day, nor as the day the value came back.
        self.assertEqual(missing(garmin_days({"steps": [0, 1, 2]})), [])
        self.assertEqual(len(missing(garmin_days({"steps": [1, 2, 3]}))), 1)

    def test_today_is_the_london_day(self) -> None:
        # 23:30 UTC on 27 June is already 28 June in London, so the 27th has ended.
        rows = [
            {"day": f"2026-06-{day:02}", **MEASURED, "steps": None if day >= 25 else 1}
            for day in range(1, 28)
        ]
        before_midnight = datetime(2026, 6, 27, 22, 30, tzinfo=timezone.utc)
        self.assertEqual(missing_fields(rows, before_midnight), [])
        self.assertEqual(len(missing_fields(rows, before_midnight + HOUR)), 1)

    def test_it_must_have_been_present_on_most_of_the_14_days_before(self) -> None:
        # Days 4 to 17 are the 14. Day 18 and before are not looked at.
        for empty_before, expected in ((6, 1), (7, 0)):
            with self.subTest(empty_before=empty_before):
                empty = [1, 2, 3, *range(17, 17 - empty_before, -1)]
                self.assertEqual(len(missing(garmin_days({"steps": empty}))), expected)
        self.assertEqual(len(missing(garmin_days({"steps": [1, 2, 3, *range(18, 40)]}))), 1)

    def test_days_with_no_row_are_not_days_it_was_present(self) -> None:
        self.assertEqual(len(missing(garmin_days({"steps": [1, 2, 3]}, length=12))), 1)
        self.assertEqual(missing(garmin_days({"steps": [1, 2, 3]}, length=11)), [])

    def test_a_watch_that_has_not_synced_is_not_a_missing_field(self) -> None:
        rows = garmin_days()
        for ago in (1, 2, 3):
            del rows[ago]
        self.assertEqual(missing(rows), [])

        # Every one of the 3 days needs other data, not just some of them.
        rows = garmin_days({"steps": [1, 2, 3]})
        del rows[2]
        self.assertEqual(missing(rows), [])

    def test_food_vo2_max_and_a_resting_estimate_do_not_show_the_watch_synced(self) -> None:
        rows = garmin_days({field: [1, 2, 3] for field in checker.WORN_FIELDS})
        for ago in (1, 2, 3):
            rows[ago] |= {"consumed_calories_kcal": 2000, "calorie_goal_kcal": 2400, "vo2_max": 50}
        self.assertEqual(missing(rows), [])

    def test_a_field_off_the_list_is_never_missing(self) -> None:
        rows = garmin_days({"active_calories_kcal": [1, 2, 3]})
        for ago, row in rows.items():
            row["vo2_max"] = None if ago < 4 else 50
        self.assertEqual(missing(rows), [])

    def test_zero_is_a_value(self) -> None:
        rows = garmin_days()
        for ago in (1, 2, 3):
            rows[ago]["steps"] = 0
        self.assertEqual(missing(rows), [])

    def test_it_stays_missing_until_a_value_returns(self) -> None:
        # Otherwise it would be "working again" once the empty days filled the 14 before.
        [problem] = missing(garmin_days({"steps": range(1, 31)}, length=60))
        self.assertEqual(problem.detail, "no value for 30 days")

        # Nor does a watch that then stops syncing mean the field is fixed.
        rows = garmin_days({"steps": range(1, 7)})
        for ago in (1, 2, 3):
            del rows[ago]
        self.assertEqual(len(missing(rows)), 1)

        self.assertEqual(missing(garmin_days({"steps": range(2, 31)}, length=60)), [])

    def test_no_data_at_all_is_no_problem(self) -> None:
        self.assertEqual(missing_fields([], MORNING), [])


def account(expires_at, label="Personal", id="acct-1"):
    return {"id": id, "label": label, "token_expires_at": expires_at}


class ExpiringTokensTests(unittest.TestCase):
    def test_warns_from_7_days_before_the_expiry_date(self) -> None:
        self.assertEqual(expiring_tokens([account("2027-01-05T00:00:00+00:00")], MORNING), [])
        # Later in the day than the check, so waiting for 7 full days would warn a day late.
        self.assertEqual(
            expiring_tokens([account("2027-01-04T23:00:00+00:00")], MORNING),
            [Problem("acct-1", "GitHub token for Personal", "expires on 4 January 2027")],
        )

    def test_continues_after_it_has_expired(self) -> None:
        for expires_at, detail in (
            ("2026-12-28T08:03:00+00:00", "expires on 28 December 2026"),
            ("2026-12-28T08:02:00+00:00", "expired on 28 December 2026"),
            ("2026-10-01T12:00:00+00:00", "expired on 1 October 2026"),
        ):
            with self.subTest(expires_at=expires_at):
                [problem] = expiring_tokens([account(expires_at)], MORNING)
                self.assertEqual(problem.detail, detail)

    def test_the_date_is_the_london_one(self) -> None:
        now = datetime(2026, 6, 24, 7, 2, tzinfo=timezone.utc)
        [problem] = expiring_tokens([account("2026-06-30T23:30:00+00:00")], now)
        self.assertEqual(problem.detail, "expires on 1 July 2026")

    def test_a_token_with_no_recorded_expiry_gives_nothing(self) -> None:
        self.assertEqual(expiring_tokens([account(None)], MORNING), [])

    def test_each_account_has_its_own_problem(self) -> None:
        soon = "2026-12-30T12:00:00+00:00"
        problems = expiring_tokens(
            [account(soon), account(None, "Third", "acct-3"), account(soon, "Second", "acct-2")],
            MORNING,
        )
        self.assertEqual([problem.id for problem in problems], ["acct-1", "acct-2"])


class RunTests(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "state.json"
        self.found: list[Problem] = []
        self.sent: list[str] = []
        self.refused: set[str] = set()
        self.pings = 0
        self.checked = 0

    def find(self) -> list[Problem]:
        self.checked += 1
        return self.found

    def send(self, message: str) -> None:
        if any(message.startswith(name) for name in self.refused):
            raise CheckerError("ntfy refused")
        self.sent.append(message)

    def ping(self) -> None:
        self.pings += 1

    def run_at(self, now, checks=None) -> bool:
        """One run, as its own process would do it: everything remembered is read from disk."""
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            return run(
                now, checks or [Check("source", self.find)], StateFile(self.path), self.send, self.ping
            )

    def breaks(self, *names) -> None:
        self.found = [Problem(name.lower(), name, "broken") for name in names]

    def test_one_message_a_day_however_often_it_runs_then_one_when_it_clears(self) -> None:
        self.breaks("Garmin")
        for hour in range(12):
            self.run_at(MORNING + hour * HOUR)
        self.assertEqual(self.sent, ["Garmin: broken"])

        self.run_at(MORNING + DAY)
        self.run_at(MORNING + DAY + HOUR)
        self.assertEqual(self.sent, ["Garmin: broken"] * 2)

        self.breaks()
        for day in (2, 3):
            self.run_at(MORNING + day * DAY)
        self.assertEqual(self.sent, ["Garmin: broken"] * 2 + ["Garmin: working again"])

    def test_a_problem_that_returns_after_clearing_gives_a_message_again(self) -> None:
        for day, names in enumerate((["Garmin"], [], ["Garmin"])):
            self.breaks(*names)
            self.run_at(MORNING + day * DAY)
        self.assertEqual(self.sent, ["Garmin: broken", "Garmin: working again", "Garmin: broken"])

    def test_two_checks_may_use_the_same_id_without_clearing_each_other(self) -> None:
        checks = [
            Check("source", lambda: [Problem("garmin", "Garmin", "broken")]),
            Check("field", lambda: []),
            Check("other", lambda: [Problem("garmin", "Garmin steps", "empty")]),
        ]
        self.run_at(MORNING, checks)
        self.run_at(MORNING + DAY, checks)
        self.assertEqual(self.sent, ["Garmin: broken", "Garmin steps: empty"] * 2)

    def test_the_check_happens_once_a_local_day_from_08_00(self) -> None:
        for hour in range(24):
            self.run_at(datetime(2026, 12, 28, hour, 2, tzinfo=timezone.utc))
            self.assertEqual(self.checked, 0 if hour < 8 else 1, hour)

    def test_08_00_is_london_time_on_both_sides_of_both_clock_changes(self) -> None:
        for day, utc_hour in (
            ("2027-03-27", 8), ("2027-03-28", 7), ("2027-10-30", 7), ("2027-10-31", 8),
        ):
            with self.subTest(day=day):
                self.checked = 0
                midnight = datetime.fromisoformat(f"{day}T00:02:00+00:00")
                for hour in range(utc_hour):
                    self.run_at(midnight + hour * HOUR)
                self.assertEqual(self.checked, 0)
                for hour in range(utc_hour, 23):
                    self.run_at(midnight + hour * HOUR)
                self.assertEqual(self.checked, 1)

    def test_a_missed_08_00_run_is_made_up_later_that_day(self) -> None:
        self.run_at(MORNING)
        self.run_at(MORNING + DAY + 9 * HOUR)
        self.assertEqual(self.checked, 2)

    def test_finding_a_problem_does_not_stop_the_ping(self) -> None:
        self.breaks("Garmin")
        self.assertTrue(self.run_at(MORNING))
        self.assertEqual(self.pings, 1)

    def test_every_later_run_pings_until_the_next_check_is_due(self) -> None:
        for hour in range(24):
            self.run_at(MORNING + hour * HOUR)
        self.assertEqual(self.pings, 24)

    def test_a_refused_message_is_tried_again_and_only_that_one(self) -> None:
        self.breaks("Garmin", "Hevy")
        self.refused = {"Garmin"}
        self.assertFalse(self.run_at(MORNING))
        self.assertEqual((self.sent, self.pings), (["Hevy: broken"], 0))

        self.refused = set()
        self.assertTrue(self.run_at(MORNING + HOUR))
        self.assertEqual((self.sent, self.pings), (["Hevy: broken", "Garmin: broken"], 1))

    def test_a_refused_working_again_message_is_tried_again(self) -> None:
        self.breaks("Garmin")
        self.run_at(MORNING)
        self.breaks()
        self.refused = {"Garmin"}
        self.assertFalse(self.run_at(MORNING + DAY))
        self.refused = set()
        self.assertTrue(self.run_at(MORNING + DAY + HOUR))
        self.assertEqual(self.sent, ["Garmin: broken", "Garmin: working again"])

    def test_no_ping_overnight_while_a_message_is_still_refused(self) -> None:
        # Pings after midnight would restart the 24 hours each day, and the email would never come.
        self.run_at(MORNING)
        self.breaks("Garmin")
        self.refused = {"Garmin"}
        self.pings = 0
        for hour in range(24, 72):
            self.run_at(MORNING + hour * HOUR)
        self.assertEqual(self.pings, 0)

    def test_a_problem_can_say_how_it_cleared(self) -> None:
        self.found = [Problem("rows", "Backup", "fewer", "no fewer than before")]
        self.run_at(MORNING)
        self.breaks()
        self.run_at(MORNING + DAY)
        self.assertEqual(self.sent, ["Backup: fewer", "Backup: no fewer than before"])

    def test_a_problem_remembered_by_an_older_version_still_clears(self) -> None:
        told = {"source/garmin": {"name": "Garmin", "last_sent_on": "2026-12-27"}}
        self.path.write_text(json.dumps({"morning_done_on": "2026-12-27", "problems": told}))
        self.run_at(MORNING)
        self.assertEqual(self.sent, ["Garmin: working again"])

    def test_a_check_that_fails_stops_the_ping_but_not_the_other_checks(self) -> None:
        def fails():
            raise ValueError("a check broke")

        self.breaks("Garmin")
        checks = [Check("bad", fails), Check("source", self.find)]
        self.assertFalse(self.run_at(MORNING, checks))
        self.assertEqual((self.sent, self.pings), (["Garmin: broken"], 0))

    def test_a_check_that_fails_does_not_say_its_problems_are_fixed(self) -> None:
        def fails():
            raise CheckerError("no answer")

        self.breaks("Garmin")
        self.run_at(MORNING)
        self.run_at(MORNING + DAY, [Check("source", fails)])
        self.assertEqual(self.sent, ["Garmin: broken"])

    def test_nothing_is_sent_when_it_cannot_be_remembered(self) -> None:
        self.breaks("Garmin")
        with patch.object(StateFile, "save", side_effect=CheckerError("disk full")):
            with self.assertRaises(CheckerError):
                self.run_at(MORNING)
        self.assertEqual((self.sent, self.pings), ([], 0))

    def test_an_unreadable_state_file_is_an_error(self) -> None:
        for content in ("{", "[]", '{"problems": {}}'):
            with self.subTest(content=content):
                self.path.write_text(content, encoding="utf-8")
                with self.assertRaisesRegex(CheckerError, "state"):
                    self.run_at(MORNING)
        self.assertEqual(self.pings, 0)


class BackupTests(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "backups"
        self.folder = BackupFolder(self.path)
        self.rows = counts()
        self.fails = False
        self.tries = 0
        self.output = ""

    def make(self, day: date) -> Backup:
        self.tries += 1
        if self.fails:
            raise CheckerError("no answer")
        return Backup(day, MESSAGE, self.rows)

    def morning(self, day: int) -> list[Problem]:
        """The backup check `day` days after the first morning."""
        output = io.StringIO()
        with redirect_stdout(output), redirect_stderr(output):
            found = backup_check(self.make, self.folder, MORNING + day * DAY).find()
        self.output = output.getvalue()
        return found

    def ages(self) -> list[int]:
        return [(day - MORNING.date()).days for day in self.folder.days()]

    def test_one_is_made_at_once_and_then_every_7_days(self) -> None:
        for day in range(22):
            self.assertEqual(self.morning(day), [])
        self.assertEqual(self.ages(), [0, 7, 14, 21])
        self.assertEqual(self.tries, 4)

    def test_a_second_check_on_the_same_day_does_not_make_another(self) -> None:
        self.morning(0)
        self.morning(0)
        self.assertEqual(self.tries, 1)

    def test_the_week_is_counted_in_local_days(self) -> None:
        # 00:30 BST is still the day before in UTC.
        first = datetime(2027, 6, 1, 0, 30, tzinfo=checker.LONDON)
        with redirect_stdout(io.StringIO()):
            backup_check(self.make, self.folder, first).find()
        self.assertEqual(self.folder.days(), [date(2027, 6, 1)])

    def test_a_failed_one_is_tried_again_the_next_day_and_the_week_starts_from_there(self) -> None:
        self.morning(0)
        self.fails = True
        self.assertEqual(self.morning(7), [])
        self.assertIn("no answer", self.output)
        self.fails = False
        self.assertEqual(self.morning(8), [])
        self.morning(14)
        self.morning(15)
        self.assertEqual(self.ages(), [0, 8, 15])

    def test_a_message_once_the_newest_is_over_8_days_old(self) -> None:
        self.morning(0)
        self.fails = True
        self.assertEqual(self.morning(8), [])
        self.assertEqual(self.morning(9), [Problem("age", "Backup", "the newest is 9 days old")])
        self.fails = False
        self.assertEqual(self.morning(10), [])

    def test_a_message_when_none_has_ever_been_made(self) -> None:
        self.fails = True
        self.assertEqual(self.morning(0), [Problem("age", "Backup", "none has been made yet")])

    def test_the_newest_52_are_kept(self) -> None:
        for week in range(54):
            self.morning(week * 7)
        self.assertEqual(self.ages(), [week * 7 for week in range(2, 54)])

    def test_a_partly_written_file_is_not_a_backup(self) -> None:
        self.morning(0)
        with patch.object(checker.os, "fsync", side_effect=OSError("disk full")):
            self.assertEqual(self.morning(7), [])
        self.assertIn("backup failed", self.output)
        self.assertEqual(self.ages(), [0])
        self.morning(8)
        self.assertEqual(self.ages(), [0, 8])
        self.assertEqual(len(list(self.path.iterdir())), 2)

    def test_the_file_is_the_message_with_the_counts_as_a_comment(self) -> None:
        self.morning(0)
        [file] = self.path.iterdir()
        self.assertEqual(file.name, "backup-2026-12-28.asc")
        begin, comment, *rest = file.read_text().splitlines()
        self.assertEqual("\n".join([begin, *rest, ""]), MESSAGE)
        self.assertTrue(comment.startswith("Comment: "))
        self.assertEqual(self.folder.rows(MORNING.date()), self.rows)

    def problems_after(self, before, after) -> list[Problem]:
        self.setUp()
        self.rows = before
        self.assertEqual(self.morning(0), [])
        self.rows = after
        return self.morning(7)

    def test_a_message_for_each_table_that_had_rows_and_is_empty(self) -> None:
        for table, name in checker.BACKUP_TABLES.items():
            with self.subTest(table=table):
                [problem] = self.problems_after(counts(), counts(**{table: 0}))
                self.assertEqual(problem.name, f"Backup of {name}")
                self.assertIn("none left", problem.detail)
                self.assertEqual(self.problems_after(counts(**{table: 0}), counts(**{table: 0})), [])

    def test_an_empty_table_is_reported_until_its_rows_are_back(self) -> None:
        self.problems_after(counts(), counts(weight_entries=0))
        for day in range(8, 28):
            self.assertEqual([p.id for p in self.morning(day)], ["weight_entries"], day)
        self.rows = counts()
        self.assertEqual(self.morning(28), [])

    def test_no_unpublished_days_is_reported_only_until_the_next_backup(self) -> None:
        # The owner may have published them all again.
        [problem] = self.problems_after(counts(), counts(unpublished_days=0))
        self.assertEqual(problem.id, "unpublished_days")
        self.assertEqual(self.morning(14), [])

    def test_a_table_the_database_no_longer_sends_counts_as_empty(self) -> None:
        [problem] = self.problems_after(counts(extra=1), counts())
        self.assertEqual(problem.name, "Backup of extra")

    def test_a_message_when_weigh_ins_drop_by_more_than_10_percent(self) -> None:
        for before, after, is_problem in ((100, 90, False), (100, 89, True), (9, 8, True)):
            with self.subTest(before=before, after=after):
                found = self.problems_after(
                    counts(weight_entries=before), counts(weight_entries=after)
                )
                self.assertEqual([p.id for p in found], ["weight_entries"] * is_problem)
                # Counts are personal.
                self.assertFalse(any(str(after) in p.detail for p in found))
        self.assertEqual(self.problems_after(counts(books=40), counts(books=10)), [])

    def test_a_drop_is_reported_until_the_next_backup_and_does_not_say_it_is_working(self) -> None:
        self.problems_after(counts(), counts(weight_entries=50))
        for day in range(8, 14):
            [problem] = self.morning(day)
        self.assertNotIn("working", problem.cleared)
        self.assertEqual(self.morning(14), [])

    def test_a_damaged_backup_is_an_error_and_not_a_clean_result(self) -> None:
        self.morning(0)
        self.morning(7)
        (self.path / "backup-2027-01-04.asc").write_text("")
        with self.assertRaisesRegex(CheckerError, "2027-01-04"):
            self.morning(8)


class Response(io.BytesIO):
    status = 200


class CommandTests(unittest.TestCase):
    """The commands from end to end, with only the network and the clock replaced."""

    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.env = {
            "SUPABASE_URL": "http://127.0.0.1:54321",
            "SUPABASE_PUBLISHABLE_KEY": "publishable",
            "PERSONAL_OBSERVABILITY_APP_EMAIL": "owner@example.com",
            "PERSONAL_OBSERVABILITY_APP_PASSWORD": PASSWORD,
            "NTFY_TOPIC": TOPIC,
            "CHECKER_PING_URL": PING_URL,
            "CHECKER_STATE_FILE": str(Path(folder.name) / "state.json"),
        }
        self.now = MORNING
        self.tables = {
            "sync_runs": runs(),
            "daily_health_metrics": list(garmin_days().values()),
            "github_accounts": [account(None)],
        }
        self.requests: list = []
        self.ntfy = lambda: Response(b'{"event":"message"}')
        self.pinged = lambda: Response(b"OK")
        self.backup = lambda: Response(json.dumps({"backup": MESSAGE, "rows": counts()}).encode())

    def urlopen(self, request, timeout):
        self.requests.append(request)
        url = urlsplit(request.full_url)
        if url.hostname == "ntfy.sh":
            return self.ntfy()
        if url.hostname == "ping.example.com":
            return self.pinged()
        if url.path == "/auth/v1/token":
            return Response(b'{"access_token":"token"}')
        if url.path == "/rest/v1/rpc/create_backup":
            self.assertEqual(request.get_method(), "POST")
            return self.backup()
        self.assertEqual(request.get_method(), "GET")
        table = url.path.removeprefix("/rest/v1/")
        answer = self.tables[table]
        if isinstance(answer, Exception):
            raise answer
        # Only the columns asked for, so a check cannot rely on one it did not select.
        columns = parse_qs(url.query)["select"][0].split(",")
        rows = [{column: row.get(column) for column in columns} for row in answer]
        return Response(json.dumps(rows).encode())

    def command(self, name="run"):
        output = io.StringIO()
        with (
            patch.dict(os.environ, self.env, clear=True),
            patch.object(checker, "urlopen", self.urlopen),
            patch.object(checker, "utc_now", lambda: self.now),
            patch("sys.argv", ["checker.py", name]),
            redirect_stdout(output),
            redirect_stderr(output),
        ):
            code = checker.main()
        for secret in (TOPIC, PING_URL, "invented-ping", PASSWORD):
            self.assertNotIn(secret, output.getvalue())
        return code, output.getvalue()

    def hosts(self):
        return [urlsplit(request.full_url).hostname for request in self.requests]

    def messages(self):
        return [
            json.loads(request.data)
            for request in self.requests
            if urlsplit(request.full_url).hostname == "ntfy.sh"
        ]

    def test_a_run_reads_as_the_owner_sends_the_message_then_pings(self) -> None:
        self.tables["sync_runs"] = runs(garmin=30 * HOUR)
        code, _ = self.command()
        self.assertEqual(code, 0)
        # One sign-in, then one request for each of the four checks.
        supabase = [r for r in self.requests if urlsplit(r.full_url).hostname == "127.0.0.1"]
        self.assertEqual(len(supabase), 5)
        for request in supabase[1:]:
            self.assertEqual(request.get_header("Authorization"), "Bearer token")
        self.assertEqual(self.hosts()[-1], "ping.example.com")
        [message] = self.messages()
        self.assertEqual(message["message"], "Garmin: no good worker run for 30 hours")
        # In the body, never in an address, which errors and proxies tend to repeat.
        self.assertEqual(message["topic"], TOPIC)
        for request in self.requests:
            self.assertNotIn(TOPIC, request.full_url)

    def run_on(self, now) -> None:
        """A run that succeeds at `now`, with every source up to date."""
        self.now = now
        self.tables["sync_runs"] = runs(now)
        self.assertEqual(self.command()[0], 0)

    def test_fields_and_tokens_repeat_daily_then_say_working_again(self) -> None:
        self.tables["daily_health_metrics"] = list(garmin_days({"steps": [0, 1, 2, 3]}).values())
        self.tables["github_accounts"] = [
            {**account("2027-01-02T12:00:00+00:00"), "login": "invented-login"}
        ]
        told = [
            "Garmin steps: no value for 3 days",
            "GitHub token for Personal: expires on 2 January 2027",
        ]
        self.run_on(MORNING)
        self.run_on(MORNING + HOUR)
        self.assertEqual([m["message"] for m in self.messages()], told)

        self.run_on(MORNING + DAY)
        told += ["Garmin steps: no value for 4 days", told[1]]
        self.assertEqual([m["message"] for m in self.messages()], told)

        self.tables["daily_health_metrics"].append(
            {**MEASURED, "day": (TODAY + DAY).isoformat()}
        )
        self.tables["github_accounts"] = [account("2027-12-30T12:00:00+00:00")]
        self.run_on(MORNING + 2 * DAY)
        told += ["Garmin steps: working again", "GitHub token for Personal: working again"]
        self.assertEqual([m["message"] for m in self.messages()], told)

    def test_a_table_that_cannot_be_read_stops_the_ping_but_not_the_other_checks(self) -> None:
        self.tables["sync_runs"] = runs(garmin=30 * HOUR)
        self.tables["daily_health_metrics"] = URLError("down")
        self.tables["github_accounts"] = [account("2027-01-02T12:00:00+00:00")]
        self.assertEqual(self.command()[0], 1)
        self.assertEqual(len(self.messages()), 2)
        self.assertNotIn("ping.example.com", self.hosts())

    def backups(self):
        return list((Path(self.env["CHECKER_STATE_FILE"]).parent / "backups").glob("*.asc"))

    def test_a_run_stores_the_backup_beside_the_state_file(self) -> None:
        self.assertEqual(self.command()[0], 0)
        self.assertEqual([file.name for file in self.backups()], ["backup-2026-12-28.asc"])
        self.assertEqual(self.messages(), [])

    def test_a_backup_that_fails_does_not_stop_the_ping(self) -> None:
        def refused():
            raise HTTPError("", 400, "", Message(), io.BytesIO(b"no backup key is set"))

        self.backup = refused
        code, output = self.command()
        self.assertEqual(code, 0)
        self.assertIn("The weekly backup failed", output)
        self.assertIn("ping.example.com", self.hosts())
        self.assertEqual([m["message"] for m in self.messages()], ["Backup: none has been made yet"])

    def test_an_answer_that_is_not_a_whole_encrypted_message_is_not_stored(self) -> None:
        for answer in (
            None,
            [],
            {},
            {"backup": MESSAGE},
            {"backup": MESSAGE, "rows": {}},
            {"backup": MESSAGE, "rows": counts(books=None)},
            {"backup": MESSAGE[:-10], "rows": counts()},
            {"backup": '{"weight_entries": []}', "rows": counts()},
        ):
            with self.subTest(answer=answer):
                self.setUp()
                self.backup = lambda: Response(json.dumps(answer).encode())
                self.assertIn("did not answer with a backup", self.command()[1])
                self.assertEqual(self.backups(), [])

    def test_failures_never_print_a_secret(self) -> None:
        def raises(error):
            def respond():
                raise error

            return respond

        for error in (
            HTTPError(PING_URL, 404, TOPIC, Message(), io.BytesIO(TOPIC.encode())),
            URLError(f"no route to {PING_URL} {TOPIC}"),
            InvalidURL(f"bad {PING_URL} {TOPIC}"),
            TimeoutError(f"{PING_URL} {TOPIC}"),
        ):
            for broken in ("ntfy", "pinged"):
                with self.subTest(error=type(error).__name__, broken=broken):
                    self.setUp()
                    self.tables["sync_runs"] = runs(garmin=30 * HOUR)
                    setattr(self, broken, raises(error))
                    code, output = self.command()
                    self.assertEqual(code, 1)
                    self.assertIn("ntfy" if broken == "ntfy" else "ping", output)
                    self.assertEqual("ping.example.com" in self.hosts(), broken == "pinged")

    def test_an_answer_that_is_not_from_ntfy_does_not_count_as_accepted(self) -> None:
        for body in (b"<html>", b"{}", b"[]"):
            with self.subTest(body=body):
                self.setUp()
                self.tables["sync_runs"] = runs(garmin=30 * HOUR)
                self.ntfy = lambda: Response(body)
                self.assertEqual(self.command()[0], 1)
                self.assertNotIn("ping.example.com", self.hosts())

    def test_a_malformed_secret_is_refused_without_being_printed(self) -> None:
        for name, value in (
            ("NTFY_TOPIC", f"https://ntfy.sh/{TOPIC}"),
            ("NTFY_TOPIC", ""),
            ("CHECKER_PING_URL", PING_URL.removeprefix("https://")),
            ("CHECKER_PING_URL", PING_URL.replace("https", "http")),
            ("CHECKER_PING_URL", f"https://[{TOPIC}"),
        ):
            with self.subTest(name=name, value=value):
                self.setUp()
                self.env[name] = value
                code, output = self.command()
                self.assertEqual((code, self.requests), (1, []))
                self.assertIn(name, output)

    def test_the_ping_address_is_optional_only_away_from_railway(self) -> None:
        self.env["CHECKER_PING_URL"] = ""
        code, output = self.command()
        self.assertEqual(code, 0)
        self.assertIn("No ping", output)

        self.env |= {"RAILWAY_ENVIRONMENT_NAME": "production"}
        self.assertEqual(self.command()[0], 1)

    def test_railway_needs_the_state_file_on_a_volume(self) -> None:
        state = Path(self.env["CHECKER_STATE_FILE"])
        self.env["RAILWAY_ENVIRONMENT_NAME"] = "production"
        self.assertEqual(self.command()[0], 1)
        self.env["RAILWAY_VOLUME_MOUNT_PATH"] = str(state.parent / "elsewhere")
        self.assertEqual(self.command()[0], 1)
        self.assertEqual(self.requests, [])
        self.env["RAILWAY_VOLUME_MOUNT_PATH"] = str(state.parent)
        self.assertEqual(self.command()[0], 0)

    def test_a_test_message_needs_only_the_topic_and_does_not_ping(self) -> None:
        self.env = {"NTFY_TOPIC": TOPIC}
        self.assertEqual(self.command("test-message")[0], 0)
        self.assertEqual(self.hosts(), ["ntfy.sh"])


if __name__ == "__main__":
    unittest.main()
