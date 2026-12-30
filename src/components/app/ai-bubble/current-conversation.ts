/** Conversația cu Habi deschisă ultima dată pe acest dispozitiv; serverul o arată numai celui care o deține. */
const CURRENT_CONVERSATION_KEY = "habi:conversation";

export function rememberConversation(id: string | null) {
  try {
    if (id) window.localStorage.setItem(CURRENT_CONVERSATION_KEY, id);
    else window.localStorage.removeItem(CURRENT_CONVERSATION_KEY);
  } catch {
    // Fără stocare locală, conversația curentă se reia din „Istoric”.
  }
}

export function rememberedConversation(): string | null {
  try {
    return window.localStorage.getItem(CURRENT_CONVERSATION_KEY);
  } catch {
    return null;
  }
}
