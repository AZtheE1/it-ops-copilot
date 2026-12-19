"use client";

import { useAuth } from "@/components/AuthProvider";
import { getConversations } from "@/lib/api";
import { toApiError, type ApiError } from "@/lib/errors";
import type { Conversation } from "@/lib/types";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface CopilotContextValue {
  conversations: Conversation[];
  conversationsLoading: boolean;
  conversationsError: ApiError | null;
  refreshConversations: () => Promise<void>;
  activeConversationId: string | null;
  selectConversation: (conversationId: string) => void;
  startNewChat: () => void;
  newChatNonce: number;
  chatBusy: boolean;
  setChatBusy: (busy: boolean) => void;
  queuedPrompt: string | null;
  queuePrompt: (prompt: string) => void;
  consumeQueuedPrompt: () => void;
}

const CopilotContext = createContext<CopilotContextValue | null>(null);

export function useCopilot(): CopilotContextValue {
  const context = useContext(CopilotContext);
  if (!context) {
    throw new Error("useCopilot must be used inside CopilotProvider");
  }
  return context;
}

export function CopilotProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState<ApiError | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [newChatNonce, setNewChatNonce] = useState(0);
  const [chatBusy, setChatBusyState] = useState(false);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);

  const refreshConversations = useCallback(async () => {
    if (!token) {
      setConversations([]);
      setConversationsLoading(false);
      return;
    }
    setConversationsLoading(true);
    try {
      const rows = await getConversations(token);
      setConversations(rows);
      setConversationsError(null);
    } catch (error: unknown) {
      setConversationsError(toApiError(error));
    } finally {
      setConversationsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  const selectConversation = useCallback((conversationId: string) => {
    setActiveConversationId(conversationId);
  }, []);

  const startNewChat = useCallback(() => {
    if (chatBusy) {
      return;
    }
    setActiveConversationId(null);
    setNewChatNonce((current) => current + 1);
  }, [chatBusy]);

  const setChatBusy = useCallback((busy: boolean) => {
    setChatBusyState(busy);
  }, []);

  const queuePrompt = useCallback((prompt: string) => {
    setQueuedPrompt(prompt);
  }, []);

  const consumeQueuedPrompt = useCallback(() => {
    setQueuedPrompt(null);
  }, []);

  const value = useMemo<CopilotContextValue>(
    () => ({
      conversations,
      conversationsLoading,
      conversationsError,
      refreshConversations,
      activeConversationId,
      selectConversation,
      startNewChat,
      newChatNonce,
      chatBusy,
      setChatBusy,
      queuedPrompt,
      queuePrompt,
      consumeQueuedPrompt,
    }),
    [
      conversations,
      conversationsLoading,
      conversationsError,
      refreshConversations,
      activeConversationId,
      selectConversation,
      startNewChat,
      newChatNonce,
      chatBusy,
      setChatBusy,
      queuedPrompt,
      queuePrompt,
      consumeQueuedPrompt,
    ],
  );

  return <CopilotContext.Provider value={value}>{children}</CopilotContext.Provider>;
}
