import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KEYS, readJSON, writeJSON } from "../lib/storage";
import { makeTitle, uid } from "../lib/format";

export const DEFAULT_SETTINGS = {
  model: "",
  temperature: 0.7,
  maxTokens: 0,
  systemPrompt:
    "Kamu adalah asisten AI yang membantu, jelas, dan ringkas. Jawab dengan bahasa yang digunakan pengguna. Gunakan markdown bila membantu.",
  workspace: "",
  agentMode: true,
  allowWrite: false,
  allowCommand: false,
  fullAccess: false,
};

function createConversation() {
  return {
    id: uid(),
    title: "Percakapan baru",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  };
}

export function useChatStore() {
  const [conversations, setConversations] = useState(() => {
    const saved = readJSON(KEYS.conversations, []);
    return Array.isArray(saved)
      ? saved.filter((item) => item?.id && Array.isArray(item.messages))
      : [];
  });
  const [activeId, setActiveId] = useState(() => readJSON(KEYS.activeId, null));
  const [settings, setSettings] = useState(() => ({
    ...DEFAULT_SETTINGS,
    ...readJSON(KEYS.settings, {}),
  }));

  useEffect(() => {
    writeJSON(KEYS.conversations, conversations);
  }, [conversations]);

  useEffect(() => {
    writeJSON(KEYS.activeId, activeId);
  }, [activeId]);

  useEffect(() => {
    writeJSON(KEYS.settings, settings);
  }, [settings]);

  const activeConversation = useMemo(
    () => conversations.find((item) => item.id === activeId) || null,
    [conversations, activeId]
  );

  const createNewConversation = useCallback(() => {
    const conversation = createConversation();
    setConversations((prev) => [conversation, ...prev]);
    setActiveId(conversation.id);
    return conversation;
  }, []);

  // Pastikan selalu ada percakapan aktif saat aplikasi dibuka.
  // Ref guard mencegah pembuatan ganda saat React StrictMode menjalankan effect 2x.
  const bootstrapped = useRef(false);
  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;

    if (conversations.length === 0) {
      createNewConversation();
    } else if (!conversations.some((item) => item.id === activeId)) {
      setActiveId(conversations[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateConversation = useCallback((id, updater) => {
    setConversations((prev) =>
      prev.map((conversation) => (conversation.id === id ? updater(conversation) : conversation))
    );
  }, []);

  const appendMessage = useCallback(
    (conversationId, message) => {
      updateConversation(conversationId, (conversation) => ({
        ...conversation,
        updatedAt: Date.now(),
        messages: [...conversation.messages, message],
      }));
    },
    [updateConversation]
  );

  const updateMessage = useCallback(
    (conversationId, messageId, patch) => {
      updateConversation(conversationId, (conversation) => ({
        ...conversation,
        updatedAt: Date.now(),
        messages: conversation.messages.map((message) =>
          message.id === messageId ? { ...message, ...patch } : message
        ),
      }));
    },
    [updateConversation]
  );

  const setConversationTitle = useCallback(
    (conversationId, title) => {
      updateConversation(conversationId, (conversation) =>
        conversation.messages.length === 0 || conversation.title === "Percakapan baru"
          ? { ...conversation, title }
          : conversation
      );
    },
    [updateConversation]
  );

  const deleteConversation = useCallback(
    (id) => {
      const remaining = conversations.filter((item) => item.id !== id);
      setConversations(remaining);
      if (activeId === id) {
        setActiveId(remaining[0]?.id || null);
      }
    },
    [conversations, activeId]
  );

  const clearConversations = useCallback(() => {
    setConversations([]);
    setActiveId(null);
  }, []);

  const renameConversation = useCallback(
    (id, title) => {
      updateConversation(id, (conversation) => ({ ...conversation, title }));
    },
    [updateConversation]
  );

  const resetActiveConversation = useCallback(() => {
    if (!activeId) return;
    updateConversation(activeId, (conversation) => ({
      ...conversation,
      title: "Percakapan baru",
      updatedAt: Date.now(),
      messages: [],
    }));
  }, [activeId, updateConversation]);

  return {
    conversations,
    activeId,
    activeConversation,
    settings,
    setSettings,
    setActiveId,
    createNewConversation,
    updateConversation,
    appendMessage,
    updateMessage,
    setConversationTitle,
    deleteConversation,
    clearConversations,
    renameConversation,
    resetActiveConversation,
    makeTitle,
  };
}
