export interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  provider?: string;
  model?: string;
  citations?: unknown[];
}
export interface AiConversation {
  id: string;
  title: string;
  updatedAt: string;
}
export interface AiChatReply {
  conversationId: string;
  answer: string;
  provider: string;
  model: string;
  citations?: unknown[];
}
