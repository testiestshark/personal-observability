"""Goodreads shelf sync for Personal Observability.

It reads the owner's public shelf widget, which needs no Goodreads login, and signs in to
Supabase as the app user, so its writes pass through the same Row Level Security policies
as browser requests. The profile id is private configuration: no message may contain it.
"""

from __future__ import annotations

import argparse
import getpass
import json
import os
import re
import secrets
import stat
import sys
import time
import unittest
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo


LONDON = ZoneInfo("Europe/London")
SOURCE = "goodreads"
WIDGET_URL = "https://www.goodreads.com/review/custom_widget"
WIDGET_SETTINGS = {
    # The most Goodreads sends. `widget_limit` in sync_reading_shelves must match.
    "num_books": "100",
    "cover_size": "medium",
    "show_author": "1",
    "show_cover": "1",
    "show_rating": "1",
    "show_review": "0",
    "show_tags": "0",
    "show_title": "1",
}
CURRENTLY_READING = "currently-reading"
READ = "read"
# The most recently finished first, so on a shelf of over 100 books a new finish is among those sent.
SHELF_ORDER = {READ: {"sort": "date_read", "order": "d"}}
COVER_HOSTS = (".gr-assets.com", ".goodreads.com", ".media-amazon.com")
CONNECTION_ATTEMPTS = 4
CONNECTION_BACKOFF_SECONDS = 1


class SyncError(RuntimeError):
    """An actionable sync failure safe to print without leaking private values."""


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


# A book as the database function takes it.
Book = dict[str, str | float | None]

WIDGET_CODE = re.compile(r"var widget_code = '((?:[^'\\]|\\.)*)'\s*var widget_div\b", re.DOTALL)
JS_ESCAPE = re.compile(r"\\(.)", re.DOTALL)
JS_ESCAPED = {"n": "\n", "r": "\r", "\\": "\\", "/": "/", '"': '"', "'": "'", "`": "`", "$": "$"}
WIDGET_CLASS = re.compile(r"gr_custom_([a-z_]+)_(\d+)")
# The parts of a widget that hold content, and the two that only hold other parts.
CONTENT_SECTIONS = {"header", "book_container", "rating", "title", "author", "review", "tags"}
WRAPPER_SECTIONS = {"container", "each_container"}
REVIEW_PATH = re.compile(r"/review/show/(\d+)")
LIST_PATH = re.compile(r"/review/list/(\d+)(?:-|$)")
STAR = re.compile(r"/gr_flat_red_star_(active|75pct|50pct|25pct|inactive)\.png$")
STAR_VALUE = {"active": 1.0, "75pct": 0.75, "50pct": 0.5, "25pct": 0.25, "inactive": 0.0}
COVER_BOOK_ID = re.compile(r"/books/\d+[a-z]*/(\d+)\.")
# "._SX98_" asks the image server for a cover 98 pixels wide. Without it, it sends full size.
COVER_SIZE = re.compile(r"\._S[A-Z]\d+_(?=\.\w+$)")


def _unreadable(reason: str) -> SyncError:
    return SyncError(f"The Goodreads shelf could not be read: {reason}. Nothing was changed.")


def _widget_html(response: str) -> str:
    """The HTML inside the widget's JavaScript string."""
    match = WIDGET_CODE.search(response)
    if not match:
        raise _unreadable("the response is not a complete widget")

    def unescape(escape: re.Match[str]) -> str:
        if escape[1] not in JS_ESCAPED:
            raise _unreadable("the response has an unknown escape")
        return JS_ESCAPED[escape[1]]

    return JS_ESCAPE.sub(unescape, match[1])


def _cover(address: str) -> tuple[str | None, str | None]:
    """A cover's full-size address and the book id in it. Goodreads' placeholder is no cover."""
    url = urlsplit(address)
    if (
        url.scheme != "https"
        or not (url.hostname or "").endswith(COVER_HOSTS)
        or "/nophoto/" in url.path
    ):
        return None, None
    book_id = COVER_BOOK_ID.search(url.path)
    return COVER_SIZE.sub("", address), book_id[1] if book_id else None


def _rating(stars: list[str]) -> float | None:
    """The owner's stars, in quarters, from the five images. None at all is unrated."""
    found = [STAR.search(star) for star in stars]
    if len(found) != 5 or not all(found):
        raise _unreadable("a rating is not five known stars")
    return sum(STAR_VALUE[star[1]] for star in found if star) or None


