import csv
import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit

import goodreads_sync
from goodreads_sync import (
    GoodreadsClient,
    SupabaseSession,
    SyncError,
    configuration,
    goodreads_profile_id,
    local_day,
    parse_export,
    parse_shelf,
    plan_import,
    run_import,
    run_sync,
    session_for_sync,
    target_database,
    validate_railway_volume,
)

# Everything below is invented: the profile, the review ids and the books.
PROFILE = "1234567"
SHELF = "currently-reading"
WIDGET = "1500000001"
COVER = "https://i.gr-assets.com/images/S/compressed.photo.goodreads.com/books/1500000000l/{}._SX98_.jpg"
NO_PHOTO = "https://s.gr-assets.com/assets/nophoto/book/111x148-abc.png"


def book(review="900", title="The Tin Lighthouse", author="Ada Example", cover=COVER.format(4242)):
    """One book of a widget, laid out as Goodreads sends it."""
    link = f"https://www.goodreads.com/review/show/{review}?utm_medium=api&amp;utm_source=custom_widget"
    return f"""
      <div class="gr_custom_each_container_{WIDGET}">
          <div class="gr_custom_book_container_{WIDGET}">
            <a title="{title}" rel="nofollow" href="{link}"><img alt="{title}" border="0" src="{cover}" /></a>
          </div>
          <div class="gr_custom_title_{WIDGET}">
            <a rel="nofollow" href="{link}">{title}</a>
          </div>
          <div class="gr_custom_author_{WIDGET}">
            by <a rel="nofollow" href="https://www.goodreads.com/author/show/7.Ada">{author}</a>
          </div>
      </div>"""


def widget(*books, shelf=SHELF, profile=PROFILE, widget_id=WIDGET):
    html = f"""  <div class="gr_custom_container_{widget_id}">
    <h2 class="gr_custom_header_{widget_id}">
    <a style="text-decoration: none;" rel="nofollow" href="https://www.goodreads.com/review/list/{profile}-ada?shelf={shelf}&amp;utm_medium=api&amp;utm_source=custom_widget">Ada&#39;s books</a>
    </h2>{''.join(books)}
  <br style="clear: both"/>
  <center>
    <a rel="nofollow" href="https://www.goodreads.com/"><img alt="goodreads.com" src="https://s.gr-assets.com/images/widget/widget_logo.gif" /></a>
  </center>
  <noscript>
    Share <a rel="nofollow" href="https://www.goodreads.com/">book reviews</a> with Ada
  </noscript>
  </div>
"""
    return script(html)


def script(html):
    """The JavaScript Goodreads wraps the widget's HTML in, escaped as it escapes it."""
    escaped = html.replace("\\", "\\\\").replace("</", "<\\/").replace('"', '\\"')
    escaped = escaped.replace("'", "\\'").replace("\n", "\\n")
    return (
        f"  var widget_code = '{escaped}'\n"
        f"  var widget_div = document.getElementById('gr_custom_widget_{WIDGET}')\n"
        "  if (widget_div) {\n    widget_div.innerHTML = widget_code\n  }\n"
        "  else {\n    document.write(widget_code)\n  }\n"
    )


def parse(text):
    return parse_shelf(text, SHELF, PROFILE, WIDGET)


