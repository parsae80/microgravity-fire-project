from __future__ import annotations

from typing import Any

from langchain_core.runnables import RunnableConfig

from ai_engine.agents.router import route_question
from ai_engine.agents.state import WorkflowState


def build_workflow(agent_factory: Any, checkpointer: Any = None) -> Any:
    """Build the small LangGraph workflow around the standard LangChain agent."""
    try:
        from langgraph.graph import END, START, StateGraph
    except ImportError as exc:
        raise RuntimeError("Install langgraph from backend/requirements.txt.") from exc

    async def route_node(state: WorkflowState) -> dict[str, Any]:
        route = route_question(state["question"])
        return {"intent": route.intent, "selected_tools": list(route.tools)}

    async def agent_node(state: WorkflowState, config: RunnableConfig) -> dict[str, Any]:
        graph = agent_factory(state["selected_tools"])
        messages: list[dict[str, str]] = []
        for item in state.get("history", [])[-20:]:
            role = item.get("role")
            content = item.get("content")
            if role in ("user", "assistant") and isinstance(content, str):
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": state["question"]})
        # Pass the outer run's callbacks so astream_events() also reports the inner agent's
        # tool calls and model tokens (Python < 3.11 does not propagate them automatically).
        result = await graph.ainvoke(
            {"messages": messages},
            {"callbacks": config.get("callbacks"),
             "configurable": {"thread_id": state["conversation_id"]},
             "recursion_limit": 2 * int(state.get("max_steps", 6)) + 2},
        )
        return {"agent_result": result}

    workflow = StateGraph(WorkflowState)
    workflow.add_node("route", route_node)
    workflow.add_node("agent", agent_node)
    workflow.add_edge(START, "route")
    workflow.add_edge("route", "agent")
    workflow.add_edge("agent", END)
    return workflow.compile(checkpointer=checkpointer)
