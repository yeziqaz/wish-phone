export type DialogueMode = 'online' | 'scene' | 'long';
export const modeKey = (id: string): string => `chat.dialogue-mode:${id}`;
export function dialogueMode(value: unknown): DialogueMode {
  return value === 'scene' || value === 'long' ? value : 'online';
}
export const narrativeRules = {
  scene: '这是面对面交流。简短描写现场可见的动作与对话，自然接住对方上一句。',
  long: '用一篇连贯的长文回应，按内容自然分段，保留细节，不拆成短信或连发短句。',
};
