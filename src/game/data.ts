export type RegionId =
  | 'prefrontal'
  | 'motor'
  | 'parietal'
  | 'occipital'
  | 'temporal'
  | 'cerebellum'
  | 'hippocampus'

export type GameId =
  | 'prefrontal'
  | 'motor'
  | 'parietal'
  | 'speed'
  | 'occipital'
  | 'temporal'
  | 'cerebellum'
  | 'hippocampus'

export type AgeGroup = 'kid' | 'teen' | 'adult' | 'senior'

export interface RegionInfo {
  id: RegionId
  name: string
  kidAlias: string
  color: string
  lightBg: string
  darkBg: string
  glow: string
  where: string
  kidWhere: string
  desc: string
  kidDesc: string
  tips: Record<AgeGroup, readonly string[]>
  view: readonly [number, number]
  anchor: readonly [number, number, number]
}

export interface GameMeta {
  id: GameId
  region: RegionId
  name: string
  tag: string
  help: string
  kidHelp: string
  rounds: number
  passRate: number
  keyHint: string
}

export interface AgeMode {
  id: AgeGroup
  name: string
  span: string
  tagline: string
  badgeColor: string
  slow: number
  start: number
  less: number
}

export const REGION_IDS: readonly RegionId[] = [
  'prefrontal',
  'motor',
  'parietal',
  'occipital',
  'temporal',
  'cerebellum',
  'hippocampus',
] as const

export const GAME_IDS: readonly GameId[] = [
  'prefrontal',
  'motor',
  'parietal',
  'speed',
  'occipital',
  'temporal',
  'cerebellum',
  'hippocampus',
] as const

