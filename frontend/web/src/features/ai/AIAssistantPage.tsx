import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Send } from "lucide-react";
import { Link } from "react-router";
import { IconAction } from "../../components/IconAction";
import { projectPath } from "../../routes";
import type { apiRequest } from "../../api/client";
import type { Finding, Project } from "../../types/domain";
import type { AiChatMessage, AiChatReply, AiConversation } from "./ai.types";

// Only backend citations that resolve to authorized, loaded evidence become links.
function findingCitations(
  citations: unknown[] | undefined,
  findings: Finding[],
) {
  const ids = new Set(
    (citations || []).flatMap((item) =>
      typeof item === "object" &&
      item !== null &&
      "findingId" in item &&
      typeof item.findingId === "string"
        ? [item.findingId]
        : [],
    ),
  );
  return findings.filter((finding) => ids.has(finding.id));
}

function findingHref(projectId: string, finding: Finding) {
  const path = projectPath(projectId, "Findings", finding.scanId);
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}finding=${encodeURIComponent(finding.id)}`;
}

export function AIChat({
  projectId,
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
    [loading, setLoading] = useState(true),
    [problem, setProblem] = useState("");
  const requestVersion = useRef(0);
  const readController = useRef<AbortController | null>(null);
  const loadMessages = useCallback(
    async (id: string) => {
      readController.current?.abort();
      const controller = new AbortController();
      readController.current = controller;
      const version = ++requestVersion.current;
      setConversationId(id);
      setMessages([]);
      setLoading(true);
      setProblem("");
      try {
        const items = await api<AiChatMessage[]>(
          `/v1/projects/${projectId}/ai/conversations/${id}/messages`,
          { signal: controller.signal },
        );
        if (version === requestVersion.current) setMessages(items);
      } catch (error) {
        if (!controller.signal.aborted && version === requestVersion.current)
          setProblem(
            error instanceof Error ? error.message : "Could not load messages.",
          );
      } finally {
        if (version === requestVersion.current) setLoading(false);
      }
    },
    [api, projectId],
  );
  useEffect(() => {
    const controller = new AbortController();
    const version = ++requestVersion.current;
    setConversationId(null);
    setMessages([]);
    setConversations([]);
    setFindingId("");
    setQuestion("");
    setBusy(false);
    setLoading(true);
    setProblem("");
    void api<AiConversation[]>(`/v1/projects/${projectId}/ai/conversations`, {
      signal: controller.signal,
    })
      .then(async (items) => {
        if (version !== requestVersion.current) return;
        setConversations(items);
        if (items[0]) await loadMessages(items[0].id);
        else setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted || version !== requestVersion.current)
          return;
        setProblem(
          error instanceof Error
            ? error.message
            : "Could not load conversations.",
        );
        setLoading(false);
      });
    return () => {
      requestVersion.current += 1;
      controller.abort();
      readController.current?.abort();
    };
  }, [projectId, api, loadMessages]);
  const newConversation = () => {
    readController.current?.abort();
    requestVersion.current += 1;
    setConversationId(null);
    setMessages([]);
    setQuestion("");
    setProblem("");
    setLoading(false);
  };
  const send = async () => {
    const text = question.trim();
    if (text.length < 2 || busy || loading) return;
    const version = ++requestVersion.current;
    const pendingId = `pending-user-${version}`;
    setBusy(true);
    setProblem("");
    setQuestion("");
    setMessages((current) => [
      ...current,
      {
        id: pendingId,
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
            conversation_id: conversationId,
          }),
        },
      );
      if (version !== requestVersion.current) return;
      setConversationId(String(result.conversationId));
      setMessages((current) => [
        ...current,
        {
          id: `assistant-${version}`,
          role: "assistant",
          content: result.answer,
          provider: result.provider,
          model: result.model,
          citations: result.citations || [],
          createdAt: new Date().toISOString(),
        },
      ]);
      // A failed list refresh must not reclassify a saved answer as a failed send.
      void api<AiConversation[]>(`/v1/projects/${projectId}/ai/conversations`)
        .then((items) => {
          if (version === requestVersion.current) setConversations(items);
        })
        .catch(() => undefined);
    } catch (error) {
      if (version !== requestVersion.current) return;
      setMessages((current) =>
        current.filter((message) => message.id !== pendingId),
      );
      setQuestion(text);
      setProblem(
        error instanceof Error
          ? error.message
          : "Could not send the question. Your draft has been restored.",
      );
    } finally {
      if (version === requestVersion.current) setBusy(false);
    }
  };
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>AI Assistant</h1>
          <p>Ask about this project's scans and findings.</p>
        </div>
        <IconAction
          label="New conversation"
          disabled={busy}
          onClick={newConversation}
        >
          <Plus size={18} />
        </IconAction>
      </div>
      <div className="aichatlayout">
        <aside className="card chatthreads">
          <h2 className="card-heading">Conversations</h2>
          {conversations.map((item) => (
            <button
              key={item.id}
              className={
                String(item.id) === String(conversationId) ? "active" : ""
              }
              aria-current={
                String(item.id) === String(conversationId) ? "true" : undefined
              }
              disabled={busy}
              onClick={() => void loadMessages(item.id)}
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
        <section className="card chatpanel" aria-busy={busy || loading}>
          <div className="chatnotice">
            AI can explain authorized project evidence but cannot change
            findings, run scans, or replace human review.
          </div>
          <div
            className="chatmessages"
            role="log"
            aria-label="Conversation messages"
            aria-live="polite"
          >
            {loading && (
              <p role="status" className="empty">
                Loading conversation…
              </p>
            )}
            {messages.map((message) => {
              const cited =
                message.role === "assistant"
                  ? findingCitations(message.citations, findings)
                  : [];
              return (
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
                  {cited.length > 0 && (
                    <ul aria-label="Cited findings">
                      {cited.map((finding) => (
                        <li key={finding.id}>
                          <Link to={findingHref(projectId, finding)}>
                            {finding.severity} · {finding.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              );
            })}
            {!messages.length && !loading && (
              <div className="chatwelcome">
                <b>How can I help with this project's security?</b>
                <span>
                  Try “Summarize the highest-risk findings”, “Could this be a
                  false positive?”, or “Give me remediation and verification
                  steps.”
                </span>
              </div>
            )}
            {busy && <p role="status">Waiting for the provider’s response…</p>}
          </div>
          {problem && (
            <div className="alert danger" role="alert">
              {problem}
            </div>
          )}
          <div className="chatcontext">
            <label>
              Optional finding context
              <select
                disabled={busy}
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
          <form
            className="chatcomposer"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <textarea
              aria-label="Ask SecureHub AI"
              disabled={busy || loading}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Ask about scan results, risk, false positives, remediation…"
              rows={3}
            />
            <IconAction
              label={busy ? "Thinking" : "Send"}
              type="submit"
              disabled={busy || loading || question.trim().length < 2}
            >
              <Send size={18} />
            </IconAction>
          </form>
        </section>
      </div>
    </>
  );
}
