"""Print the API's OpenAPI schema as JSON. The frontend generates its types from this (`npm run gen:api`)."""

import json

from hundred_acre.main import app

if __name__ == "__main__":
    print(json.dumps(app.openapi(), indent=2, sort_keys=True))
