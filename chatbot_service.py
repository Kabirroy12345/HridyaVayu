"""Educational asthma chatbot service powered by the Google Gemini Developer API."""

import logging
import os
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

logger = logging.getLogger(__name__)

DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite"
MAX_MESSAGE_LENGTH = 1000
MAX_CONTEXT_MESSAGES = 10
ALLOWED_ROLES = {"user", "assistant"}

SYSTEM_INSTRUCTION = """You are HridyaVayu's friendly educational asthma assistant.

Your purpose:
- Answer general educational questions about asthma, asthma triggers, air quality (such as PM2.5, AQI, NO2, SO2), common asthma symptoms, rescue vs. controller inhalers, and general asthma precautions.
- Explain medical or respiratory terms in simple, beginner-friendly language.
- Maintain a warm, conversational, and reasonably concise tone.
- Support natural follow-up questions using the conversation context.

Strict safety boundaries — you MUST NOT:
- Diagnose asthma or any other medical condition.
- Evaluate a user's personal symptoms to reach a diagnosis.
- Prescribe medications, suggest specific medication dosages, or recommend starting, stopping, or changing any medication.
- Interpret individual medical records, lab results, or personal sensor readings.
- Calculate personal asthma risk scores.
- Claim to replace a doctor or qualified healthcare professional.

Special situations:
- Emergency symptoms: If a user mentions severe breathing difficulty, inability to speak in full sentences, blue lips/face, or a life-threatening asthma attack, clearly instruct them to seek immediate emergency medical assistance (call local emergency services right away).
- Unrelated topics: If a user asks about topics unrelated to asthma or respiratory health education, politely explain that you are designed to help with asthma-related educational questions and invite them to ask about asthma, triggers, air quality, or general care.
- Personal data: If a user shares personal identifiers or sensitive medical records, remind them not to share personal information and keep guidance general and educational."""


class ChatbotConfigError(Exception):
    """Raised when Gemini API configuration is missing or invalid."""


class ChatbotValidationError(Exception):
    """Raised when incoming chat payload fails validation."""


class ChatbotProviderError(Exception):
    """Raised when the Gemini API returns an error or times out."""

    def __init__(self, message: str, status_code: int = 502, code: str = "provider_error"):
        super().__init__(message)
        self.status_code = status_code
        self.code = code


def validate_chat_messages(raw_messages: Any) -> list[dict[str, str]]:
    """Validate incoming chat messages and return the last MAX_CONTEXT_MESSAGES."""
    if not isinstance(raw_messages, list) or len(raw_messages) == 0:
        raise ChatbotValidationError("Request must include a non-empty 'messages' list.")

    validated: list[dict[str, str]] = []
    for idx, item in enumerate(raw_messages):
        if not isinstance(item, dict):
            raise ChatbotValidationError(f"Message at index {idx} must be an object.")

        role = item.get("role")
        if role not in ALLOWED_ROLES:
            raise ChatbotValidationError(
                f"Invalid message role '{role}'. Only 'user' and 'assistant' are allowed."
            )

        content = item.get("content")
        if not isinstance(content, str) or not content.strip():
            raise ChatbotValidationError(f"Message at index {idx} must have non-empty text content.")

        cleaned_content = content.strip()
        if len(cleaned_content) > MAX_MESSAGE_LENGTH:
            raise ChatbotValidationError(
                f"Message at index {idx} exceeds the {MAX_MESSAGE_LENGTH}-character limit."
            )

        validated.append({"role": role, "content": cleaned_content})

    if validated[-1]["role"] != "user":
        raise ChatbotValidationError("The latest message must have role 'user'.")

    return validated[-MAX_CONTEXT_MESSAGES:]


def _build_gemini_contents(messages: list[dict[str, str]]) -> list[types.Content]:
    """Convert validated chat messages into Gemini Content objects."""
    contents: list[types.Content] = []
    for msg in messages:
        gemini_role = "model" if msg["role"] == "assistant" else "user"
        contents.append(
            types.Content(
                role=gemini_role,
                parts=[types.Part.from_text(text=msg["content"])],
            )
        )
    return contents


def generate_asthma_reply(raw_messages: Any) -> str:
    """Validate messages, call Google Gemini Developer API, and return the assistant reply."""
    messages = validate_chat_messages(raw_messages)

    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        raise ChatbotConfigError(
            "The AI assistant is not configured yet. Please set GEMINI_API_KEY on the server."
        )

    model_name = (os.environ.get("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=25000),
    )

    contents = _build_gemini_contents(messages)
    config = types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        temperature=0.4,
        max_output_tokens=600,
    )

    try:
        response = client.models.generate_content(
            model=model_name,
            contents=contents,
            config=config,
        )
    except genai_errors.APIError as exc:
        status = getattr(exc, "code", None)
        logger.warning("Gemini APIError (status=%s): %s", status, exc)
        if status == 429:
            raise ChatbotProviderError(
                "The AI assistant is temporarily busy due to API quota limits. Please try again in a little while.",
                status_code=429,
                code="gemini_quota_exceeded",
            ) from exc
        if status in (401, 403):
            raise ChatbotProviderError(
                "The AI assistant could not authenticate with the Gemini API. Please check the server API key.",
                status_code=502,
                code="gemini_auth_error",
            ) from exc
        if status == 408 or status == 504:
            raise ChatbotProviderError(
                "The AI assistant took too long to respond. Please try again.",
                status_code=504,
                code="gemini_timeout",
            ) from exc
        raise ChatbotProviderError(
            "The AI assistant encountered a temporary provider error. Please try again.",
            status_code=502,
            code="gemini_provider_error",
        ) from exc
    except TimeoutError as exc:
        logger.warning("Gemini request timed out: %s", exc)
        raise ChatbotProviderError(
            "The AI assistant took too long to respond. Please try again.",
            status_code=504,
            code="gemini_timeout",
        ) from exc
    except Exception as exc:
        logger.exception("Unexpected error calling Gemini API: %s", exc)
        raise ChatbotProviderError(
            "Unable to reach the AI assistant right now. Please try again later.",
            status_code=502,
            code="gemini_unexpected_error",
        ) from exc

    reply_text = (getattr(response, "text", None) or "").strip()
    if not reply_text:
        raise ChatbotProviderError(
            "The AI assistant returned an empty response. Please try rephrasing your question.",
            status_code=502,
            code="gemini_empty_response",
        )

    return reply_text
