"""analytics-service — FastAPI app + event rollup consumer."""
from __future__ import annotations

import asyncio
import logging

from fastapi import FastAPI

from app import aggregations, kafka

logger = logging.getLogger("analytics-service")
app = FastAPI(title="analytics-service", version="0.1.0")


@app.on_event("startup")
async def start_consumer() -> None:
    task = asyncio.create_task(kafka.consume_loop(aggregations.handle_event))
    app.state.consumer_task = task


@app.on_event("shutdown")
async def stop_consumer() -> None:
    task = getattr(app.state, "consumer_task", None)
    if task:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "analytics-service"}


@app.get("/analytics/overview")
async def overview(from_: str | None = None, to: str | None = None) -> dict:
    return await aggregations.overview(from_, to)