export const REGIONS: Record<RegionId, RegionInfo> = {
  prefrontal: {
    id: 'prefrontal',
    name: '전전두엽',
    kidAlias: '생각 대장',
    color: '#ff6b81',
    lightBg: '#ffe0e4',
    darkBg: '#3a1224',
    glow: '#ff96a7',
    where: '이마 바로 뒤, 뇌의 맨 앞쪽',
    kidWhere: '이마 바로 뒤에 있어요',
    desc: '계획 세우기, 판단, 충동 참기, 정보를 잠깐 붙잡고 다루기(작업기억)를 맡아요. 뇌의 "지휘자" 같은 곳이에요.',
    kidDesc: '무엇을 먼저 할지 정하고, 하고 싶은 걸 꾹 참게 도와줘요. 뇌의 대장이에요!',
    tips: {
      kid: ['가위바위보에서 일부러 져보기', '"무궁화 꽃이 피었습니다" 놀이', '내일 가방을 스스로 챙기기'],
      teen: ['공부 전에 오늘 할 일 3개만 순서 정하기', '공부할 때 휴대폰은 다른 방에 두기', '전략 보드게임이나 체스 하기'],
      adult: ['전화번호를 거꾸로 말해보기', '하루 할 일의 순서를 직접 짜보기', '전략이 필요한 보드게임 하기'],
      senior: ['장 볼 목록을 외워서 가보기', '오늘 할 일 순서를 적어보기', '바둑·장기·화투로 수 생각하기'],
    },
    view: [-0.58, 0.16],
    anchor: [0.32, 0.34, 0.88],
  },
  motor: {
    id: 'motor',
    name: '운동·감각 영역',
    kidAlias: '움직임 대장',
    color: '#ffaa4c',
    lightBg: '#ffe7c7',
    darkBg: '#3d1e08',
    glow: '#ffc987',
    where: '정수리에서 귀 쪽으로 내려오는 띠 자리',
    kidWhere: '머리 꼭대기에서 귀 쪽으로 내려와요',
    desc: '몸을 원하는 대로 움직이고, 만지는 느낌을 받아들여요. 왼쪽 뇌가 주로 오른쪽 몸을 담당해요.',
    kidDesc: '손과 발을 움직이고, 만졌을 때 느낌을 알게 해줘요.',
    tips: {
      kid: ['반대 손으로 그림 그려보기', '공 튀기기', '젓가락으로 콩 옮기기'],
      teen: ['새 악기나 춤 동작 배우기', '타자 연습을 정확하게 하기', '공부 사이에 몸 움직이기'],
      adult: ['평소 안 쓰는 손으로 양치하기', '악기 연주나 손가락 운동', '새로운 운동 동작 배우기'],
      senior: ['손가락 하나씩 접고 펴기', '손으로 편지나 일기 쓰기', '의자를 잡고 발뒤꿈치 들기'],
    },
    view: [-1.38, 0.56],
    anchor: [0.54, 0.62, 0.24],
  },
  parietal: {
    id: 'parietal',
    name: '두정엽',
    kidAlias: '길 찾기 대장',
    color: '#f5d547',
    lightBg: '#fff3ba',
    darkBg: '#352704',
    glow: '#ffe98a',
    where: '머리 위쪽 뒷부분',
    kidWhere: '머리 위의 뒤쪽이에요',
    desc: '공간을 파악하고 방향과 거리를 느끼며, 주의를 옮기는 일을 해요. 숫자 양을 가늠할 때도 써요.',
    kidDesc: '어디가 앞이고 옆인지, 물건이 얼마나 먼지 알려줘요.',
    tips: {
      kid: ['퍼즐 맞추기', '블록으로 집 만들기', '종이접기'],
      teen: ['도형 문제를 머릿속으로 먼저 돌려보기', '지도 앱 없이 길 찾아보기', '입체 퍼즐 맞추기'],
      adult: ['지도를 보고 머릿속으로 길 그려보기', '퍼즐·블록 맞추기', '종이접기 하기'],
      senior: ['산책길을 머릿속으로 그려보기', '조각 퍼즐 맞추기', '종이접기나 뜨개질 하기'],
    },
    view: [-2.18, 0.54],
    anchor: [0.48, 0.58, -0.44],
  },
  occipital: {
    id: 'occipital',
    name: '후두엽',
    kidAlias: '보기 대장',
    color: '#a97bff',
    lightBg: '#e5d8ff',
    darkBg: '#231647',
    glow: '#cbaeff',
    where: '뒤통수 쪽',
    kidWhere: '뒤통수 쪽이에요',
    desc: '눈으로 들어온 색, 모양, 움직임을 처음 분석하는 시각의 중심이에요.',
    kidDesc: '눈으로 본 색과 모양을 알아보게 해줘요. 눈은 앞에 있는데 보는 뇌는 뒤에 있어요!',
    tips: {
      kid: ['다른 그림 찾기', '본 것을 그림으로 그리기', '숨은그림찾기'],
      teen: ['노트에 그림과 도표로 정리하기', '관찰 스케치 하기', '사진 보고 떠올려 그리기'],
      adult: ['틀린 그림 찾기', '주변을 보고 눈 감고 떠올려 그리기', '관찰 스케치 하기'],
      senior: ['사진 속 물건을 보고 말해보기', '다른 그림 찾기', '꽃이나 풍경 그리기'],
    },
    view: [2.78, 0.12],
    anchor: [0.3, 0.18, -1.04],
  },
  temporal: {
    id: 'temporal',
    name: '측두엽',
    kidAlias: '듣기·말 대장',
    color: '#4fd69c',
    lightBg: '#cbf4df',
    darkBg: '#0b3224',
    glow: '#88f0c2',
    where: '양쪽 귀 옆',
    kidWhere: '양쪽 귀 옆이에요',
    desc: '소리를 듣고 말을 이해하며, 단어와 사물의 뜻을 저장하는 데 관여해요.',
    kidDesc: '소리를 듣고, 말과 낱말의 뜻을 알게 해줘요.',
    tips: {
      kid: ['끝말잇기', '책 읽고 이야기해 주기', '노래 듣고 따라 부르기'],
      teen: ['배운 내용을 친구에게 설명하기', '영어 단어를 소리 내어 외우기', '읽은 글을 세 문장으로 줄이기'],
      adult: ['읽은 내용을 남에게 말로 설명하기', '외국어 단어 소리 내어 익히기', '끝말잇기 하기'],
      senior: ['신문 기사를 읽고 가족에게 이야기하기', '노래 가사를 외워 부르기', '끝말잇기 하기'],
    },
    view: [-1.57, 0.02],
    anchor: [0.76, -0.1, 0.06],
  },
  cerebellum: {
    id: 'cerebellum',
    name: '소뇌',
    kidAlias: '균형 대장',
    color: '#4cc4f0',
    lightBg: '#caeefb',
    darkBg: '#0a2a3c',
    glow: '#8ee0ff',
    where: '뒤통수 아래쪽',
    kidWhere: '뒤통수 아래에 있는 작은 뇌예요',
    desc: '움직임의 균형과 타이밍을 정밀하게 다듬어요. 자전거 타기가 몸에 익는 것도 소뇌 덕이 커요.',
    kidDesc: '넘어지지 않게 균형을 잡고, 딱 맞는 순간에 움직이게 해줘요.',
    tips: {
      kid: ['한 발로 서기', '줄넘기', '공 던지고 받기'],
      teen: ['한 발로 서서 균형 잡기', '리듬에 맞춰 손뼉 치기', '구기 운동 하기'],
      adult: ['한 발로 서기', '춤이나 리듬에 맞춰 손뼉 치기', '공 던지고 받기'],
      senior: ['튼튼한 의자를 잡고 한 발로 서기', '음악에 맞춰 손뼉 치기', '가볍게 공 주고받기'],
    },
    view: [2.56, -0.16],
    anchor: [0.34, -0.48, -0.78],
  },
  hippocampus: {
    id: 'hippocampus',
    name: '해마',
    kidAlias: '기억 창고',
    color: '#ff6ad5',
    lightBg: '#ffd6f4',
    darkBg: '#3a0e32',
    glow: '#ff9ee5',
    where: '겉에서는 안 보이는 뇌 속 깊은 곳, 측두엽 안쪽',
    kidWhere: '뇌 속 깊은 곳에 숨어 있어요',
    desc: '새로 겪은 일을 오래가는 기억으로 옮기고, 장소와 길을 기억해요.',
    kidDesc: '오늘 있었던 일을 오래 기억하게 도와줘요. 바다 동물 해마를 닮아서 이름이 해마예요!',
    tips: {
      kid: ['자기 전에 오늘 있었던 일 말하기', '카드 짝 맞추기', '일찍 푹 자기'],
      teen: ['책을 덮고 배운 것 떠올려 쓰기', '하루, 사흘, 일주일 뒤에 다시 보기', '시험 전날에도 충분히 자기'],
      adult: ['자기 전에 오늘 일 순서대로 떠올리기', '처음 가는 길을 지도 없이 되짚기', '충분히 자기 (기억 정리에 중요해요)'],
      senior: ['오늘 만난 사람과 한 일 떠올리기', '옛 사진을 보며 이야기하기', '매일 걷고 충분히 자기'],
    },
    view: [-1.57, 0.1],
    anchor: [0.38, -0.18, 0.04],
  },
}

