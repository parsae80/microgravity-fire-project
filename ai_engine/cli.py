from __future__ import annotations

import argparse
import asyncio
import json

from ai_engine.agents.orchestrator import AgentOrchestrator
from ai_engine.schemas.agent import AgentRequest


async def _run(question: str) -> None:
    result = await AgentOrchestrator().ainvoke(AgentRequest(question=question))
    print(json.dumps(result.model_dump(mode="json"), indent=2, ensure_ascii=False))


def main() -> None:
    parser = argparse.ArgumentParser(description="Ask the Flame in Freefall scientific agent")
    parser.add_argument("question", nargs="+", help="Research question")
    args = parser.parse_args()
    asyncio.run(_run(" ".join(args.question)))


if __name__ == "__main__":
    main()
