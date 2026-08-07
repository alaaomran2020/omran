"""ai-extractor — FastAPI app.

The Kafka consumer runs as an asyncio background task on startup so the
container is a single process: HTTP health/liveness + event processing.
"""
from __future__ import annotations

import asyncio
import logging
import os

from fastapi import FastAPI
from opentelemetry import trace

from app import extractor, kafka

logger = logging.getLogger("ai-extractor")
tracer = trace.get_tracer("ai-extractor")

app = FastAPI(title="ai-extractor", version="0.1.0")


@app.on_event("startup")
async def start_consumer() -> None:
    task = asyncio.create_task(kafka.consume_loop(extractor.handle_ingested_post))
    app.state.consumer_task = task
    logger.info("ai-extractor consumer started")


@app.on_event("shutdown")
async def stop_consumer() -> None:
    task = getattr(app.state, "consumer_task", None)
    if task:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "ai-extractor"}
