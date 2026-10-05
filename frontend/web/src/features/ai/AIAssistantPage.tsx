import { useCallback, useEffect, useRef, useState } from "react";
import type { apiRequest } from "../../api/client";
import type { Finding, Project } from "../../types/domain";
import type { AiChatMessage, AiChatReply, AiConversation } from "./ai.types";

export function AIChat({
  projectId,
  project,
  findings,
  api,
}: {
  projectId: string;
  project: Project;
  findings: Finding[];
  api: typeof apiRequest;
}) {
  const [conversations, setConversations] = useState<AiConversation[]>([]),
    [conversationId, setConversationId] = useState<string | null>(null),
    [messages, setMessages] = useState<AiChatMessage[]>([]),
    [question, setQuestion] = useState(""),
    [findingId, setFindingId] = useState(""),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState("");
  const activeProject = useRef(projectId);
  activeProject.current = projectId;
  const loadMessages = useCallback(
    async (id: string) => {
      setConversationId(id);
      setProblem("");
      try {
        const items = await api<AiChatMessage[]>(
          `/v1/projects/${projectId}/ai/conversations/${id}/messages`,
        );
        if (activeProject.current === projectId) setMessages(items);
      } catch (e: unknown) {
        if (activeProject.current === projectId)
          setProblem(
            e instanceof Error ? e.message : "Could not load messages.",
          );
      }
    },
    [api, projectId],
  );
  const loadConversations = useCallback(
    async (selectLatest = true) => {
      try {
        const items = await api<AiConversation[]>(
          `/v1/projects/${projectId}/ai/conversations`,
        );
        if (activeProject.current !== projectId) return;
        setConversations(items);
        if (selectLatest && items[0]) await loadMessages(items[0].id);
      } catch (e: unknown) {
        if (activeProject.current === projectId)
          setProblem(
            e instanceof Error ? e.message : "Could not load conversations.",
          );
      }
    },
    [api, loadMessages, projectId],
  );
  useEffect(() => {
    setConversationId(null);
    setMessages([]);
    setConversations([]);
    setBusy(false);
    setProblem("");
    void loadConversations();
  }, [projectId, loadConversations]);
  const newConversation = () => {
    setConversationId(null);
    setMessages([]);
    setQuestion("");
    setProblem("");
  };
  const send = async () => {
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true);
    setProblem("");
    setQuestion("");
    setMessages((current) => [
      ...current,
      {
        id: `pending-user-${Date.now()}`,
        role: "user",
        content: text,
        createdAt: new Date().toISOString(),
      },
    ]);
    try {
      const result = await api<AiChatReply>(
        `/v1/projects/${projectId}/ai/chat`,
        {
          method: "POST",
          body: JSON.stringify({
            question: text,
            finding_id: findingId || null,
            conversation_id: conversationId || null,
          }),
        },
      );
      if (activeProject.current !== projectId) return;
      setConversationId(String(result.conversationId));
      setMessages((current) => [
        ...current,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: result.answer,
          provider: result.provider,
          model: result.model,
          citations: result.citations || [],
          createdAt: new Date().toISOString(),
        },
      ]);
      const items = await api<AiConversation[]>(
        `/v1/projects/${projectId}/ai/conversations`,
      );
      if (activeProject.current === projectId) setConversations(items);
    } catch (e: unknown) {
      if (activeProject.current === projectId)
        setProblem(
          e instanceof Error ? e.message : "Could not send the question.",
        );
    } finally {
      if (activeProject.current === projectId) setBusy(false);
    }
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <span className="overline dark">SECURITY COPILOT</span>
          <h1>AI Assistant</h1>
          <p>
            Ask questions about scans, findings, risk, remediation, and
            verification in {project?.name || "this project"}.
          </p>
        </div>
        <button className="secondary" onClick={newConversation}>
          + New conversation
        </button>
      </div>
      <div className="aichatlayout">
        <aside className="card chatthreads">
          <h3>Conversations</h3>
          {conversations.map((item) => (
            <button
              key={item.id}
              className={
                String(item.id) === String(conversationId) ? "active" : ""
              }
              onClick={() => loadMessages(item.id)}
            >
              <b>{item.title}</b>
              <small>{new Date(item.updatedAt).toLocaleString()}</small>
            </button>
          ))}
          {!conversations.length && (
            <div className="empty">
              Your project conversations will appear here.
            </div>
          )}
        </aside>
        <section className="card chatpanel">
          <div className="chatnotice">
            AI can explain authorized project evidence but cannot change
            findings, run scans, or replace human review.
          </div>
          <div className="chatmessages">
            {messages.map((message) => (
              <article
                key={message.id}
                className={"chatmessage " + message.role}
              >
                <div>{message.content}</div>
                {message.role === "assistant" && (
                  <small>
                    {message.provider} · {message.model}
                    {message.citations?.length
                      ? ` · ${message.citations.length} finding citation(s)`
                      : ""}
                  </small>
                )}
              </article>
            ))}
            {!messages.length && (
              <div className="chatwelcome">
                <b>How can I help with this project's security?</b>
                <span>
                  Try “Summarize the highest-risk findings”, “Could this be a
                  false positive?”, or “Give me remediation and verification
                  steps.”
                </span>
              </div>
            )}
          </div>
          {problem && <div className="alert danger">{problem}</div>}
          <div className="chatcontext">
            <label>
              Optional finding context
              <select
                value={findingId}
                onChange={(e) => setFindingId(e.target.value)}
              >
                <option value="">Recent project findings</option>
                {findings.slice(0, 100).map((finding) => (
                  <option key={finding.id} value={finding.id}>
                    {finding.severity} — {finding.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="chatcomposer">
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Ask about scan results, risk, false positives, remediation…"
              rows={3}
            />
            <button
              className="primary"
              disabled={busy || question.trim().length < 2}
              onClick={send}
            >
              {busy ? "Thinking…" : "Send →"}
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
