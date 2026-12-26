"""Hevy workout sync for Personal Observability.

The worker deliberately authenticates to Supabase as the app user. Its writes
therefore pass through the same Row Level Security policies as browser requests;
it never receives the service-role key. It only ever reads from Hevy: the key can
also overwrite the owner's real training log, so no other HTTP method is sent.
"""

from __future__ import annotations

import argparse
import getpass
import json
import os
import stat
import sys
import time
import unittest
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo


SOURCE = "hevy"
PROVIDER = "hevy_public_api"
ACTIVITY_TYPE = "strength_training"
HEVY_BASE_URL = "https://api.hevyapp.com"
PAGE_SIZE = 10
SYNC_WINDOW = timedelta(days=7)
BACKFILL_SINCE = "1970-01-01T00:00:00Z"
PROGRESS_EVERY = 50
CONNECTION_ATTEMPTS = 4
CONNECTION_BACKOFF_SECONDS = 1
LONDON = ZoneInfo("Europe/London")
# The set fields a workout's totals are built from. Hevy sends every one of them on
# every set, with a null weight or reps when it does not apply (the weight of an
# unloaded dip). A key no counted set carries, or a value that cannot be read, means
# Hevy changed its format, not that it was zero.
TOTALS_FIELDS = ("type", "weight_kg", "reps")


class SyncError(RuntimeError):
    """An actionable sync failure safe to print without leaking secrets."""


def docker_host_url(value: str, in_docker: bool) -> str:
    """Make a host-local Supabase URL reachable from the worker container."""
    if not in_docker:
        return value.rstrip("/")

    parsed = urlsplit(value)
    if parsed.hostname not in {"127.0.0.1", "localhost"}:
        return value.rstrip("/")

    port = f":{parsed.port}" if parsed.port else ""
    return urlunsplit(
        (parsed.scheme, f"host.docker.internal{port}", parsed.path, parsed.query, parsed.fragment)
    ).rstrip("/")


def sync_since(now: datetime) -> str:
    """The start of the hourly run's window, in the form Hevy documents."""
    since = (now - SYNC_WINDOW).astimezone(timezone.utc)
    return since.strftime("%Y-%m-%dT%H:%M:%SZ")


def _instant(value: Any) -> datetime | None:
    """Parse a Hevy ISO 8601 timestamp as an aware UTC instant.

    Hevy uses `+00:00` for start/end times and `Z` with milliseconds for
    created/updated times, so neither suffix is assumed.
    """
    if not isinstance(value, str) or not value.strip():
        return None
    candidate = value.strip()
    if candidate.endswith(("Z", "z")):
        candidate = candidate[:-1] + "+00:00"
    try:
        instant = datetime.fromisoformat(candidate)
    except ValueError:
        return None
    if instant.tzinfo is None:
        instant = instant.replace(tzinfo=timezone.utc)
    return instant.astimezone(timezone.utc)


def _number(value: Any) -> float | None:
    """Return a finite non-negative number, or None when missing or invalid."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if value != value or value in {float("inf"), float("-inf")} or value < 0:
        return None
    return float(value)


def _text(value: Any) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


def _is_list_of_dicts(value: Any) -> bool:
    return isinstance(value, list) and all(isinstance(item, dict) for item in value)


def _rejection_reason(workout: Any) -> str | None:
    """Why the workout must not be written, or None if it can be.

    Writing a workout replaces its stored exercises and sets, so one whose lists cannot
    be read would wipe them. An empty list is a real answer and is fine.
    """
    if not isinstance(workout, dict):
        return "the event has no workout"
    if not _text(workout.get("id")):
        return "the workout has no id"
    if not _instant(workout.get("start_time")):
        return "no readable start_time"
    if not isinstance(workout.get("exercises"), list):
        return "no readable exercises list"
    for exercise in workout["exercises"]:
        if not isinstance(exercise, dict) or not _is_list_of_dicts(exercise.get("sets")):
            return "an exercise has no readable sets list"
    return None


def _sets(workout: dict[str, Any]) -> list[dict[str, Any]]:
    return [item for exercise in workout["exercises"] for item in exercise["sets"]]


def _non_warmup_sets(sets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [item for item in sets if item.get("type") != "warmup"]


def _readable(name: str, item: dict[str, Any]) -> bool:
    """Whether a totals field the set carries has a value the worker understands."""
    if name == "type":
        return _text(item[name]) is not None
    return item[name] is None or _number(item[name]) is not None


def _unusable_set_fields(workout: dict[str, Any]) -> list[str]:
    """The totals fields that the workout's totals cannot be built from.

    A field is unusable when no set carries it, or any set carries a value that cannot
    be read. Weight and reps are judged on non-warmup sets only, as warmups add to neither.
    """
    sets = _sets(workout)
    unusable = []
    for name in TOTALS_FIELDS:
        counted = sets if name == "type" else _non_warmup_sets(sets)
        carrying = [item for item in counted if name in item]
        if (counted and not carrying) or not all(_readable(name, item) for item in carrying):
            unusable.append(name)
    return unusable


def _in_hevy_order(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """A Hevy list ordered by its items' `index` (list order if absent)."""
    return sorted(
        items,
        key=lambda item: (
            item["index"]
            if isinstance(item.get("index"), int) and not isinstance(item["index"], bool)
            else float("inf")
        ),
    )


