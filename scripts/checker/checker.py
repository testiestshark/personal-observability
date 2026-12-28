"""The checker: tells the owner when something of Personal Observability has stopped working.

It runs hourly and signs in to Supabase as the app user, like the sync workers. The ntfy topic
and the ping address are secrets: no message or log line may contain them, so a failed request
is described only by its status or the type of the error, never by the error's own text.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import unittest
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from email.message import Message
from functools import cache
from http.client import HTTPException
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo


LONDON = ZoneInfo("Europe/London")
MORNING_HOUR = 8
NTFY_URL = "https://ntfy.sh/"
# How each source is named in a message, by its name in sync_runs.
SOURCES = {"garmin": "Garmin", "hevy": "Hevy", "github": "GitHub", "goodreads": "Goodreads"}
# For messages only. The app's Stale label has its own, shorter threshold.
BROKEN_AFTER = timedelta(hours=24)
# The home page's answer to whether its published data could be read. It is set in
# src/lib/public-site/cache.ts, so change the two together.
SITE_DATA_HEADER = "X-Published-Data"
SITE_DATA_READ = "read"
# How each watched Garmin field is named in a message, by its column in daily_health_metrics.
GARMIN_FIELDS = {
    "steps": "Garmin steps",
    "resting_heart_rate_bpm": "Garmin resting heart rate",
    "total_sleep_seconds": "Garmin sleep",
    "total_calories_kcal": "Garmin calories expended",
}
# A value in any of these shows that the watch has synced that day. Food and VO2 max do not come
# from a day's wear, and Garmin can estimate Calories expended from resting metabolism alone.
WORN_FIELDS = ("steps", "resting_heart_rate_bpm", "total_sleep_seconds", "active_calories_kcal")
MISSING_AFTER_DAYS = 3
# It must have been present on most of this many days before it went empty.
BASELINE_DAYS = 14
# How far back to read Garmin's days. PostgREST returns at most 1,000 rows.
GARMIN_HISTORY = timedelta(days=365)
TOKEN_WARNING = timedelta(days=7)
LOCAL_HOSTS = {"127.0.0.1", "localhost"}
DOCKER_HOST = "host.docker.internal"


class CheckerError(RuntimeError):
    """A failure that is safe to print without leaking private values."""


@dataclass(frozen=True)
class Problem:
    """Something wrong now. Its name and detail are sent, so they hold nothing else personal."""

    id: str
    name: str
    detail: str


@dataclass(frozen=True)
class Check:
    """Finds every current problem of one kind. Its name keeps their ids apart from other kinds'.

    It is done each morning, or on every run if `is_hourly`. A problem gives a message once it has
    been found `finds_needed` times in a row.
    """

    name: str
    find: Callable[[], list[Problem]]
    is_hourly: bool = False
    finds_needed: int = 1


def broken_sources(rows: list[dict[str, Any]], now: datetime) -> list[Problem]:
    """The sources with no good Worker run for 24 hours, from the rows of sync_runs."""
    last_runs = {
        row["source"]: datetime.fromisoformat(row["last_succeeded_at"]).astimezone(timezone.utc)
        for row in rows
    }
    problems = []
    for source, name in SOURCES.items():
        last_run = last_runs.get(source)
        if last_run is None:
            problems.append(Problem(source, name, "no good worker run yet"))
            continue
        # Both in UTC, so a clock change does not add or remove an hour.
        age = now.astimezone(timezone.utc) - last_run
        if age >= BROKEN_AFTER:
            hours = age // timedelta(hours=1)
            length = f"{hours} hours" if hours < 48 else f"{hours // 24} days"
            problems.append(Problem(source, name, f"no good worker run for {length}"))
    return problems


def missing_fields(rows: list[dict[str, Any]], now: datetime) -> list[Problem]:
    """The watched Garmin fields that have gone empty, from the rows of daily_health_metrics.

    A field goes missing when it is empty on 3 ended days in a row that have other data from the
    watch, after being present on most of the 14 days before them. It then stays missing until it
    has a value again. Judging only the latest 3 days would call it working again as soon as the
    empty days filled the 14 before, or the watch stopped syncing.
    """
    yesterday = now.astimezone(LONDON).date() - timedelta(days=1)
    by_day = {date.fromisoformat(row["day"]): row for row in rows}
    worn = {
        day for day, row in by_day.items() if any(row[field] is not None for field in WORN_FIELDS)
    }
    problems = []
    for field, name in GARMIN_FIELDS.items():
        present = {
            day for day, row in by_day.items() if day <= yesterday and row[field] is not None
        }
        if not present:
            continue
        empty_for = (yesterday - max(present)).days

        def went_missing(first: date) -> bool:
            empty_days = {first + timedelta(days=n) for n in range(MISSING_AFTER_DAYS)}
            before = {first - timedelta(days=n) for n in range(1, BASELINE_DAYS + 1)}
            return empty_days <= worn and len(before & present) > BASELINE_DAYS / 2

        # Every run of 3 days since the last value, up to the one that ends yesterday.
        firsts = (
            max(present) + timedelta(days=n) for n in range(1, empty_for - MISSING_AFTER_DAYS + 2)
        )
        if any(went_missing(first) for first in firsts):
            problems.append(Problem(field, name, f"no value for {empty_for} days"))
    return problems


def expiring_tokens(rows: list[dict[str, Any]], now: datetime) -> list[Problem]:
    """The GitHub accounts whose token expires within 7 days or has expired."""
    problems = []
    for row in rows:
        if row["token_expires_at"] is None:
            continue
        expires_at = datetime.fromisoformat(row["token_expires_at"])
        # By date, so that the first warning is not a day late when the token expires after 08:00.
        day = expires_at.astimezone(LONDON).date()
        if day - now.astimezone(LONDON).date() <= TOKEN_WARNING:
            verb = "expired" if expires_at <= now else "expires"
            detail = f"{verb} on {day.day} {day:%B %Y}"
            problems.append(Problem(row["id"], f"GitHub token for {row['label']}", detail))
    return problems


class StateFile:
    """What the checker remembers between runs.

    `morning_done_on` is the last Local day whose morning check finished. `problems` holds each
    problem the owner has been told about and not yet told is fixed. `finds_in_a_row` counts how
    many times running each current problem has been found, whether or not it was sent.
    """

    def __init__(self, path: Path) -> None:
        self._path = path

    def load(self) -> dict[str, Any]:
        try:
            state = json.loads(self._path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {"morning_done_on": None, "problems": {}, "finds_in_a_row": {}}
        except (OSError, ValueError):
            raise CheckerError("The checker's state file could not be read.") from None
        if not isinstance(state, dict) or not {"morning_done_on", "problems"} <= state.keys():
            raise CheckerError("The checker's state file is not valid.")
        # Files from before #254 have no counts.
        state.setdefault("finds_in_a_row", {})
        return state

    def save(self, state: dict[str, Any]) -> None:
        temporary = self._path.with_suffix(".tmp")
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            temporary.write_text(json.dumps(state), encoding="utf-8")
            temporary.replace(self._path)
        except OSError as error:
            raise CheckerError(
                f"The checker's state file could not be saved ({type(error).__name__})."
            ) from None


def run(
    now: datetime,
    checks: list[Check],
    store: StateFile,
    send: Callable[[str], None],
    ping: Callable[[], None],
) -> bool:
    """One hourly run. False when something failed, which the next run tries again.

    The ping means that every check due so far has finished and ntfy took every message. One
    left unfinished yesterday therefore still withholds it overnight: pings between midnight and
    08:00 would restart the outside service's 24 hours, and its email would never be sent.
    """
    local = now.astimezone(LONDON)
    today = local.date()
    is_morning_due = local.hour >= MORNING_HOUR
    last_due = today if is_morning_due else today - timedelta(days=1)

    state = store.load()
    # Fails here, before anything is sent, if what was sent could not be remembered.
    store.save(state)

    def report_all(due: list[Check]) -> bool:
        # A list, so that one failure does not skip the checks after it. The day is the one that
        # began at 08:00, so a message sent at night is repeated in the morning, not at midnight.
        return all([_report(check, last_due.isoformat(), state, store, send) for check in due])

    is_hourly_finished = report_all([check for check in checks if check.is_hourly])
    if not is_hourly_finished:
        print("The hourly check did not finish. The next run tries again.", file=sys.stderr)

    if state["morning_done_on"] != last_due.isoformat():
        if not is_morning_due:
            print("The last morning check did not finish. No ping until the next one does.")
            return is_hourly_finished
        if not report_all([check for check in checks if not check.is_hourly]):
            print("The morning check did not finish. The next run tries again.", file=sys.stderr)
            return False
        state["morning_done_on"] = last_due.isoformat()
        store.save(state)
        print("The morning check finished.")
    if not is_hourly_finished:
        return False
    ping()
    return True


def _report(
    check: Check, day: str, state: dict[str, Any], store: StateFile, send: Callable[[str], None]
) -> bool:
    """Send what one check has to say on `day`. True if it finished and every message was taken."""
    try:
        found = {f"{check.name}/{problem.id}": problem for problem in check.find()}
    except Exception as error:
        # Only our own errors are known to be safe to print in full.
        reason = str(error) if isinstance(error, CheckerError) else type(error).__name__
        print(f"The {check.name} check failed: {reason}", file=sys.stderr)
        return False

    counts = state["finds_in_a_row"]
    for key in [key for key in counts if key.startswith(f"{check.name}/") and key not in found]:
        del counts[key]
    for key in found:
        counts[key] = counts.get(key, 0) + 1
    store.save(state)

    told = state["problems"]
    messages = {
        key: f"{told[key]['name']}: working again"
        for key in told
        if key.startswith(f"{check.name}/") and key not in found
    }
    for key, problem in found.items():
        if counts[key] < check.finds_needed:
            print(f"The {check.name} check found a problem, but not yet often enough to send.")
        elif key not in told or told[key]["last_sent_on"] != day:
            messages[key] = f"{problem.name}: {problem.detail}"

    all_taken = True
    for key, message in messages.items():
        try:
            send(message)
        except CheckerError as error:
            print(f"A {check.name} message was not sent: {error}", file=sys.stderr)
            all_taken = False
            continue
        if key in found:
            told[key] = {"name": found[key].name, "last_sent_on": day}
        else:
            del told[key]
        # After each message, so a run that is cut short does not repeat it.
        store.save(state)
    return all_taken


def _fetch(service: str, request: Request) -> tuple[bytes, Message]:
    """The response's body and headers. An error names only the service, as others can quote the
    address."""
    try:
        with urlopen(request, timeout=30) as response:
            return response.read(), response.headers
    except HTTPError as error:
        error.close()
        raise CheckerError(f"{service} refused the request ({error.code}).") from None
    except (OSError, HTTPException, ValueError) as error:
        raise CheckerError(f"{service} could not be reached ({type(error).__name__}).") from None


def _fetch_json(service: str, request: Request) -> Any:
    try:
        body, _ = _fetch(service, request)
        return json.loads(body)
    except ValueError:
        raise CheckerError(f"{service} sent an answer that is not JSON.") from None


def _setting(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise CheckerError(f"{name} must be set, in .env.local or Railway variables.")
    return value


def ntfy_sender() -> Callable[[str], None]:
    topic = _setting("NTFY_TOPIC")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", topic):
        raise CheckerError("NTFY_TOPIC must be only the topic's name, not an address.")

    def send(message: str) -> None:
        # ntfy also takes the topic in the address, but an address is easier to leak.
        body = json.dumps({"topic": topic, "title": "Checker", "message": message})
        request = Request(
            NTFY_URL,
            data=body.encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        answer = _fetch_json("ntfy", request)
        if not isinstance(answer, dict) or answer.get("event") != "message":
            raise CheckerError("ntfy did not confirm the message.")

    return send


def pinger() -> Callable[[], None]:
    on_railway = bool(os.getenv("RAILWAY_ENVIRONMENT_NAME"))
    if not on_railway and not os.getenv("CHECKER_PING_URL", "").strip():
        return lambda: print("No ping was sent: CHECKER_PING_URL is not set.")

    address = _setting("CHECKER_PING_URL")
    try:
        parts = urlsplit(address)
        is_valid = parts.scheme == "https" and bool(parts.hostname)
    except ValueError:
        is_valid = False
    if not is_valid:
        raise CheckerError("CHECKER_PING_URL must be an address starting with https://.")

    def ping() -> None:
        _fetch("The ping service", Request(address))
        print("Pinged.")

    return ping


def _reachable(address: str) -> str:
    """The address, made reachable from the container when it is on this computer."""
    value = address.rstrip("/")
    parts = urlsplit(value)
    in_docker = os.getenv("CHECKER_IN_DOCKER", "").lower() == "true"
    if not in_docker or parts.hostname not in LOCAL_HOSTS:
        return value
    port = f":{parts.port}" if parts.port else ""
    return urlunsplit((parts.scheme, f"{DOCKER_HOST}{port}", parts.path, "", ""))


def owner_reader() -> Callable[[str], list[dict[str, Any]]]:
    """Reads rows from Supabase as the owner, given a PostgREST query such as `table?select=column`."""
    base_url = _reachable(_setting("SUPABASE_URL"))
    key = _setting("SUPABASE_PUBLISHABLE_KEY")
    credentials = {
        "email": _setting("PERSONAL_OBSERVABILITY_APP_EMAIL"),
        "password": _setting("PERSONAL_OBSERVABILITY_APP_PASSWORD"),
    }

    # One fresh sign-in for each run, so no session is stored. A failed one is not cached.
    @cache
    def access_token() -> str:
        session = _fetch_json(
            "Supabase sign-in",
            Request(
                f"{base_url}/auth/v1/token?grant_type=password",
                data=json.dumps(credentials).encode("utf-8"),
                headers={"apikey": key, "Content-Type": "application/json"},
                method="POST",
            ),
        )
        return session["access_token"]

    def read(query: str) -> list[dict[str, Any]]:
        # Row Level Security leaves only the owner's own rows.
        return _fetch_json(
            "Supabase",
            Request(
                f"{base_url}/rest/v1/{query}",
                headers={"apikey": key, "Authorization": f"Bearer {access_token()}"},
            ),
        )

    return read


def morning_checks(now: datetime) -> list[Check]:
    read = owner_reader()
    fields = ",".join(dict.fromkeys(["day", *GARMIN_FIELDS, *WORN_FIELDS]))
    since = now.astimezone(LONDON).date() - GARMIN_HISTORY
    return [
        Check(
            "source", lambda: broken_sources(read("sync_runs?select=source,last_succeeded_at"), now)
        ),
        Check(
            "field",
            lambda: missing_fields(
                read(f"daily_health_metrics?select={fields}&day=gte.{since}"), now
            ),
        ),
        Check(
            "token",
            lambda: expiring_tokens(
                read("github_accounts?select=id,label,token_expires_at&order=display_order"), now
            ),
        ),
    ]


def site_check(now: datetime) -> Check | None:
    """Whether the Public site loads, with its published data. None when its address is not set,
    which must not stop the other checks."""
    if not os.getenv("PUBLIC_SITE_URL", "").strip():
        print("The public site was not checked: PUBLIC_SITE_URL is not set.")
        return None

    address = _setting("PUBLIC_SITE_URL")
    try:
        parts = urlsplit(address)
        is_valid = parts.scheme in {"http", "https"} and bool(parts.hostname)
    except ValueError:
        is_valid = False
    if not is_valid or parts.path.strip("/") or parts.query or parts.fragment:
        raise CheckerError("PUBLIC_SITE_URL must be the site's address with no path.")

    # Some hosts refuse Python's own user agent.
    headers = {"Cache-Control": "no-cache", "User-Agent": "personal-observability-checker"}
    base_url = _reachable(address)
    if urlsplit(base_url).hostname != parts.hostname:
        # The dev server refuses a host name it does not know, such as Docker's.
        headers["Host"] = parts.netloc
    # A shared cache may keep the page for five minutes, but has no copy of a new address.
    request = Request(f"{base_url}/?check={int(now.timestamp())}", headers=headers)

    def find() -> list[Problem]:
        try:
            _, answer_headers = _fetch("The public site", request)
        except CheckerError as error:
            print(error)
            return [Problem("home", "Public site", "the page does not load")]
        # A page without the header is not ours, such as a host's own error page.
        if answer_headers.get(SITE_DATA_HEADER) != SITE_DATA_READ:
            return [Problem("home", "Public site", "the page loads without its published data")]
        return []

    return Check("site", find, is_hourly=True, finds_needed=2)


def state_file() -> StateFile:
    path = Path(os.getenv("CHECKER_STATE_FILE", "/data/checker-state.json"))
    if os.getenv("RAILWAY_ENVIRONMENT_NAME"):
        # Without a volume the state is lost after each run, and every message repeats hourly.
        mount = os.getenv("RAILWAY_VOLUME_MOUNT_PATH")
        if not mount or not path.resolve().is_relative_to(Path(mount).resolve()):
            raise CheckerError("CHECKER_STATE_FILE must be on a Railway volume mounted at /data.")
    return StateFile(path)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Message the owner when something of Personal Observability stops working."
    )
    subcommands = parser.add_subparsers(dest="command", required=True)
    subcommands.add_parser("run", help="Do the checks that are due, then ping.")
    subcommands.add_parser("test-message", help="Send a test message to the ntfy topic now.")
    subcommands.add_parser("test", help="Run the unit tests.")
    command = parser.parse_args().command

    try:
        if command == "run":
            now = utc_now()
            site = site_check(now)
            checks = [*([site] if site else []), *morning_checks(now)]
            return 0 if run(now, checks, state_file(), ntfy_sender(), pinger()) else 1
        if command == "test-message":
            ntfy_sender()("Test message from the checker")
            print("ntfy took the test message.")
            return 0
        suite = unittest.defaultTestLoader.discover(
            str(Path(__file__).parent), pattern="test_checker.py"
        )
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    except CheckerError as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    except Exception as error:
        # Name the failure without its message, which could quote a request.
        print(f"The checker failed unexpectedly: {type(error).__name__}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