export const GAMES: Record<GameId, GameMeta> = {
  prefrontal: {
    id: 'prefrontal',
    region: 'prefrontal',
    name: '숫자 거꾸로 기억하기',
    tag: '작업기억',
    help: '차례로 나타나는 숫자를 기억했다가 거꾸로 누르세요. 5문제.',
    kidHelp: '숫자를 잘 보고, 거꾸로 눌러요! 1, 2가 나오면 2, 1이에요.',
    rounds: 5,
    passRate: 0.6,
    keyHint: '키보드 0~9 · Backspace',
  },
  motor: {
    id: 'motor',
    region: 'motor',
    name: '빠르게 터치하기',
    tag: '반응속도',
    help: '빛나는 점이 사라지기 전에 누르세요. 다른 칸을 누르면 놓친 거예요. 점 20개.',
    kidHelp: '빛나는 점이 나타나면 얼른 톡! 눌러요.',
    rounds: 20,
    passRate: 0.6,
    keyHint: '터치 또는 클릭',
  },
  parietal: {
    id: 'parietal',
    region: 'parietal',
    name: '도형 돌려보기',
    tag: '공간회전',
    help: '위 도형을 돌리기만 한 진짜 모양을 넷 중에 고르세요. 나머지는 거울처럼 뒤집혔어요. 10문제.',
    kidHelp: '위 모양을 빙글 돌린 것은 어느 것일까요? 하나만 진짜예요!',
    rounds: 10,
    passRate: 0.6,
    keyHint: '키보드 1~4 또는 클릭',
  },
  speed: {
    id: 'speed',
    region: 'parietal',
    name: '동시에 보기',
    tag: '분할주의',
    help: '가운데 모양과 바깥쪽 별(★)이 동시에 잠깐 나타나요. 가운데 모양과 별 위치 둘 다 맞히세요. 10문제.',
    kidHelp: '가운데 모양과 별을 한꺼번에 봐요. 어떤 모양이었고, 별은 어디 있었나요?',
    rounds: 10,
    passRate: 0.6,
    keyHint: '터치 또는 클릭',
  },
  occipital: {
    id: 'occipital',
    region: 'occipital',
    name: '다른 색 찾기',
    tag: '시각변별',
    help: '밝기가 살짝 다른 한 칸을 제한 시간 안에 찾으세요. 10문제.',
    kidHelp: '혼자만 색이 다른 칸을 얼른 찾아요!',
    rounds: 10,
    passRate: 0.6,
    keyHint: '터치 또는 클릭',
  },
  temporal: {
    id: 'temporal',
    region: 'temporal',
    name: '단어 기억하기',
    tag: '언어기억',
    help: '단어를 외운 뒤, 섞인 단어 중에서 아까 본 것만 골라내세요. 틀린 단어를 고르면 점수가 깎여요.',
    kidHelp: '낱말을 외운 다음, 아까 본 낱말만 골라요.',
    rounds: 1,
    passRate: 0.6,
    keyHint: '터치 또는 클릭',
  },
  cerebellum: {
    id: 'cerebellum',
    region: 'cerebellum',
    name: '타이밍 맞추기',
    tag: '정밀타이밍',
    help: '움직이는 바늘이 색칠된 목표 구간 안에 들어올 때 멈추세요. 10번.',
    kidHelp: '움직이는 바늘이 색칠된 칸에 들어오면 멈춰!',
    rounds: 10,
    passRate: 0.6,
    keyHint: 'Space / Enter 또는 버튼',
  },
  hippocampus: {
    id: 'hippocampus',
    region: 'hippocampus',
    name: '위치 기억하기',
    tag: '공간기억',
    help: '빛난 칸의 위치를 모두 기억해 차례와 상관없이 누르세요. 5문제.',
    kidHelp: '반짝인 칸을 잘 기억했다가 모두 눌러요.',
    rounds: 5,
    passRate: 0.6,
    keyHint: '터치 또는 클릭',
  },
}

