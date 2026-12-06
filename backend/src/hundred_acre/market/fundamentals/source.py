"""Fundamentals source boundary (#130): where SEC's quarterly Financial Statement Data Sets come from.

Separate from Massive's `MarketDataSource` (ADR-0010): EDGAR is not Massive, so nothing here goes through the Request
Engine. A source lists the quarters SEC has published and fetches one quarter's zip as bytes. The real source
downloads sequentially (one request at a time is far below SEC's 10 requests/second fair-access limit) and sends the
configured `SEC_USER_AGENT`; the fake builds small in-memory zips.
"""

import http.client
import io
import os
import re
import urllib.request
import zipfile
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Protocol

from hundred_acre.market.fundamentals.parse import NUM_COLUMNS, PRE_COLUMNS, SUB_COLUMNS, TAG_COLUMNS

LISTING_URL = "https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets"
ZIP_URL = "https://www.sec.gov/files/dera/data/financial-statement-data-sets/{year}q{quarter}.zip"
_ZIP_LINK = re.compile(r"financial-statement-data-sets/(\d{4})q([1-4])\.zip")
USER_AGENT_ENV = "SEC_USER_AGENT"
_DOWNLOAD_ERRORS = (OSError, http.client.HTTPException)  # incl. IncompleteRead mid-download


class FundamentalsError(Exception):
    """A quarter could not be fetched, parsed or stored, or the import is misconfigured.

    `quarter` names the failing quarter (None for run-level problems). `imported` holds the quarters this run had
    already committed before failing; they are kept.
    """

    def __init__(self, message: str, quarter: "Quarter | None" = None, imported: Sequence = ()):
        super().__init__(message)
        self.quarter = quarter
        self.imported = list(imported)


@dataclass(frozen=True, order=True)
class Quarter:
    year: int
    number: int

    def __str__(self) -> str:
        return f"{self.year}Q{self.number}"

    @classmethod
    def parse(cls, text: str) -> "Quarter":
        match = re.fullmatch(r"(\d{4})Q([1-4])", text)
        if not match:
            raise ValueError(f"not a quarter: {text!r}")
        return cls(int(match[1]), int(match[2]))


class FundamentalsSource(Protocol):
    def published_quarters(self) -> list[Quarter]:
        """Every quarter SEC has published. A quarter SEC has not published yet is simply absent."""
        ...

    def fetch(self, quarter: Quarter) -> bytes:
        """One quarter's zip file."""
        ...


def sec_user_agent() -> str:
    """The configured SEC User-Agent (a name and contact email, which SEC requires). Never defaulted or invented."""
    value = os.environ.get(USER_AGENT_ENV, "").strip()
    if not value:
        raise FundamentalsError(f"{USER_AGENT_ENV} is not set: SEC requires a User-Agent with your name and contact email")
    return value


def _http_get(url: str, user_agent: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": user_agent})
    with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310 - fixed https URLs
        return response.read()


@dataclass
class SecFundamentalsSource:
    """Downloads from sec.gov. `http_get(url, user_agent)` is injectable for tests; the User-Agent defaults to the env."""

    user_agent: str | None = None
    http_get: Callable[[str, str], bytes] = _http_get

    def __post_init__(self) -> None:
        self.user_agent = self.user_agent or sec_user_agent()

    def published_quarters(self) -> list[Quarter]:
        try:
            page = self.http_get(LISTING_URL, self.user_agent).decode("utf-8", errors="replace")
        except _DOWNLOAD_ERRORS as exc:
            raise FundamentalsError(f"could not list SEC's published quarters: {exc}") from exc
        found = sorted({Quarter(int(y), int(q)) for y, q in _ZIP_LINK.findall(page)})
        if not found:
            raise FundamentalsError("SEC's data set page lists no quarters (page format changed?)")
        return found

    def fetch(self, quarter: Quarter) -> bytes:
        try:
            return self.http_get(ZIP_URL.format(year=quarter.year, quarter=quarter.number), self.user_agent)
        except _DOWNLOAD_ERRORS as exc:
            raise FundamentalsError(f"could not download {quarter}: {exc}", quarter) from exc


@dataclass
class FakeFundamentalsSource:
    """Builds small in-memory zips. `downloads` records every fetch; `raw` quarters serve prebuilt bytes."""

    zips: dict[Quarter, bytes] = field(default_factory=dict)
    downloads: list[Quarter] = field(default_factory=list)
    unpublished: set[Quarter] = field(default_factory=set)

    def add_quarter(
        self, quarter: Quarter, filings: Sequence[dict] = (), values: Sequence[dict] = (), *,
        omit_sub: Sequence[str] = (), omit_num: Sequence[str] = (), extra_num: Sequence[str] = (),
        tags: Sequence[dict] = (), presentation: Sequence[dict] = (), omit_tag: Sequence[str] = (),
        omit_pre: Sequence[str] = (), extra_tag: Sequence[str] = (), extra_pre: Sequence[str] = (),
    ) -> None:
        """Serve `quarter` as a zip of sub.txt, num.txt, tag.txt and pre.txt. Rows are dicts keyed by SEC's column names (missing keys
        are blank); `omit_*` drop columns from the file and `extra_num` adds columns, as SEC's format has varied."""
        sub_columns = [c for c in SUB_COLUMNS if c not in omit_sub]
        num_columns = [c for c in NUM_COLUMNS if c not in omit_num] + list(extra_num)
        tag_columns = [c for c in TAG_COLUMNS if c not in omit_tag] + list(extra_tag)
        pre_columns = [c for c in PRE_COLUMNS if c not in omit_pre] + list(extra_pre)
        self.zips[quarter] = build_zip({
            "sub.txt": _table(sub_columns, filings), "num.txt": _table(num_columns, values),
            "tag.txt": _table(tag_columns, tags), "pre.txt": _table(pre_columns, presentation),
        })

    def published_quarters(self) -> list[Quarter]:
        return sorted(q for q in self.zips if q not in self.unpublished)

    def fetch(self, quarter: Quarter) -> bytes:
        self.downloads.append(quarter)
        if quarter not in self.zips:
            raise FundamentalsError(f"fake source has no {quarter}", quarter)
        return self.zips[quarter]


def _table(columns: Sequence[str], rows: Sequence[dict]) -> str:
    lines = ["\t".join(columns)]
    lines += ["\t".join(str(row.get(c, "")) for c in columns) for row in rows]
    return "\n".join(lines) + "\n"


def build_zip(files: dict[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in files.items():
            z.writestr(name, text)
    return buffer.getvalue()
