from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


RiskLevel = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]


class AnalysisResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    risk_level: RiskLevel
    risk_score: int = Field(ge=0, le=100)
    summary: str = Field(min_length=1, max_length=400)
    suspicious_phrases: list[str] = Field(default_factory=list, max_length=8)
    red_flags: list[str] = Field(default_factory=list, max_length=8)
    explanation: str = Field(min_length=1, max_length=1600)
    recommended_actions: list[str] = Field(min_length=1, max_length=6)
    uncertainty: str = Field(min_length=1, max_length=600)
    confidence: str | None = Field(default=None, max_length=40)
    evidence: list[str] = Field(default_factory=list, max_length=12)
    extracted_text: str | None = Field(default=None, max_length=4000)
    domain: str | None = Field(default=None, max_length=253)
    uses_https: bool | None = None
    reputation_status: str | None = Field(default=None, max_length=120)


class ContentRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    content: str = Field(min_length=1, max_length=12000)


class URLRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    content: str = Field(min_length=1, max_length=2048)


class PreferenceRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    notification_threshold: Literal["MEDIUM", "HIGH", "CRITICAL"] = "HIGH"
    browser_notifications: bool = False
    gmail_notifications: bool = True