class _WidgetParser(HTMLParser):
    """Collects a widget's shelf address and its books, by the class of each <div>."""

    def __init__(self) -> None:
        super().__init__()
        self.widget_id: str | None = None
        self.shelf_address = ""
        self.books: list[dict[str, str]] = []
        # The star images of each book, in step with `books`.
        self.stars: list[list[str]] = []
        # Every review linked to, in or out of a book the parser recognised.
        self.review_ids: set[str] = set()
        # Whether the widget held anything outside the parts and footer Goodreads is known to send.
        self.unrecognised = False
        self._section: str | None = None
        self._in_link = False
        self._in_footer = False

    def _check_place(self) -> None:
        """Note content that is in no known part, such as an error message."""
        if self._section not in CONTENT_SECTIONS and not self._in_footer:
            self.unrecognised = True

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = {name: value or "" for name, value in attrs}
        if match := WIDGET_CLASS.fullmatch(values.get("class", "")):
            self._section = match[1]
            if self._section not in CONTENT_SECTIONS | WRAPPER_SECTIONS:
                self.unrecognised = True
            elif self._section == "container":
                self.widget_id = match[2]
            elif self._section == "each_container":
                self.books.append({"id": "", "title": "", "author": "", "cover": ""})
                self.stars.append([])
            elif self._section in ("title", "author") and self.books:
                # A second one would belong to a book whose start was not recognised.
                self.unrecognised |= bool(self.books[-1][self._section])
        elif tag == "center":
            self._in_footer = True
        elif tag == "a":
            self._in_link = True
            self._check_place()
            address = values.get("href", "")
            if self._section == "header":
                self.shelf_address = address
            if review := REVIEW_PATH.fullmatch(urlsplit(address).path):
                self.review_ids.add(review[1])
                if self.books and self._section == "title":
                    self.books[-1]["id"] = review[1]
        elif tag == "img" and self.books and self._section == "book_container":
            self.books[-1]["cover"] = values.get("src", "")
        elif tag == "img" and self.stars and self._section == "rating":
            self.stars[-1].append(values.get("src", ""))

    def handle_endtag(self, tag: str) -> None:
        if tag == "a":
            self._in_link = False
        elif tag in ("div", "h2"):
            self._section = None

    def handle_data(self, data: str) -> None:
        if data.strip():
            self._check_place()
        if self.books and self._in_link and self._section in ("title", "author"):
            self.books[-1][self._section] += data


def parse_shelf(
    response: str, shelf: str, profile_id: str, widget_id: str
) -> list[Book]:
    """The books of a widget response, in Goodreads' order. An empty shelf is a real answer.

    Storing a shelf deletes the books missing from it, so anything short of a full reading
    of the right shelf is an error: a book that cannot be read, anything in the widget the
    parser does not recognise, or a widget for another shelf, profile or widget id.
    """
    widget = _WidgetParser()
    widget.feed(_widget_html(response))
    widget.close()

    if widget.widget_id is None:
        raise _unreadable("the profile is unknown or private, or the format has changed")
    address = urlsplit(widget.shelf_address)
    owner = LIST_PATH.match(address.path)
    if widget.widget_id != widget_id or not owner or owner[1] != profile_id:
        raise _unreadable("the response is for a different widget or profile")
    if parse_qs(address.query).get("shelf") != [shelf]:
        raise _unreadable(f"the response is for a different shelf than {shelf}")

    if widget.unrecognised:
        raise _unreadable("the widget holds something unrecognised, so its format has changed")

    books: list[Book] = []
    for number, (found, stars) in enumerate(zip(widget.books, widget.stars), start=1):
        title, author = (" ".join(found[name].split()) for name in ("title", "author"))
        if not (found["id"] and title and author):
            raise _unreadable(f"book {number} has no id, title or author")
        cover_url, book_id = _cover(found["cover"])
        books.append({
            "goodreads_review_id": found["id"],
            "goodreads_book_id": book_id,
            "title": title,
            "author": author,
            "cover_url": cover_url,
            "rating": _rating(stars),
        })
    if len(books) != len(widget.review_ids):
        raise _unreadable("the books found do not match the books linked to")
    return books


def new_widget_id() -> str:
    """A random ten-digit widget id, so almost certainly one never used before.

    Goodreads saves the settings and the books it first sent for an id, and sends them again
    after the shelf has changed. Only an id it has not seen gets the shelf as it is now.
    """
    return str(1_000_000_000 + secrets.randbelow(1_000_000_000))


