// 배경음악 악보 데이터
// dur: 8분음표 기준 길이 (1=8분, 2=4분, 3=점4분, 4=2분, 6=점2분, 12=점2분 두 개)
// bass: 동시 저음 (선택)

export interface SongNote {
  note: string;
  dur:  number;
  bass?: string;
}

export interface Song {
  name: string;
  bpm:  number;  // 8분음표 BPM (= quarter BPM × 2)
  notes: SongNote[];
}

export const NOTE_FREQ: Record<string, number> = {
  C2: 65.41,  D2: 73.42,  E2: 82.41,  F2: 87.31,  G2: 98.00,  A2: 110.00, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, 'F#4': 369.99, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, 'F#5': 739.99, G5: 783.99, A5: 880.00,
  _:  0,
};

export function noteHz(name: string): number {
  return NOTE_FREQ[name] ?? 0;
}

// ── 고요한 밤 거룩한 밤 (다장조, 6/8박자, bpm=110 ≒ 55 BPM 4분음표) ────────────
const silentNight: Song = {
  name: '고요한 밤 거룩한 밤',
  bpm:  110,
  notes: [
    // 고요한 밤 거룩한 밤 (반복)
    { note:'G4', dur:3, bass:'C3' }, { note:'A4', dur:1 }, { note:'G4', dur:2 },
    { note:'E4', dur:6 },
    { note:'G4', dur:3, bass:'C3' }, { note:'A4', dur:1 }, { note:'G4', dur:2 },
    { note:'E4', dur:6 },
    // 어둠에 묻힌 밤
    { note:'D5', dur:4, bass:'G3' }, { note:'D5', dur:2 },
    { note:'B4', dur:6 },
    // 주의 부모 앉아서
    { note:'C5', dur:4, bass:'C3' }, { note:'C5', dur:2 },
    { note:'G4', dur:6 },
    // 감사 기도 드릴 때
    { note:'A4', dur:4, bass:'A3' }, { note:'A4', dur:2 },
    { note:'C5', dur:3 }, { note:'B4', dur:1 }, { note:'A4', dur:2 },
    { note:'G4', dur:3, bass:'C3' }, { note:'A4', dur:1 }, { note:'G4', dur:2 },
    { note:'E4', dur:6 },
    // 아기 잘도 잔다 (1)
    { note:'A4', dur:4, bass:'A3' }, { note:'A4', dur:2 },
    { note:'C5', dur:3 }, { note:'B4', dur:1 }, { note:'A4', dur:2 },
    { note:'G4', dur:3, bass:'C3' }, { note:'A4', dur:1 }, { note:'G4', dur:2 },
    { note:'E4', dur:6 },
    // 아기 잘도 잔다 (2 변형)
    { note:'D5', dur:4, bass:'G3' }, { note:'D5', dur:2 },
    { note:'F5', dur:3 }, { note:'D5', dur:1 }, { note:'B4', dur:2 },
    { note:'C5', dur:6, bass:'C3' },
    { note:'E5', dur:6 },
    // 마지막
    { note:'C5', dur:3, bass:'C3' }, { note:'G4', dur:1 }, { note:'E4', dur:2 },
    { note:'G4', dur:3, bass:'G3' }, { note:'F4', dur:1 }, { note:'D4', dur:2 },
    { note:'C4', dur:12, bass:'C3' },
  ],
};

// ── We Wish You a Merry Christmas (사장조, 3/4박자, bpm=154 ≒ 77 BPM 4분음표) ──
// 8마디를 2번 반복. 첫 음 D4(2)는 못갖춘마디(픽업).
const weWishYou: Song = {
  name: 'We Wish You a Merry Christmas',
  bpm:  154,
  notes: [
    // === 1번째 반복 ===
    { note:'D4', dur:2 },                                                              // We (못갖춘마디)
    { note:'G4', dur:2, bass:'G3' }, { note:'G4', dur:1 }, { note:'A4', dur:1 }, { note:'G4', dur:1 }, { note:'F#4', dur:1 }, // wish you a merry
    { note:'E4', dur:2 }, { note:'E4', dur:2 },                                        // Christmas
    { note:'E4', dur:2 }, { note:'A4', dur:2, bass:'A3' }, { note:'A4', dur:1 }, { note:'B4', dur:1 }, { note:'A4', dur:1 }, { note:'G4', dur:1 }, // we wish you a merry
    { note:'F#4', dur:2, bass:'D3' }, { note:'D4', dur:2 }, { note:'D4', dur:2 },      // Christmas we wish
    { note:'B4', dur:2, bass:'G3' }, { note:'B4', dur:1 }, { note:'C5', dur:1 }, { note:'B4', dur:1 }, { note:'A4', dur:1 }, // you a
    { note:'G4', dur:2, bass:'G3' }, { note:'E4', dur:2 }, { note:'D4', dur:1 }, { note:'D4', dur:1 }, // merry Christmas and a
    { note:'E4', dur:2, bass:'D3' }, { note:'A4', dur:2 }, { note:'F#4', dur:2 }, { note:'G4', dur:6, bass:'G3' }, // happy new year
    // === 2번째 반복 ===
    { note:'D4', dur:2 },
    { note:'G4', dur:2, bass:'G3' }, { note:'G4', dur:1 }, { note:'A4', dur:1 }, { note:'G4', dur:1 }, { note:'F#4', dur:1 },
    { note:'E4', dur:2 }, { note:'E4', dur:2 },
    { note:'E4', dur:2 }, { note:'A4', dur:2, bass:'A3' }, { note:'A4', dur:1 }, { note:'B4', dur:1 }, { note:'A4', dur:1 }, { note:'G4', dur:1 },
    { note:'F#4', dur:2, bass:'D3' }, { note:'D4', dur:2 }, { note:'D4', dur:2 },
    { note:'B4', dur:2, bass:'G3' }, { note:'B4', dur:1 }, { note:'C5', dur:1 }, { note:'B4', dur:1 }, { note:'A4', dur:1 },
    { note:'G4', dur:2, bass:'G3' }, { note:'E4', dur:2 }, { note:'D4', dur:1 }, { note:'D4', dur:1 },
    { note:'E4', dur:2, bass:'D3' }, { note:'A4', dur:2 }, { note:'F#4', dur:2 }, { note:'G4', dur:6, bass:'G3' },
  ],
};

export const SONGS: Song[] = [silentNight, weWishYou];