class ParseShelfTests(unittest.TestCase):
    def test_reads_each_book_in_goodreads_order(self) -> None:
        books = parse(widget(book(), book("901", "Salt Roads", "Bo Sample", COVER.format(77))))

        self.assertEqual(
            books,
            [
                {
                    "goodreads_review_id": "900",
                    "goodreads_book_id": "4242",
                    "title": "The Tin Lighthouse",
                    "author": "Ada Example",
                    "cover_url": COVER.format(4242).replace("._SX98_", ""),
                },
                {
                    "goodreads_review_id": "901",
                    "goodreads_book_id": "77",
                    "title": "Salt Roads",
                    "author": "Bo Sample",
                    "cover_url": COVER.format(77).replace("._SX98_", ""),
                },
            ],
        )

    def test_undoes_the_javascript_and_html_escaping_of_text(self) -> None:
        [found] = parse(
            widget(book(title="Ada&#39;s &amp; Bo's \\ \"Night\" &lt;3", author="Zoë  O'Sample"))
        )
        self.assertEqual(found["title"], "Ada's & Bo's \\ \"Night\" <3")
        self.assertEqual(found["author"], "Zoë O'Sample")

    def test_a_rating_sent_anyway_is_not_kept(self) -> None:
        rating = f'<div class="gr_custom_rating_{WIDGET}"><img src="star.png" /></div>'
        title = f'<div class="gr_custom_title_{WIDGET}">'
        rated = book().replace(title, rating + title)
        self.assertEqual(parse(widget(rated)), parse(widget(book())))

    def test_an_empty_shelf_has_no_books(self) -> None:
        self.assertEqual(parse(widget()), [])

    def test_a_book_without_a_cover_is_kept_with_no_cover_or_book_id(self) -> None:
        [found] = parse(widget(book(cover=NO_PHOTO)))
        self.assertIsNone(found["cover_url"])
        self.assertIsNone(found["goodreads_book_id"])
        self.assertEqual(found["title"], "The Tin Lighthouse")

    def test_never_takes_a_cover_from_an_address_that_is_not_goodreads(self) -> None:
        for cover in (
            "http://i.gr-assets.com/books/1l/1.jpg",
            "https://example.com/books/1l/1.jpg",
            "https://gr-assets.com.example.com/books/1l/1.jpg",
            "javascript:alert(1)",
        ):
            with self.subTest(cover=cover):
                self.assertIsNone(parse(widget(book(cover=cover)))[0]["cover_url"])

    def test_a_response_for_another_shelf_fails(self) -> None:
        with self.assertRaisesRegex(SyncError, "different shelf"):
            parse(widget(book(), shelf="read"))

    def test_an_empty_response_for_another_shelf_fails(self) -> None:
        with self.assertRaisesRegex(SyncError, "different shelf"):
            parse(widget(shelf="to-read"))

    def test_a_response_for_another_profile_or_widget_fails(self) -> None:
        for text in (widget(book(), profile="7654321"), widget(widget_id="1")):
            with self.subTest(), self.assertRaises(SyncError):
                parse(text)

    def test_an_unreadable_response_fails(self) -> None:
        whole = widget(book())
        cases = {
            "nothing": "",
            "a web page": "<html><body>Sign in</body></html>",
            "an unknown or private profile": script("  This widget is not correct.\n"),
            "cut off inside the widget": whole[: len(whole) // 2],
            "an escape Goodreads does not use": whole.replace("Tin", "\\u0054in"),
        }
        for name, text in cases.items():
            with self.subTest(name), self.assertRaises(SyncError):
                parse(text)

    def test_a_book_missing_its_title_author_or_id_fails_the_whole_shelf(self) -> None:
        for name, broken in {
            "title": book("901", title=""),
            "author": book("901", author=" "),
            "id": book("901").replace("/review/show/901", "/book/show/901"),
        }.items():
            with self.subTest(name), self.assertRaises(SyncError):
                parse(widget(book(), broken))

    def test_renamed_markup_is_a_failure_and_not_an_empty_shelf(self) -> None:
        with self.assertRaisesRegex(SyncError, "could not be read"):
            parse(widget(book()).replace("gr_custom_each_container", "gr_custom_item"))

    def test_anything_unrecognised_in_the_widget_fails(self) -> None:
        """Each of these once read as an empty or shorter shelf, which can delete books."""
        def changed(item):
            return item.replace("/review/show/", "/book/show/")

        renamed = changed(book("901")).replace("each_container", "item")
        for name, text in {
            "an error message in place of the books": widget("<div>Something went wrong</div>"),
            "a link in place of the books": widget('<a href="/x"><img src="y" /></a>'),
            "every book renamed": widget(renamed),
            "the second book renamed": widget(book(), renamed),
            "plain class names": widget(book(), changed(book("901")).replace("gr_custom_", "x_")),
            "a second title in one book": widget(
                book(), changed(book("901")).replace(f'<div class="gr_custom_each_container_{WIDGET}">', "<div>")
            ),
        }.items():
            with self.subTest(name), self.assertRaises(SyncError):
                parse(text)

    def test_the_same_book_twice_fails(self) -> None:
        with self.assertRaises(SyncError):
            parse(widget(book(), book()))

    def test_no_error_repeats_the_profile_id_or_what_goodreads_sent(self) -> None:
        for text in (
            widget(book(), shelf="read"),
            widget(book(), profile="7654321"),
            widget(book(title="")),
            script(f"profile {PROFILE}"),
        ):
            with self.subTest(), self.assertRaises(SyncError) as raised:
                parse(text)
            for private in (PROFILE, "7654321", "Ada", "Tin"):
                self.assertNotIn(private, str(raised.exception))


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


def answer(request, text):
    """`text` as the response to `request`, under the widget id it asked for."""
    [widget_id] = parse_qs(urlsplit(request.full_url).query)["widget_id"]
    return FakeResponse(text.replace(WIDGET, widget_id).encode())


class GoodreadsClientTests(unittest.TestCase):
    def test_asks_for_the_shelf_and_no_review_text_or_rating(self) -> None:
        requests = []

        def open_url(request, timeout):
            requests.append(request)
            return answer(request, widget(book()))

        self.assertEqual(len(GoodreadsClient(PROFILE, open_url=open_url).shelf(SHELF)), 1)

        url = urlsplit(requests[0].full_url)
        self.assertEqual(url.netloc, "www.goodreads.com")
        self.assertEqual(url.path, f"/review/custom_widget/{PROFILE}")
        query = parse_qs(url.query)
        self.assertEqual(query["shelf"], [SHELF])
        self.assertEqual(query["num_books"], ["100"])
        self.assertEqual(query["show_review"], ["0"])
        self.assertEqual(query["show_rating"], ["0"])

    def test_asks_for_the_most_recently_finished_or_added_first(self) -> None:
        """A shelf of over 100 books is cut short, and a new one must not be cut off."""
        for shelf, sort in (("read", "date_read"), ("to-read", "date_added")):
            queries = []

            def open_url(request, timeout):
                queries.append(parse_qs(urlsplit(request.full_url).query))
                return answer(request, widget(shelf=shelf))

            with self.subTest(shelf):
                GoodreadsClient(PROFILE, open_url=open_url).shelf(shelf)
                self.assertEqual((queries[0]["sort"], queries[0]["order"]), ([sort], ["d"]))

    def test_a_book_that_leaves_the_shelf_is_gone_on_the_next_read(self) -> None:
        """Goodreads keeps the list it first sent for a widget id, and sends it again."""
        saved = {}
        on_shelf = [book(), book("901", "Salt Roads")]

        def open_url(request, timeout):
            [widget_id] = parse_qs(urlsplit(request.full_url).query)["widget_id"]
            return answer(request, saved.setdefault(widget_id, widget(*on_shelf)))

        client = GoodreadsClient(PROFILE, open_url=open_url)
        self.assertEqual(len(client.shelf(SHELF)), 2)
        on_shelf.pop()
        self.assertEqual([found["title"] for found in client.shelf(SHELF)], ["The Tin Lighthouse"])

    def test_a_response_for_a_widget_it_did_not_ask_for_fails(self) -> None:
        def open_url(request, timeout):
            return FakeResponse(widget(book(), widget_id="1").encode())

        with self.assertRaisesRegex(SyncError, "different widget"):
            GoodreadsClient(PROFILE, open_url=open_url).shelf(SHELF)

    def test_a_failed_request_does_not_repeat_the_profile_id(self) -> None:
        url = f"https://www.goodreads.com/review/custom_widget/{PROFILE}"
        for error in (
            HTTPError(url, 503, f"Busy {PROFILE}", {}, io.BytesIO(PROFILE.encode())),
            URLError(f"no route to {url}"),
            TimeoutError(url),
        ):
            def open_url(request, timeout, error=error):
                raise error

            with self.subTest(type(error).__name__), self.assertRaises(SyncError) as raised:
                GoodreadsClient(PROFILE, open_url=open_url).shelf(SHELF)
            self.assertNotIn(PROFILE, str(raised.exception))

    def test_a_response_that_is_not_text_fails(self) -> None:
        def open_url(request, timeout):
            return FakeResponse(b"\xff\xfe\x00")

        with self.assertRaises(SyncError):
            GoodreadsClient(PROFILE, open_url=open_url).shelf(SHELF)


class RunSyncTests(unittest.TestCase):
    NOW = datetime(2026, 12, 27, 12, 0, tzinfo=timezone.utc)
    SESSION = {"access_token": "tok", "user": {"id": "user-1"}}

    class FakeSupabase:
        def __init__(self, error=None) -> None:
            self.error = error
            self.calls = []

        def sync_shelves(self, shelves, day, session) -> None:
            titles = {shelf: [item["title"] for item in books] for shelf, books in shelves.items()}
            self.calls.append(("shelves", titles, day))
            if self.error:
                raise self.error

        def record_sync_run(self, succeeded_at, session) -> None:
            self.calls.append(("heartbeat", succeeded_at))

    def sync(self, supabase, current, read, now=NOW, wanted=widget(shelf="to-read")):
        def open_url(request, timeout):
            [shelf] = parse_qs(urlsplit(request.full_url).query)["shelf"]
            responses = {"to-read": wanted, "currently-reading": current, "read": read}
            return answer(request, responses[shelf])

        output = io.StringIO()
        with redirect_stdout(output):
            run_sync(supabase, GoodreadsClient(PROFILE, open_url=open_url), self.SESSION, now)
        return output.getvalue()

    def test_stores_every_shelf_at_once_and_then_records_the_run(self) -> None:
        supabase = self.FakeSupabase()
        output = self.sync(
            supabase,
            widget(book()),
            widget(book("901", "Salt Roads"), shelf="read"),
            wanted=widget(book("902", "Paper Moons", cover=NO_PHOTO), shelf="to-read"),
        )

        self.assertEqual(
            supabase.calls,
            [
                (
                    "shelves",
                    {
                        "to-read": ["Paper Moons"],
                        "currently-reading": ["The Tin Lighthouse"],
                        "read": ["Salt Roads"],
                    },
                    "2026-12-27",
                ),
                ("heartbeat", self.NOW.isoformat()),
            ],
        )
        self.assertNotIn(PROFILE, output)

    def test_an_empty_shelf_is_passed_on_as_empty(self) -> None:
        """Whether an empty `read` is believable depends on what is stored: the database decides."""
        supabase = self.FakeSupabase()
        self.sync(supabase, widget(), widget(shelf="read"))
        self.assertEqual(supabase.calls[0][1], {"to-read": [], "currently-reading": [], "read": []})
        self.assertEqual(supabase.calls[1][0], "heartbeat")

    def test_one_unreadable_or_wrong_shelf_changes_nothing_on_any(self) -> None:
        current, read = widget(book()), widget(book("901"), shelf="read")
        wanted = widget(book("902"), shelf="to-read")
        for responses in (
            ("", read, wanted), (current, "", wanted), (current, read, ""),
            (read, read, wanted), (current, current, wanted), (current, read, read),
        ):
            supabase = self.FakeSupabase()
            with self.subTest(), self.assertRaises(SyncError):
                self.sync(supabase, *responses[:2], wanted=responses[2])
            self.assertEqual(supabase.calls, [])

    def test_a_book_that_moves_during_the_run_changes_nothing(self) -> None:
        """Going back a shelf between two requests, it is on no list."""
        for shelf in ("currently-reading", "to-read"):
            kept = book("901", "Salt Roads")
            lists = {
                name: iter((widget(kept, shelf=name), widget(kept, shelf=name)))
                for name in ("to-read", "currently-reading", "read")
            }
            lists[shelf] = iter((widget(kept, shelf=shelf), widget(kept, book(), shelf=shelf)))

            def open_url(request, timeout):
                [asked] = parse_qs(urlsplit(request.full_url).query)["shelf"]
                return answer(request, next(lists[asked]))

            supabase = self.FakeSupabase()
            goodreads = GoodreadsClient(PROFILE, open_url=open_url)
            with self.subTest(shelf), self.assertRaisesRegex(SyncError, "Nothing was changed"):
                run_sync(supabase, goodreads, self.SESSION, self.NOW)
            self.assertEqual(supabase.calls, [])

    def test_a_failed_write_does_not_record_the_run(self) -> None:
        supabase = self.FakeSupabase(error=SyncError("no"))
        with self.assertRaises(SyncError):
            self.sync(supabase, widget(book()), widget(shelf="read"))
        self.assertEqual([call[0] for call in supabase.calls], ["shelves"])

    def test_the_finish_date_is_the_london_day_of_the_sync(self) -> None:
        for name, now, day in (
            ("just before midnight in BST", datetime(2026, 7, 14, 22, 59, 59), "2026-07-14"),
            ("just after midnight in BST", datetime(2026, 7, 14, 23, 0, 0), "2026-07-15"),
            ("just before midnight in GMT", datetime(2026, 12, 31, 23, 59, 59), "2026-12-31"),
            ("just after midnight in GMT", datetime(2027, 1, 1, 0, 0, 0), "2027-01-01"),
        ):
            supabase = self.FakeSupabase()
            with self.subTest(name):
                now = now.replace(tzinfo=timezone.utc)
                self.assertEqual(local_day(now), day)
                self.sync(supabase, widget(), widget(shelf="read"), now)
                self.assertEqual(supabase.calls[0][2], day)


class SupabaseWriteTests(unittest.TestCase):
    SESSION = {"access_token": "tok", "user": {"id": "user-1"}}

    def setUp(self) -> None:
        self.requests = []
        self.supabase = SupabaseSession("http://db", "pub", Path("session.json"))

    def open_url(self, request, timeout):
        self.requests.append(request)
        return FakeResponse(b"")

    def test_stores_the_shelves_through_the_database_function(self) -> None:
        shelves = {"currently-reading": [], "read": [{"title": "T"}]}
        with patch("goodreads_sync.urlopen", self.open_url):
            self.supabase.sync_shelves(shelves, "2026-07-15", self.SESSION)

        [request] = self.requests
        self.assertEqual(urlsplit(request.full_url).path, "/rest/v1/rpc/sync_reading_shelves")
        self.assertEqual(
            json.loads(request.data), {"p_shelves": shelves, "p_day": "2026-07-15"}
        )
        self.assertEqual(request.get_header("Authorization"), "Bearer tok")

    def test_records_the_goodreads_heartbeat(self) -> None:
        with patch("goodreads_sync.urlopen", self.open_url):
            self.supabase.record_sync_run("2026-12-27T12:00:00+00:00", self.SESSION)

        [request] = self.requests
        self.assertEqual(urlsplit(request.full_url).path, "/rest/v1/sync_runs")
        self.assertEqual(
            json.loads(request.data),
            {
                "user_id": "user-1",
                "source": "goodreads",
                "last_succeeded_at": "2026-12-27T12:00:00+00:00",
            },
        )
        self.assertIn("merge-duplicates", request.get_header("Prefer"))

    def test_retries_a_dropped_connection_but_not_a_refusal(self) -> None:
        def dropped(request, timeout):
            self.requests.append(request)
            if len(self.requests) < 3:
                raise URLError(OSError(101, "Network is unreachable"))
            return FakeResponse(b"1")

        def refused(request, timeout):
            self.requests.append(request)
            raise HTTPError(request.full_url, 400, "Bad", {}, io.BytesIO(b"{}"))

        with patch("goodreads_sync.time.sleep"), patch("goodreads_sync.urlopen", dropped):
            self.supabase.sync_shelves({}, "2026-07-15", self.SESSION)
        self.assertEqual(len(self.requests), 3)

        self.requests.clear()
        with patch("goodreads_sync.urlopen", refused), self.assertRaises(SyncError):
            self.supabase.sync_shelves({}, "2026-07-15", self.SESSION)
        self.assertEqual(len(self.requests), 1)


EXPORT_COLUMNS = [
    "Book Id", "Title", "Author", "My Rating", "Date Read", "Date Added", "Exclusive Shelf",
    "My Review", "Private Notes",
]


def export(*rows, columns=EXPORT_COLUMNS):
    """A Goodreads export. A row holds the values that differ from an ordinary finished book."""
    text = io.StringIO()
    writer = csv.DictWriter(text, columns, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        writer.writerow({
            "Book Id": "4242", "Title": "The Tin Lighthouse", "Author": "Ada Example",
            "My Rating": "5", "Date Read": "2026/03/09", "Date Added": "2025/01/02",
            "Exclusive Shelf": "read", "My Review": "SECRET review",
            "Private Notes": "SECRET\nnote", **row,
        })
    return text.getvalue().encode()


def stored(book_id="4242", title="The Tin Lighthouse", author="Ada Example", finishes=(None,)):
    """A stored book with a Read-through for each finish, the latest last."""
    return {
        "goodreads_book_id": book_id, "title": title, "author": author,
        "read_throughs": [
            {"id": f"{title}/{n}", "finished_on": day, "created_at": f"2026-07-0{n}T00:00:00+00:00"}
            for n, day in enumerate(finishes, start=1)
        ],
    }


class ParseExportTests(unittest.TestCase):
    def test_keeps_only_four_facts_about_finished_books(self) -> None:
        books = parse_export(export(
            {},
            {"Title": "Wanted", "Exclusive Shelf": "to-read"},
            {"Title": "Open", "Exclusive Shelf": "currently-reading"},
        ))
        self.assertEqual(books, [{
            "book_id": "4242", "title": "The Tin Lighthouse", "author": "Ada Example",
            "finished_on": "2026-03-09",
        }])

    def test_a_blank_date_is_unknown_and_not_the_date_added(self) -> None:
        [found] = parse_export(export({"Date Read": ""}))
        self.assertIsNone(found["finished_on"])

    def test_reads_a_file_with_a_byte_order_mark(self) -> None:
        self.assertEqual(len(parse_export(b"\xef\xbb\xbf" + export({}))), 1)

    def test_refuses_a_file_it_cannot_trust_without_quoting_it(self) -> None:
        cases = {
            "not a Goodreads export": export({}, columns=["Title", "Author", "My Review"]),
            "not text": b"\xff\xfe\x00",
            "not a valid CSV": export({}) + b'"SECRET',
            "no finished books": export({"Exclusive Shelf": "to-read"}),
            "date": export({"Date Read": "SECRET"}),
            "real date": export({"Date Read": "2026/02/30"}),
            "no id, title or author": export({"Title": " "}),
        }
        for message, content in cases.items():
            with self.subTest(message), self.assertRaisesRegex(SyncError, message) as raised:
                parse_export(content)
            self.assertNotIn("SECRET", str(raised.exception))


class PlanImportTests(unittest.TestCase):
    def plan(self, rows, books):
        return plan_import(parse_export(export(*rows)), books)

    def test_matches_by_book_id_even_when_the_title_differs(self) -> None:
        plan = self.plan([{"Title": "Another Title"}], [stored()])
        self.assertEqual(plan.dates, {"The Tin Lighthouse/1": "2026-03-09"})
        self.assertEqual((plan.undated, plan.not_stored), ([], []))

    def test_falls_back_to_title_and_author_as_the_export_writes_them(self) -> None:
        plan = self.plan(
            [{"Title": "The tin  Lighthouse (Harbour Tales, #2)", "Author": "Ada   Example"}],
            [stored(book_id=None)],
        )
        self.assertEqual(plan.dates, {"The Tin Lighthouse/1": "2026-03-09"})

    def test_the_fallback_needs_the_author_too(self) -> None:
        plan = self.plan([{"Author": "Someone Else"}], [stored(book_id=None)])
        self.assertEqual(plan.dates, {})
        self.assertEqual(plan.not_stored, ["The Tin Lighthouse"])

    def test_the_fallback_never_chooses_between_two_books(self) -> None:
        two_stored = self.plan([{}], [stored(book_id=None), stored(book_id="1")])
        two_exported = self.plan([{"Book Id": "1"}, {"Book Id": "2"}], [stored(book_id=None)])
        self.assertEqual((two_stored.dates, two_exported.dates), ({}, {}))

    def test_a_book_matched_by_id_is_not_matched_again_by_title(self) -> None:
        plan = self.plan([{}, {"Book Id": "1", "Date Read": "2020/01/01"}], [stored()])
        self.assertEqual(plan.dates, {"The Tin Lighthouse/1": "2026-03-09"})
        self.assertEqual(plan.not_stored, ["The Tin Lighthouse"])

    def test_replaces_the_date_of_the_latest_read_through_only(self) -> None:
        book = stored(finishes=("2024-01-01", "2026-03-10"))
        book["read_throughs"].reverse()
        self.assertEqual(self.plan([{}], [book]).dates, {"The Tin Lighthouse/2": "2026-03-09"})

    def test_a_blank_or_unchanged_date_changes_nothing(self) -> None:
        self.assertEqual(self.plan([{"Date Read": ""}], [stored(finishes=("2024-01-01",))]).dates, {})
        self.assertEqual(self.plan([{}], [stored(finishes=("2026-03-09",))]).dates, {})

    def test_lists_every_finished_book_still_without_a_date(self) -> None:
        plan = self.plan([{"Date Read": ""}], [
            stored(), stored("2", "Not Exported"), stored("3", "Dated", finishes=("2024-01-01",)),
            stored("4", "Being Read", finishes=()),
        ])
        self.assertEqual(plan.undated, ["The Tin Lighthouse", "Not Exported"])

    def test_a_book_not_yet_stored_as_finished_is_reported(self) -> None:
        plan = self.plan([{}], [stored(finishes=())])
        self.assertEqual((plan.dates, plan.not_stored), ({}, ["The Tin Lighthouse"]))


class RunImportTests(unittest.TestCase):
    SESSION = {"access_token": "tok", "user": {"id": "user-1"}}

    def run_import(self, content, books, base_url="http://127.0.0.1:54321"):
        """Runs an import against a small stand-in for the database, and returns its output."""
        self.writes = []

        def open_url(request, timeout):
            url = urlsplit(request.full_url)
            if request.get_method() == "GET":
                return FakeResponse(json.dumps(books).encode())
            [row_id] = parse_qs(url.query)["id"]
            self.writes.append((request.get_method(), url.path, json.loads(request.data)))
            for found in books:
                for read_through in found["read_throughs"]:
                    if row_id == f"eq.{read_through['id']}":
                        read_through.update(json.loads(request.data))
            return FakeResponse(b"")

        output = io.StringIO()
        supabase = SupabaseSession(base_url, "pub", Path("session.json"))
        with patch("goodreads_sync.urlopen", open_url), redirect_stdout(output):
            run_import(supabase, parse_export(content), self.SESSION)
        return output.getvalue()

    def test_a_second_run_changes_nothing(self) -> None:
        books = [stored(), stored("2", "Undated")]
        first = self.run_import(export({}), books)
        self.assertEqual(
            self.writes,
            [(
                "PATCH",
                "/rest/v1/read_throughs",
                # No longer the sync's own date, so the sync may not undo it.
                {"finished_on": "2026-03-09", "dated_by_sync": False},
            )],
        )
        self.assertIn("Undated", first)
        self.assertNotIn("SECRET", first)
        self.run_import(export({}), books)
        self.assertEqual(self.writes, [])

    def test_points_out_a_date_that_may_be_only_a_month(self) -> None:
        books = [stored(), stored("2", "Sure")]
        output = self.run_import(
            export({"Date Read": "2026/03/01"}, {"Book Id": "2", "Title": "Sure"}), books
        )
        section = output.split("Dated the 1st")[1].split("\n\n")[0]
        self.assertIn("The Tin Lighthouse", section)
        self.assertNotIn("Sure", section)

    def test_refuses_to_import_before_the_first_sync(self) -> None:
        with self.assertRaisesRegex(SyncError, "sync"):
            self.run_import(export({}), [])

    def test_says_which_database_it_writes_to(self) -> None:
        for host in ("127.0.0.1", "localhost", "host.docker.internal"):
            self.assertIn("LOCAL", target_database(f"http://{host}:54321"))
        hosted = target_database("https://abc.supabase.co")
        self.assertIn("HOSTED", hosted)
        self.assertIn("abc.supabase.co", hosted)
        self.assertIn("LOCAL", self.run_import(export({}), [stored()]))

    def test_the_command_reads_the_file_it_is_given(self) -> None:
        errors = io.StringIO()
        with tempfile.TemporaryDirectory() as folder:
            missing = str(Path(folder) / "missing.csv")
            with patch("sys.argv", ["goodreads_sync.py", "import", missing]), redirect_stderr(errors):
                self.assertEqual(goodreads_sync.main(), 1)
        self.assertIn("could not be opened", errors.getvalue())


class ConfigurationTests(unittest.TestCase):
    def environment(self, **values):
        return patch.dict("os.environ", values, clear=True)

    def test_the_profile_id_is_required(self) -> None:
        with self.environment(), self.assertRaisesRegex(SyncError, "GOODREADS_PROFILE_ID"):
            goodreads_profile_id()

    def test_the_profile_id_is_a_number_and_a_bad_one_is_not_repeated(self) -> None:
        with self.environment(GOODREADS_PROFILE_ID=f" {PROFILE}\n"):
            self.assertEqual(goodreads_profile_id(), PROFILE)
        with self.environment(GOODREADS_PROFILE_ID="7654321-ada/../x"):
            with self.assertRaises(SyncError) as raised:
                goodreads_profile_id()
            self.assertNotIn("7654321", str(raised.exception))

    def test_requires_the_supabase_url_and_key(self) -> None:
        with self.environment(), self.assertRaisesRegex(SyncError, "SUPABASE_URL"):
            configuration()

    def test_rewrites_localhost_inside_docker(self) -> None:
        with self.environment(
            SUPABASE_URL="http://127.0.0.1:54321",
            SUPABASE_PUBLISHABLE_KEY="publishable",
            GOODREADS_SYNC_IN_DOCKER="true",
        ):
            self.assertEqual(configuration().base_url, "http://host.docker.internal:54321")

    def test_railway_needs_the_session_on_its_volume(self) -> None:
        with self.environment(RAILWAY_ENVIRONMENT_NAME="production"):
            with self.assertRaisesRegex(SyncError, "persistent volume"):
                validate_railway_volume(Path("/data/session.json"))
        with self.environment(
            RAILWAY_ENVIRONMENT_NAME="production", RAILWAY_VOLUME_MOUNT_PATH="/data"
        ):
            validate_railway_volume(Path("/data/session.json"))
            with self.assertRaisesRegex(SyncError, "SUPABASE_SESSION_FILE"):
                validate_railway_volume(Path("/tmp/session.json"))

    def test_app_credentials_must_come_together(self) -> None:
        with self.environment(PERSONAL_OBSERVABILITY_APP_EMAIL="person@example.com"):
            with self.assertRaisesRegex(SyncError, "must be configured together"):
                session_for_sync(SupabaseSession("http://db", "pub", Path("session.json")))


class MainTests(unittest.TestCase):
    def test_an_unexpected_error_fails_the_run_without_its_message(self) -> None:
        errors = io.StringIO()
        with (
            patch.object(goodreads_sync, "sync", side_effect=ValueError(PROFILE)),
            patch("sys.argv", ["goodreads_sync.py", "sync"]),
            redirect_stderr(errors),
        ):
            self.assertEqual(goodreads_sync.main(), 1)
        self.assertIn("ValueError", errors.getvalue())
        self.assertNotIn(PROFILE, errors.getvalue())


if __name__ == "__main__":
    unittest.main()
