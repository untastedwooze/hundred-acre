class LineItemError(Exception):
    """A Rule Version file is malformed, a Rule Version is not built, or a build failed. The message names the Rule Version.

    `results` holds (version, outcome) for the Rule Versions that did build when others in the same run failed.
    """

    def __init__(self, message: str = "", results: list[tuple[str, str]] | None = None):
        super().__init__(message)
        self.results = results or []