export const AGE_MODES: Record<AgeGroup, AgeMode> = {
  kid: {
    id: 'kid',
    name: '어린이',
    span: '12세 이하',
    tagline: '친근한 뇌 대장 설명 · 여유로운 속도',
    badgeColor: '#f5d547',
    slow: 1.5,
    start: 1,
    less: 1,
  },
  teen: {
    id: 'teen',
    name: '청소년',
    span: '13~18세',
    tagline: '공부·집중 팁 · 표준 속도 2단계 시작',
    badgeColor: '#ff7a8a',
    slow: 1.0,
    start: 2,
    less: 0,
  },
  adult: {
    id: 'adult',
    name: '성인',
    span: '19~64세',
    tagline: '생활 훈련 팁 · 표준 속도 2단계 시작',
    badgeColor: '#56c4f0',
    slow: 1.0,
    start: 2,
    less: 0,
  },
  senior: {
    id: 'senior',
    name: '시니어',
    span: '65세 이상',
    tagline: '큰 글씨·고대비 화면 · 차분한 속도',
    badgeColor: '#5fd39a',
    slow: 1.6,
    start: 1,
    less: 0,
  },
}

export const AGE_LIST: readonly AgeMode[] = [
  AGE_MODES.kid,
  AGE_MODES.teen,
  AGE_MODES.adult,
  AGE_MODES.senior,
]

