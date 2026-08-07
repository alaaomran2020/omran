"""enricher — FastAPI app with a Kafka consumer background task."""
from __future__ import annotations

import asyncio
import logging

from fastapi import FastAPI

from app import enricher, kafka

logger = logging.getLogger("enricher")
app = FastAPI(title="enricher", version="0.1.0")


@app.on_event("startup")
async def start_consumer() -> None:
    task = asyncio.create_task(kafka.consume_loop(enricher.handle_extracted_product))
    app.state.consumer_task = task


@app.on_event("shutdown")
async def stop_consumer() -> None:
    task = getattr(app.state, "consumer_task", None)
    if task:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "enricher"}