def _planned_set(position: int, item: dict[str, Any]) -> dict[str, Any]:
    reps = _number(item.get("reps"))
    # An unknown type is passed on untouched: the database rejects the workout
    # rather than the worker silently guessing what a new Hevy set type means.
    set_type = _text(item.get("type")) or "normal"
    return {
        "position": position,
        "type": set_type,
        "weight_kg": _number(item.get("weight_kg")),
        "reps": None if reps is None else round(reps),
        "rpe": _number(item.get("rpe")),
        "distance_meters": _number(item.get("distance_meters")),
        "duration_seconds": _number(item.get("duration_seconds")),
        "custom_metric": _number(item.get("custom_metric")),
    }


def _planned_exercises(workout: dict[str, Any]) -> list[dict[str, Any]]:
    """Exercises and sets with gap-free positions; `set.index` restarts per exercise."""
    exercises: list[dict[str, Any]] = []
    for position, exercise in enumerate(_in_hevy_order(workout["exercises"])):
        superset_id = exercise.get("superset_id")
        exercises.append({
            "position": position,
            "title": _text(exercise.get("title")),
            "exercise_template_id": _text(exercise.get("exercise_template_id")),
            "notes": exercise["notes"] if isinstance(exercise.get("notes"), str) else None,
            "superset_id": (
                superset_id
                if isinstance(superset_id, int) and not isinstance(superset_id, bool)
                else None
            ),
            "sets": [
                _planned_set(set_position, item)
                for set_position, item in enumerate(_in_hevy_order(exercise["sets"]))
            ],
        })
    return exercises


def _fitness_activity(
    workout: dict[str, Any], user_id: str, synced_at: str
) -> tuple[dict[str, Any], list[str]]:
    """The row for a workout with no `_rejection_reason`, and its unusable set fields."""
    started = _instant(workout["start_time"])
    ended = _instant(workout.get("end_time"))
    duration = (ended - started).total_seconds() if ended else None
    if duration is not None and duration < 0:
        duration = None

    sets = _sets(workout)
    non_warmup_sets = _non_warmup_sets(sets)
    total_reps = 0.0
    total_volume = 0.0
    for item in non_warmup_sets:
        reps = _number(item.get("reps"))
        weight = _number(item.get("weight_kg"))
        if reps is not None:
            total_reps += reps
            if weight is not None:
                total_volume += weight * reps

    unusable = _unusable_set_fields(workout)
    # A total built from an unusable field is unknown, and a stored number would hide that.
    active_sets_known = "type" not in unusable
    reps_known = active_sets_known and "reps" not in unusable
    volume_known = reps_known and "weight_kg" not in unusable

    row = {
        "user_id": user_id,
        "source": SOURCE,
        "provider": PROVIDER,
        "external_id": _text(workout["id"]),
        "activity_name": _text(workout.get("title")),
        "activity_type": ACTIVITY_TYPE,
        "local_day": started.astimezone(LONDON).date().isoformat(),
        "started_at": started.isoformat(),
        "duration_seconds": duration,
        "calories_kcal": None,
        "average_heart_rate_bpm": None,
        "maximum_heart_rate_bpm": None,
        "total_sets": len(sets),
        "active_sets": len(non_warmup_sets) if active_sets_known else None,
        "total_reps": round(total_reps) if reps_known else None,
        "total_volume_kg": total_volume if volume_known else None,
        "synced_at": synced_at,
        "exercises": _planned_exercises(workout),
    }
    return row, unusable


