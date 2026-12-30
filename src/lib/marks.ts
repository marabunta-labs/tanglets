/** What the ropes join. */

/** Ready-made sets, ten of each: who starts, and what they may get. */
export const THEMES: [string, string][] = [
  ['🐶🐱🐰🐵🐭🐻🐼🐔🐷🦊', '🍕🍎🍌🧀🥕🍓🍉🍪🍇🌽'],
  ['👧👦👵👴👶👩👨👸🤴👮', '🎈🚗🧸⚽🎁🚲🎸🛴🎨🎮'],
  ['🐧🐸🦆🐨🐯🐮🦁🐹🐺🐙', '🐟🐠🐡🦈🦀🐢🐳🦐🐚👢'],
  ['🚒🐘💧🚿⛲🐳☔🧊🍼🌊', '🌻🌳🌵🌹🍅🔥🐟🛁🚗🌷'],
  ['👽🤖👾🚀🛸🐵🦖👻🐱🦄', '🌍🌙⭐🌞🌈⚡🔭📡💎🍩'],
  ['🔋⚡🌞🔥💧🐹🚲🌋🔌🧲', '💡📺💻📱🎮🎧📻🚨📷⏰'],
]
export const PRIZES = ['🏆', '🧀', '🌻', '💎', '🦴', '🎁', '🍦', '👑']
export const DUDS = ['💣', '👻', '🌵', '💤', '🦂', '🧦', '🐌']

/** Splits what the user typed: words by commas or spaces, and emojis one by one. */
export function pieces(text: string): string[] {
  if (/[,;\n]/.test(text)) return text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
  if (/[\p{L}\p{N}]{2}/u.test(text)) return text.split(/\s+/).filter(Boolean)
  return [...new Intl.Segmenter().segment(text)].map((s) => s.segment).filter((s) => s.trim())
}
