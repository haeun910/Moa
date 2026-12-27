// 이름 뒤에 붙는 조사를 받침에 맞게 고름 ('토익을', '논문을' / '운동을', '영어를')
// 한글이 아니면 숫자는 읽는 소리로, 그 밖(영문 등)은 받침 없음으로 봄
const DIGIT_HAS_FINAL = new Set(['0', '1', '3', '6', '7', '8']); // 영 일 삼 육 칠 팔

export function hasFinalConsonant(word: string): boolean {
  const last = word.trim().replace(/[\s)\]}'"’”.!?]+$/u, '').slice(-1);
  if (!last) return false;
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  return DIGIT_HAS_FINAL.has(last);
}

export function withObjectParticle(word: string): string {
  return `${word}${hasFinalConsonant(word) ? '을' : '를'}`;
}

export function withTopicParticle(word: string): string {
  return `${word}${hasFinalConsonant(word) ? '은' : '는'}`;
}
