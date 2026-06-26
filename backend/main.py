"""
FastAPI application entry point.

Run: uvicorn main:app --reload --port 8000
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.data.vintage_store import init_db
from app.api.routes import router

app = FastAPI(
    title="市场供需韧性状态显示器 API",
    description="US Market Supply-Demand Resilience Monitor — v6",
    version="0.6.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.on_event("startup")
def startup():
    init_db()
    print("✓ Database initialized")


@app.get("/")
def root():
    return {"message": "Market Resilience Monitor API v6", "docs": "/docs"}
