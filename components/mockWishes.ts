export type MockWish = { id: number; text: string };

export type WishItem = MockWish & { displayId: number };

export const mockWishes: MockWish[] = [
  { id:  1, text: "올해는 꼭 퇴사하게 해주세요" },
  { id:  2, text: "우리 강아지 수술 잘 되게 해주세요" },
  { id:  3, text: "살이 5킬로만 빠지게 해주세요" },
  { id:  4, text: "올해는 짝사랑이 이루어지게 해주세요" },
  { id:  5, text: "취업 꼭 되게 해주세요" },
  { id:  6, text: "가족 모두 건강하게 해주세요" },
  { id:  7, text: "로또 한 번만 당첨되게 해주세요" },
  { id:  8, text: "시험을 꼭 붙게 해주세요" },
  { id:  9, text: "내년에는 더 행복해지게 해주세요" },
  { id: 10, text: "빚을 다 갚게 해주세요" },
];

export function pickRandomWish(): WishItem {
  const wish = mockWishes[Math.floor(Math.random() * mockWishes.length)];
  return { ...wish, displayId: Math.floor(Math.random() * 50000) + 1 };
}
