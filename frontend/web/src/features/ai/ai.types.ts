export interface AiGuardrails { allowHostedAi: boolean; redactSecrets: boolean; redactPii: boolean; requireHumanReview: boolean; monthlyTokenBudget: number }
export interface AiChatMessage { id: string; role: "user" | "assistant"; content: string; createdAt?: string }
