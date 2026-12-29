"""Compile the turn-based LangGraph interview workflow."""

from typing import Any

from langgraph.graph import END, START, StateGraph

from app.graph.nodes import build_nodes
from app.graph.routing import route_after_evaluation, route_entry
from app.graph.state import InterviewState
from app.services.interview_intelligence import InterviewIntelligence


def build_interview_graph(
    intelligence: InterviewIntelligence,
    settings: Any,
):
    """Build a graph for one interview turn.

    The service rebuilds state from SQLAlchemy on each request. Graph nodes do
    not write to the database; the service persists their returned state.
    """
    nodes = build_nodes(intelligence, settings)
    graph = StateGraph(InterviewState)

    for name, node in nodes.items():
        graph.add_node(name, node)

    graph.add_conditional_edges(
        START,
        route_entry,
        {
            "start": "next_question",
            "answer": "evaluate_answer",
            "skip": "skip_current",
            "end": "finish",
        },
    )
    graph.add_conditional_edges(
        "evaluate_answer",
        route_after_evaluation,
        {
            "followup": "followup_question",
            "next_question": "next_question",
            "finish": "finish",
        },
    )
    graph.add_edge("next_question", END)
    graph.add_edge("followup_question", END)
    graph.add_edge("skip_current", "next_question")
    graph.add_edge("finish", END)

    return graph.compile()