def _operation(event: Any, user_id: str, synced_at: str) -> dict[str, Any]:
    """The one operation a Hevy event asks for; a `reject` if it cannot be used."""
    kind = event.get("type") if isinstance(event, dict) else None
    if kind == "updated":
        workout = event.get("workout")
        if reason := _rejection_reason(workout):
            external_id = _text(workout.get("id")) if isinstance(workout, dict) else None
            return {"op": "reject", "external_id": external_id, "reason": reason}
        row, unusable = _fitness_activity(workout, user_id, synced_at)
        return {"op": "replace", "activity": row, "unusable_fields": unusable}
    if kind == "deleted":
        external_id = _text(event.get("id"))
        if external_id:
            return {"op": "delete", "external_id": external_id}
        return {"op": "reject", "external_id": None, "reason": "the deleted event has no id"}
    return {"op": "reject", "external_id": None, "reason": "unknown event type"}


def _external_id(operation: dict[str, Any]) -> str | None:
    if operation["op"] == "replace":
        return operation["activity"]["external_id"]
    return operation["external_id"]


def plan_operations(
    events: Any, user_id: str, synced_at: str
) -> list[dict[str, Any]]:
    """Turn Hevy workout events into ordered write operations.

    A `replace` operation's activity is the fitness activity plus its nested
    `exercises` and `sets`; the database replaces them as one unit.

    Hevy lists events newest first, so they are applied oldest first: a delete
    after an update wins, and so does an update after a delete. A workout that
    repeats keeps only its latest operation. An `updated` event becomes
    `{"op": "replace", "activity": row, "unusable_fields": names}`, where the names are
    set fields the totals could not be built from, and a `deleted` event becomes
    `{"op": "delete", "external_id": id}`. An event the worker cannot use becomes
    `{"op": "reject", "external_id": id or None, "reason": text}`: nothing is written,
    and the run fails rather than losing a workout unnoticed. The local day is the
    London calendar day of `start_time`, never `created_at`: most of the history
    shares one bulk-import creation time.
    """
    if not isinstance(events, list):
        raise SyncError("Hevy returned an unexpected workout events response.")

    latest: dict[str, dict[str, Any]] = {}
    rejected: dict[str | int, dict[str, Any]] = {}
    for number, event in enumerate(reversed(events)):
        operation = _operation(event, user_id, synced_at)
        external_id = _external_id(operation)
        if operation["op"] == "reject":
            # Kept apart so it does not discard an older event that can be used. One
            # that names no workout is keyed by its number, as it repeats nothing.
            rejected[external_id or number] = operation
            continue
        rejected.pop(external_id, None)
        # Re-insert so the surviving operation sits at its own event's position.
        latest.pop(external_id, None)
        latest[external_id] = operation

    return [*latest.values(), *rejected.values()]


class HevyClient:
    """A GET-only client for Hevy's public API."""

    def __init__(
        self,
        api_key: str,
        base_url: str = HEVY_BASE_URL,
        open_url: Callable[..., Any] = urlopen,
    ) -> None:
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._open_url = open_url

    def _scrub(self, text: str) -> str:
        return text.replace(self._api_key, "[redacted]") if self._api_key else text

    def _get(self, path: str, query: dict[str, Any]) -> Any:
        request = Request(
            f"{self._base_url}{path}?{urlencode(query)}",
            headers={"api-key": self._api_key, "Accept": "application/json"},
            method="GET",
        )
        try:
            with self._open_url(request, timeout=30) as response:
                raw = response.read()
        except HTTPError as error:
            detail = error.read().decode("utf-8", errors="replace").strip()[:200]
            raise SyncError(
                f"Hevy request failed ({error.code}): {self._scrub(detail)}"
            ) from None
        except URLError as error:
            raise SyncError(
                f"Could not reach Hevy: {self._scrub(str(error.reason))}"
            ) from None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            raise SyncError("Hevy returned a response that is not JSON.") from None

    def workout_count(self) -> int:
        """Hevy's total number of workouts."""
        body = self._get("/v1/workouts/count", {})
        count = body.get("workout_count") if isinstance(body, dict) else None
        if isinstance(count, bool) or not isinstance(count, int) or count < 0:
            raise SyncError("Hevy returned an unexpected workout count.")
        return count

    def workout_events(
        self, since: str, on_page: Callable[[int, int], None] | None = None
    ) -> list[Any]:
        """Read every page of workout events updated or deleted since `since`."""
        events: list[Any] = []
        page = 1
        while True:
            body = self._get(
                "/v1/workouts/events",
                {"since": since, "page": page, "pageSize": PAGE_SIZE},
            )
            page_count = body.get("page_count") if isinstance(body, dict) else None
            page_events = body.get("events") if isinstance(body, dict) else None
            if (
                isinstance(page_count, bool)
                or not isinstance(page_count, int)
                or not isinstance(page_events, list)
            ):
                raise SyncError("Hevy returned an unexpected workout events page.")
            events.extend(page_events)
            if on_page:
                on_page(page, page_count)
            if page >= page_count:
                return events
            page += 1


