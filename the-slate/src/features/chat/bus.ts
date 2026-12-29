/** A page asks the assistant something on the recruiter's behalf (a shortcut chip): the chat box listens for this, opens, and sends it like a typed message. */
export const ASK_EVENT = 'slate:ask';
export const askAssistant = (question: string): void => { window.dispatchEvent(new CustomEvent<string>(ASK_EVENT, { detail: question })); };