export function getDisclaimer(age: AgeGroup | null): string {
  if (age === 'kid') {
    return '열 번 중 여섯 번 넘게 맞히면 부위가 반짝여요. 틀려도 괜찮아요!'
  }
  if (age === 'senior') {
    return '정확도 60%를 넘으면 완료예요. 뇌 모양은 이해를 돕기 위해 단순화했으며, 게임 점수로 기억력 상태를 판단할 수는 없어요. 걱정되는 점이 있으면 병원이나 가까운 치매안심센터에서 상담해 보세요.'
  }
  return '정확도 60%를 넘으면 해당 부위의 시냅스가 활성화돼요. 뇌 모양과 경계는 교육용으로 단순화했으며, 연습한 과제 실력은 늘 수 있으나 지능 향상이나 치매 예방을 보장하지 않는 비의료용 게임입니다.'
}

/** Asymmetric chiral polyomino shapes (rotating never equals mirroring). */
export const POLYOMINOES: readonly (readonly (readonly [number, number])[])[] = [
  [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]],
  [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3]],
  [[1, 0], [1, 1], [1, 2], [0, 2], [0, 3]],
  [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]],
  [[1, 0], [0, 1], [1, 1], [1, 2], [1, 3]],
  [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]],
  [[0, 0], [0, 1], [1, 1], [2, 1], [2, 2]],
  [[0, 1], [1, 0], [1, 1], [2, 1], [2, 2]],
] as const

export const WORD_BANK: readonly string[] = [
  '사과', '기차', '구름', '연필', '바다', '호랑이', '우산', '시계',
  '의자', '나비', '모자', '감자', '피아노', '등대', '열쇠', '거울',
  '수박', '다리', '편지', '양말', '촛불', '지도', '고래', '단추',
  '버섯', '안경', '풍선', '냄비', '토끼', '사다리', '장갑', '창문',
  '딸기', '망치', '베개', '자전거', '별빛', '나침반', '책상', '도토리',
  '바구니', '펭귄', '소라', '깃털', '무지개', '물고기', '종이배', '가방',
  '손전등', '카메라', '도서관', '눈사람', '해바라기', '주전자', '풍차', '다람쥐',
  '망원경', '오르골', '도화지', '우체통', '연못', '모래시계', '참새', '낙엽',
] as const

export const COMPASS_LABELS = [
  '위', '오른쪽 위', '오른쪽', '오른쪽 아래',
  '아래', '왼쪽 아래', '왼쪽', '왼쪽 위',
] as const

export function getMasteryTitle(awakenedCount: number, totalPlays: number): string {
  if (awakenedCount >= 7) return '시냅스 아틀라스 마스터'
  if (awakenedCount >= 5) return '대뇌 네트워크 항해사'
  if (awakenedCount >= 3) return '신경 회로 탐험가'
  if (awakenedCount >= 1 || totalPlays >= 3) return '첫 시냅스 연결자'
  return '두뇌 탐험 입문자'
}
