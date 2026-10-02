export interface AiGuardrails {
  allowHostedAi: boolean;
  redactSecrets: boolean;
  redactPii: boolean;
  requireHumanReview: boolean;
  monthlyTokenBudget: number;
}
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
export interface AiGuardrailSettings {
  canManage?: boolean;
  allowHostedAi?: boolean;
  redactSecrets?: boolean;
  redactPii?: boolean;
  requireHumanReview?: boolean;
  maxFindings?: number;
  maxReferenceChars?: number;
  minConfidence?: number;
  monthlyTokenBudget?: number;
  allowedProviders?: string[];
  tokensUsed?: number;
  tokensRemaining?: number;
  usagePercent?: number;
  usageResetsAt?: string;
}
export interface AiGovernance {
  aiInventory?: {
    providers: {
      id: string;
      name: string;
      model: string;
      configured: boolean;
    }[];
    selected?: string;
  };
  lineage?: Record<string, string | number>;
  auditLogs?: {
    id: string;
    createdAt: string;
    actor: string;
    action: string;
    resourceType: string;
    resourceId?: string;
  }[];
}
