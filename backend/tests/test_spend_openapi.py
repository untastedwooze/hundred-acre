import pytest

from hundred_acre.main import app

SPEND_GETS = ["/api/spend/features", "/api/spend/features/{issue}", "/api/spend/surfaces/{name}",
              "/api/spend/total", "/api/spend/series", "/api/spend/sessions"]


@pytest.mark.parametrize("path", SPEND_GETS)
def test_spend_responses_are_declared_precisely_enough_to_generate_types(path):
    schema = app.openapi()
    body = schema["paths"][path]["get"]["responses"]["200"]["content"]["application/json"]["schema"]
    # A bare `{"type": "object"}` with no properties would generate `{ [key: string]: unknown }`.
    assert body != {"type": "object"} and "additionalProperties" not in body


def test_reattribution_response_is_declared():
    body = app.openapi()["paths"]["/api/spend/sessions/{session_id}/attribution"]["post"]["responses"]["200"]
    assert "$ref" in body["content"]["application/json"]["schema"]


def test_dollars_are_strings_and_completed_at_is_nullable_in_the_schema():
    schemas = app.openapi()["components"]["schemas"]
    assert schemas["FeatureSpend"]["properties"]["dollars"]["type"] == "string"
    assert {"type": "null"} in schemas["FeatureSpend"]["properties"]["completed_at"]["anyOf"]


def test_committed_openapi_snapshot_matches_the_api():
    """The frontend's generated types come from frontend/openapi.json. Run `npm run gen:api` in frontend/
    after changing a response shape."""
    import json
    from pathlib import Path

    committed = json.loads((Path(__file__).parents[2] / "frontend" / "openapi.json").read_text())
    assert committed == app.openapi()