class GoodreadsClient:
    """Reads one profile's shelves from the public widget."""

    def __init__(self, profile_id: str, open_url: Callable[..., Any] = urlopen) -> None:
        self._profile_id = profile_id
        self._open_url = open_url

    def shelf(self, shelf: str) -> list[Book]:
        widget_id = new_widget_id()
        settings = {**WIDGET_SETTINGS, **SHELF_ORDER.get(shelf, {})}
        query = urlencode({"shelf": shelf, **settings, "widget_id": widget_id})
        request = Request(f"{WIDGET_URL}/{self._profile_id}?{query}", method="GET")
        # The address holds the profile id and an error can quote it, so neither is passed on.
        try:
            with self._open_url(request, timeout=30) as response:
                text = response.read().decode("utf-8")
        except HTTPError as error:
            raise SyncError(f"Goodreads request failed ({error.code}).") from None
        except OSError as error:
            raise SyncError(f"Could not reach Goodreads ({type(error).__name__}).") from None
        except UnicodeDecodeError:
            raise _unreadable("the response is not text") from None
        return parse_shelf(text, shelf, self._profile_id, widget_id)


def goodreads_profile_id() -> str:
    value = os.getenv("GOODREADS_PROFILE_ID", "").strip()
    if not re.fullmatch(r"[0-9]+", value):
        raise SyncError(
            "GOODREADS_PROFILE_ID must be set to the number in the Goodreads profile address, "
            "in .env.local or Railway variables."
        )
    return value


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
        # odd connection. Every call here is idempotent, and an HTTP error response is a
        # real answer, never retried.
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
            raise SyncError("App session is missing. Run the Goodreads setup command first.")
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

    @staticmethod
    def _user_id(session: dict[str, Any]) -> str:
        user = session.get("user")
        user_id = user.get("id") if isinstance(user, dict) else None
        if not isinstance(user_id, str) or not user_id:
            raise SyncError("The cached app session has no user id. Run setup again.")
        return user_id

    def record_sync_run(self, succeeded_at: str, session: dict[str, Any]) -> None:
        """Stamp this owner's Goodreads heartbeat; only a fully successful run calls this."""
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

    def sync_shelves(
        self, shelves: dict[str, list[Book]], day: str, session: dict[str, Any]
    ) -> None:
        """Store every shelf in a single transaction. `day` is the Local day of the run."""
        self._request(
            "POST",
            "/rest/v1/rpc/sync_reading_shelves",
            {"p_shelves": shelves, "p_day": day},
            access_token=self._access_token(session),
        )


def configuration() -> SupabaseSession:
    raw_url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY")
    if not raw_url or not key:
        raise SyncError("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required in .env.local.")

    in_docker = os.getenv("GOODREADS_SYNC_IN_DOCKER", "").lower() == "true"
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
    supabase.login(app_email, app_password)
    state = "configured" if os.getenv("GOODREADS_PROFILE_ID", "").strip() else "missing"
    print("Setup complete.")
    print(f"Goodreads profile id: {state}.")


def local_day(now: datetime) -> str:
    """The London date at `now`, which a book first seen on `read` was finished on."""
    return now.astimezone(LONDON).date().isoformat()


def run_sync(
    supabase: Any, goodreads: GoodreadsClient, session: dict[str, Any], now: datetime
) -> None:
    """Store the shelves, then stamp the heartbeat.

    Every shelf is read in full before anything is written, so one that cannot be read
    changes nothing and leaves the heartbeat to go Stale. `read` is read last: a book
    finished between the two requests is then on both, and not on neither.
    """
    shelves = {shelf: goodreads.shelf(shelf) for shelf in (CURRENTLY_READING, READ)}
    supabase.sync_shelves(shelves, local_day(now), session)
    supabase.record_sync_run(now.isoformat(), session)
    for shelf, books in shelves.items():
        print(f"Synced {len(books)} book(s) on {shelf}.")


def sync() -> None:
    supabase = configuration()
    goodreads = GoodreadsClient(goodreads_profile_id())
    session = session_for_sync(supabase)
    run_sync(supabase, goodreads, session, datetime.now(timezone.utc))


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Sync Goodreads shelves into Personal Observability."
    )
    subcommands = parser.add_subparsers(dest="command", required=True)
    subcommands.add_parser("setup", help="Sign in once to the app and store its session.")
    subcommands.add_parser("sync", help="Store the currently-reading and read shelves.")
    subcommands.add_parser("test", help="Run the worker unit tests.")
    args = parser.parse_args()

    try:
        if args.command == "setup":
            setup()
        elif args.command == "sync":
            sync()
        else:
            suite = unittest.defaultTestLoader.discover(
                str(Path(__file__).parent), pattern="test_goodreads_sync.py"
            )
            return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    except (SyncError, KeyboardInterrupt) as error:
        message = "Cancelled." if isinstance(error, KeyboardInterrupt) else str(error)
        print(f"Error: {message}", file=sys.stderr)
        return 1
    except Exception as error:
        # Name the failure without its message, which could quote a request.
        print(f"Goodreads sync failed unexpectedly: {type(error).__name__}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