def hevy_api_key() -> str:
    key = os.getenv("HEVY_API_KEY", "").strip()
    if not key:
        raise SyncError("HEVY_API_KEY is required in .env.local or Railway variables.")
    return key


def validate_railway_volume(session_path: Path) -> None:
    """Refuse a Railway run that would lose the app session after the container exits."""
    if not os.getenv("RAILWAY_ENVIRONMENT_NAME"):
        return

    raw_mount = os.getenv("RAILWAY_VOLUME_MOUNT_PATH")
    if not raw_mount:
        raise SyncError("Railway requires a persistent volume mounted at /data.")

    mount = Path(raw_mount).resolve()
    try:
        session_path.resolve().relative_to(mount)
    except ValueError as error:
        message = f"SUPABASE_SESSION_FILE must be stored below the Railway volume at {mount}."
        raise SyncError(message) from error


class SupabaseSession:
    def __init__(self, base_url: str, publishable_key: str, session_file: Path) -> None:
        self.base_url = base_url.rstrip("/")
        self.publishable_key = publishable_key
        self.session_file = session_file

    def _request(
        self,
        method: str,
        path: str,
        payload: Any | None = None,
        access_token: str | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> Any:
        body = None if payload is None else json.dumps(payload).encode("utf-8")
        headers = {"apikey": self.publishable_key, "Content-Type": "application/json"}
        if access_token:
            headers["Authorization"] = f"Bearer {access_token}"
        if extra_headers:
            headers.update(extra_headers)

        request = Request(f"{self.base_url}{path}", data=body, headers=headers, method=method)
        # Connection-level failures are retried: Docker Desktop's host gateway drops the
        # odd connection, and a full backfill makes ~500 requests. Every call here is
        # idempotent, and an HTTP error response is a real answer, never retried.
        for attempt in range(CONNECTION_ATTEMPTS):
            try:
                with urlopen(request, timeout=30) as response:
                    raw = response.read()
                break
            except HTTPError as error:
                detail = error.read().decode("utf-8", errors="replace")
                try:
                    parsed = json.loads(detail)
                    detail = parsed.get("message") or parsed.get("msg") or parsed.get("error_description") or detail
                except json.JSONDecodeError:
                    pass
                raise SyncError(f"Supabase request failed ({error.code}): {detail}") from error
            except URLError as error:
                if attempt == CONNECTION_ATTEMPTS - 1:
                    raise SyncError(f"Could not reach Supabase at {self.base_url}: {error.reason}") from error
                time.sleep(CONNECTION_BACKOFF_SECONDS * (attempt + 1))

        return json.loads(raw) if raw else None

    def _save(self, session: dict[str, Any]) -> None:
        self.session_file.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.session_file.with_suffix(".tmp")
        temporary.write_text(json.dumps(session), encoding="utf-8")
        temporary.chmod(stat.S_IRUSR | stat.S_IWUSR)
        temporary.replace(self.session_file)

    def login(self, email: str, password: str) -> dict[str, Any]:
        session = self._request(
            "POST",
            "/auth/v1/token?grant_type=password",
            {"email": email, "password": password},
        )
        if not isinstance(session, dict) or not session.get("refresh_token"):
            raise SyncError("Supabase login succeeded without returning a reusable session.")
        self._save(session)
        return session

    def load(self) -> dict[str, Any]:
        if not self.session_file.exists():
            raise SyncError("App session is missing. Run the Hevy setup command first.")
        try:
            session = json.loads(self.session_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise SyncError("The cached app session is unreadable. Run setup again.") from error
        if not isinstance(session, dict):
            raise SyncError("The cached app session is invalid. Run setup again.")
        return session

    def active(self) -> dict[str, Any]:
        session = self.load()
        expires_at = session.get("expires_at", 0)
        if isinstance(expires_at, (int, float)) and expires_at > time.time() + 60:
            return session

        refresh_token = session.get("refresh_token")
        if not isinstance(refresh_token, str) or not refresh_token:
            raise SyncError("The app refresh token is missing. Run setup again.")
        refreshed = self._request(
            "POST",
            "/auth/v1/token?grant_type=refresh_token",
            {"refresh_token": refresh_token},
        )
        if not isinstance(refreshed, dict):
            raise SyncError("Supabase did not return a valid refreshed session.")
        self._save(refreshed)
        return refreshed

    def _access_token(self, session: dict[str, Any]) -> str:
        access_token = session.get("access_token")
        if not isinstance(access_token, str) or not access_token:
            raise SyncError("The cached app access token is missing. Run setup again.")
        return access_token

    def delete_activity(self, external_id: str, session: dict[str, Any]) -> None:
        """Hard-delete one Hevy workout. Exercises and sets cascade; a missing row is fine."""
        query = urlencode(
            {
                "source": f"eq.{SOURCE}",
                "external_id": f"eq.{external_id}",
                "user_id": f"eq.{self._user_id(session)}",
            }
        )
        self._request(
            "DELETE",
            f"/rest/v1/fitness_activities?{query}",
            access_token=self._access_token(session),
            extra_headers={"Prefer": "return=minimal"},
        )

    @staticmethod
    def _user_id(session: dict[str, Any]) -> str:
        user = session.get("user")
        user_id = user.get("id") if isinstance(user, dict) else None
        if not isinstance(user_id, str) or not user_id:
            raise SyncError("The cached app session has no user id. Run setup again.")
        return user_id

    def record_sync_run(self, succeeded_at: str, session: dict[str, Any]) -> None:
        """Stamp this owner's Hevy heartbeat; only a fully successful run calls this."""
        self._request(
            "POST",
            "/rest/v1/sync_runs?" + urlencode({"on_conflict": "user_id,source"}),
            {
                "user_id": self._user_id(session),
                "source": SOURCE,
                "last_succeeded_at": succeeded_at,
            },
            access_token=self._access_token(session),
            extra_headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
        )

    def replace_workout(self, row: dict[str, Any], session: dict[str, Any]) -> None:
        """Store one workout, its exercises and its sets in a single transaction."""
        access_token = self._access_token(session)
        self._request(
            "POST",
            "/rest/v1/rpc/replace_fitness_workout",
            {"payload": row},
            access_token=access_token,
        )


def configuration() -> SupabaseSession:
    raw_url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY")
    if not raw_url or not key:
        raise SyncError("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required in .env.local.")

    in_docker = os.getenv("HEVY_SYNC_IN_DOCKER", "").lower() == "true"
    base_url = docker_host_url(raw_url, in_docker)
    session_path = Path(os.getenv("SUPABASE_SESSION_FILE", "/data/supabase-session.json"))
    validate_railway_volume(session_path)
    return SupabaseSession(base_url, key, session_path)


def app_environment() -> str:
    value = os.getenv("PERSONAL_OBSERVABILITY_ENVIRONMENT", "local").strip().lower()
    return value if value in {"local", "live"} else "configured"


def session_for_sync(supabase: SupabaseSession) -> dict[str, Any]:
    """Use dedicated runtime credentials when configured, otherwise reuse the cache."""
    app_email = os.getenv("PERSONAL_OBSERVABILITY_APP_EMAIL", "").strip()
    app_password = os.getenv("PERSONAL_OBSERVABILITY_APP_PASSWORD", "")
    if bool(app_email) != bool(app_password):
        raise SyncError(
            "PERSONAL_OBSERVABILITY_APP_EMAIL and "
            "PERSONAL_OBSERVABILITY_APP_PASSWORD must be configured together."
        )
    if app_email and app_password:
        return supabase.login(app_email, app_password)
    return supabase.active()


def setup() -> None:
    supabase = configuration()
    print(f"Sign in to the {app_environment()} Personal Observability app account.")
    app_email = input("App email: ").strip()
    app_password = getpass.getpass("App password: ")
    try:
        session = supabase.login(app_email, app_password)
    finally:
        del app_password

    user = session.get("user")
    identity = user.get("email") if isinstance(user, dict) else app_email
    key_state = "configured" if os.getenv("HEVY_API_KEY", "").strip() else "missing"
    print(f"Setup complete for {identity}.")
    print(f"Hevy API key: {key_state}.")


@dataclass
class ApplyResult:
    replaced: int = 0
    deleted: int = 0
    failures: list[str] = field(default_factory=list)

    def raise_for_failures(self) -> None:
        if self.failures:
            raise SyncError("Some Hevy events were not stored in full.\n" + "\n".join(self.failures))


def apply_operations(
    supabase: Any,
    session: dict[str, Any],
    operations: list[dict[str, Any]],
    progress: Callable[[str], None] | None = None,
    every: int = PROGRESS_EVERY,
) -> ApplyResult:
    """Write planned operations in order. One bad workout must not hold back the rest.

    A workout with unusable set fields is still written, with unknown totals, but
    counts as a failure so the run reports it. A rejected event writes nothing, so
    what was stored earlier stays, and is a failure too.
    """
    result = ApplyResult()
    for done, operation in enumerate(operations, start=1):
        external_id = _external_id(operation)
        try:
            if operation["op"] == "reject":
                subject = f"workout {external_id}" if external_id else "a Hevy event"
                result.failures.append(f"{subject}: not stored; {operation['reason']}")
            elif operation["op"] == "replace":
                supabase.replace_workout(operation["activity"], session)
                result.replaced += 1
                if unusable := operation.get("unusable_fields"):
                    result.failures.append(
                        f"workout {external_id}: "
                        f"stored with unknown totals; missing or unreadable: {', '.join(unusable)}"
                    )
            else:
                supabase.delete_activity(external_id, session)
                result.deleted += 1
        except SyncError as error:
            result.failures.append(f"workout {external_id}: {error}")
        if progress and (done % every == 0 or done == len(operations)):
            progress(f"Wrote {done} of {len(operations)} workout(s).")
    return result


def run_sync(
    supabase: Any, hevy: Any, session: dict[str, Any], now: datetime
) -> None:
    """Apply the last window of Hevy events, then stamp the heartbeat.

    The heartbeat is written only after every operation succeeded, so a failed
    run (revoked key, lapsed Pro, a rejected write, data the worker cannot
    read) leaves the time stale.
    """
    user_id = SupabaseSession._user_id(session)
    events = hevy.workout_events(sync_since(now))
    operations = plan_operations(events, user_id, now.isoformat())
    result = apply_operations(supabase, session, operations)
    if not result.failures:
        supabase.record_sync_run(now.isoformat(), session)
    print(
        f"Synced {result.replaced} Hevy workout(s) and removed {result.deleted} "
        f"from {len(events)} event(s)."
    )
    result.raise_for_failures()


def backfill() -> None:
    """Load the full Hevy history with the same planner and writes as `sync`; safe to rerun."""
    supabase = configuration()
    hevy = HevyClient(hevy_api_key())
    session = session_for_sync(supabase)
    user_id = SupabaseSession._user_id(session)

    now = datetime.now(timezone.utc)
    hevy_total = hevy.workout_count()
    print(f"Hevy reports {hevy_total} workout(s).")
    events = hevy.workout_events(
        BACKFILL_SINCE,
        on_page=lambda page, count: print(f"Read page {page} of {count}."),
    )
    operations = plan_operations(events, user_id, now.isoformat())
    result = apply_operations(supabase, session, operations, progress=print)
    print(
        f"Backfilled {result.replaced} Hevy workout(s) and removed {result.deleted} "
        f"from {len(events)} event(s); Hevy reports {hevy_total}."
    )
    result.raise_for_failures()


def sync() -> None:
    supabase = configuration()
    hevy = HevyClient(hevy_api_key())
    session = session_for_sync(supabase)
    run_sync(supabase, hevy, session, datetime.now(timezone.utc))


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Sync Hevy workouts into Personal Observability."
    )
    subcommands = parser.add_subparsers(dest="command", required=True)
    subcommands.add_parser("setup", help="Sign in once to the app and store its session.")
    subcommands.add_parser("sync", help="Replace workouts updated in the last 7 days, with their exercises and sets.")
    subcommands.add_parser("backfill", help="Load the full Hevy history. Safe to rerun.")
    subcommands.add_parser("test", help="Run the worker unit tests.")
    args = parser.parse_args()

    try:
        if args.command == "setup":
            setup()
        elif args.command == "sync":
            sync()
        elif args.command == "backfill":
            backfill()
        else:
            suite = unittest.defaultTestLoader.discover(
                str(Path(__file__).parent), pattern="test_hevy_sync.py"
            )
            return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    except (SyncError, KeyboardInterrupt) as error:
        message = "Cancelled." if isinstance(error, KeyboardInterrupt) else str(error)
        print(f"Error: {message}", file=sys.stderr)
        return 1
    except Exception as error:
        # Name the failure without its message, which could quote a request.
        print(f"Hevy sync failed unexpectedly: {type(error).__name__}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
