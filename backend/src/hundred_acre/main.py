from fastapi import FastAPI
from pydantic import BaseModel

from hundred_acre.market.api import router as market_router
from hundred_acre.spend.api import router as spend_router

app = FastAPI(title="hundred-acre")
app.include_router(spend_router)
app.include_router(market_router)


class Health(BaseModel):
    status: str


@app.get("/api/health")
def health() -> Health:
    return Health(status="ok")
