// ABOUTME: LLM 不可用（未声明/积分不足/超时/结构不符）时的离线备用课程与周测，保证应用始终可用。

import type { ClozeItemDTO, ExampleDTO, TestQuestionDTO } from '../contracts/domain';

export interface FallbackWord {
  term: string;
  romanization: string;
  origin: string;
  explanation: string;
  examples: ExampleDTO[];
}

export interface FallbackLesson {
  topic: string;
  sourceStyle: string;
  passage: string;
  cloze: ClozeItemDTO[];
  words: FallbackWord[];
}

export function fallbackLesson(): FallbackLesson {
  return {
    topic: '校园的一天（离线备用课）',
    sourceStyle: '日常生活场景 / 离线内置',
    passage: '오늘은 학교에서 특별한 하루였어요. 아침 여덟 시에 친구와 같이 학교에 갔어요. 우리는 도서관에서 한국어를 공부했어요. 도서관은 조용해서 공부하기 좋은 곳이에요. 열한 시에는 선생님께서 새로운 단어를 가르쳐 주셨어요. 선생님은 학생들에게 질문을 많이 하셨어요. 점심에는 학교 식당에서 친구와 밥을 먹었어요. 오후에는 한국 영화를 보면서 대화를 연습했어요. 모르는 단어가 있으면 사전을 찾고 공책에 적었어요. 저는 매일 조금씩 한국어를 공부해요. 내일은 학교에서 한국어 시험이 있어요. 그래서 오늘 저녁에도 도서관에 가서 복습할 거예요. 친구도 같이 가자고 했어요. 우리는 내일 시험을 잘 보고 싶어요.',
    cloze: [
      { blankId: 'c1', sentence: '아침 여덟 시에 친구와 같이 ____에 갔어요.', answer: '학교', hint: '学生上课的教育机构' },
      { blankId: 'c2', sentence: '우리는 ____에서 한국어를 공부했어요.', answer: '도서관', hint: '看书、借书的安静场所' },
      { blankId: 'c3', sentence: '열한 시에는 ____께서 새로운 단어를 가르쳐 주셨어요.', answer: '선생님', hint: '教书的人（敬语形式）' },
      { blankId: 'c4', sentence: '점심에는 학교 식당에서 ____와 밥을 먹었어요.', answer: '친구', hint: '朋友' },
      { blankId: 'c5', sentence: '저는 매일 조금씩 한국어를 ____해요.', answer: '공부', hint: '学习（动词词根，后接 해요）' },
    ],
    words: [
      {
        term: '학교', romanization: 'hakgyo', origin: '汉字词，来自“學校”：학 ← 學，교 ← 校，与中文“学校”词义完全对应。',
        explanation: '学校，指实施教育、学生上课的机构。',
        examples: [
          { korean: '저는 학교에 갑니다.', translation: '我去学校。', note: '학교+에（地点助词）+가다（去）' },
          { korean: '우리 학교는 서울에 있어요.', translation: '我们学校在首尔。', note: '韩语习惯说 우리 학교（我们的学校）' },
          { korean: '학교에서 한국어를 배워요.', translation: '在学校学韩语。', note: '에서 表示动作发生的地点' },
        ],
      },
      {
        term: '학생', romanization: 'haksaeng', origin: '汉字词，来自“學生”：학 ← 學，생 ← 生。',
        explanation: '学生，在学校学习的人。',
        examples: [
          { korean: '저는 대학생이에요.', translation: '我是大学生。', note: '이에요/예요 表示“是”' },
          { korean: '학생들이 교실에 있어요.', translation: '学生们在教室里。', note: '들 是复数后缀' },
          { korean: '그 학생은 한국어를 잘해요.', translation: '那个学生韩语很好。', note: '은/는 是主题助词' },
        ],
      },
      {
        term: '선생님', romanization: 'seonsaengnim', origin: '汉字词“先生”+敬称后缀 님，现代韩语指教师。',
        explanation: '老师；님 是敬称后缀，称呼职业或身份时表示尊敬。',
        examples: [
          { korean: '선생님께 질문해요.', translation: '向老师提问。', note: '께 是 에게 的敬语形式' },
          { korean: '선생님이 친절하셔요.', translation: '老师很亲切。', note: '-시- 是敬语词缀' },
          { korean: '우리 선생님은 한국 분이에요.', translation: '我们老师是韩国人。', note: '분 是 사람（人）的敬语' },
        ],
      },
      {
        term: '공부하다', romanization: 'gongbuhada', origin: '汉字词“工夫”+하다，意为学习；汉字文化圈同源词。',
        explanation: '学习（动词），名词形为 공부。',
        examples: [
          { korean: '한국어를 공부해요.', translation: '学习韩语。', note: '를 是宾语助词' },
          { korean: '도서관에서 공부합니다.', translation: '在图书馆学习。', note: '-ㅂ니다 是正式陈述语体' },
          { korean: '매일 한 시간씩 공부해요.', translation: '每天学习一个小时。', note: '씩 表示均量“每……”' },
        ],
      },
      {
        term: '친구', romanization: 'chingu', origin: '固有词，非汉字来源，韩语核心人际关系词汇。',
        explanation: '朋友，关系亲近、经常来往的人。',
        examples: [
          { korean: '친구를 만나요.', translation: '见朋友。', note: '를 是宾语助词' },
          { korean: '친구와 같이 영화를 봐요.', translation: '和朋友一起看电影。', note: '와 表示“和、跟”' },
          { korean: '그는 제 친구예요.', translation: '他是我的朋友。', note: '제 是 나의（我的）的谦称' },
        ],
      },
      {
        term: '도서관', romanization: 'doseogwan', origin: '汉字词，来自“圖書館”：도서 ← 圖書，관 ← 館。',
        explanation: '图书馆，借阅书籍、安静学习的公共场所。',
        examples: [
          { korean: '도서관에서 책을 빌려요.', translation: '在图书馆借书。', note: '에서 表示动作地点' },
          { korean: '도서관은 조용해요.', translation: '图书馆很安静。', note: '조용하다 作谓语时变 조용해요' },
          { korean: '저는 도서관에 자주 가요.', translation: '我经常去图书馆。', note: '자주 是频率副词“经常”' },
        ],
      },
    ],
  };
}

export function fallbackTest(): { questions: TestQuestionDTO[] } {
  return {
    questions: [
      { id: 'q1', type: 'choice', dimension: 'listening', prompt: '听音频，选出句子的正确意思。', choices: ['我在图书馆学习韩语', '我在餐厅吃午饭', '我在电影院看电影', '我在家睡觉'], answer: '我在图书馆学习韩语', explanation: '听力句意为“我在图书馆学习韩语”，도서관=图书馆，한국어를 공부하다=学习韩语。', listenText: '저는 도서관에서 한국어를 공부해요.', audioPath: null },
      { id: 'q2', type: 'choice', dimension: 'listening', prompt: '听音频，选出说话人明天要做的事。', choices: ['去学校考试', '去商场购物', '去机场旅行', '去医院看病'], answer: '去学校考试', explanation: '听力句意为“明天我要在学校参加韩语考试”，내일=明天，시험=考试。', listenText: '내일은 학교에서 한국어 시험이 있어요.', audioPath: null },
      { id: 'q3', type: 'choice', dimension: 'reading', prompt: '“학교에 가요” 的意思是？', choices: ['去学校', '去医院', '在家休息', '吃饭'], answer: '去学校', explanation: '학교=学校，-에 가다=去某处。', listenText: null, audioPath: null },
      { id: 'q4', type: 'choice', dimension: 'reading', prompt: '“도서관에서 주로 무엇을 해요?” 的意思是？', choices: ['在图书馆主要做什么？', '图书馆几点开门？', '图书馆在哪里？', '怎么去图书馆？'], answer: '在图书馆主要做什么？', explanation: '주로=主要，무엇을 해요=做什么。', listenText: null, audioPath: null },
      { id: 'q5', type: 'cloze', dimension: 'writing', prompt: '저는 한국어를 ____해요.（提示：学习，动词词根）', choices: null, answer: '공부', explanation: '공부하다=学习，해요 前接词根 공부。', listenText: null, audioPath: null },
      { id: 'q6', type: 'cloze', dimension: 'writing', prompt: '모르는 것이 있으면 ____께 여쭤봐요.（提示：老师，敬语形式）', choices: null, answer: '선생님', explanation: '선생님=老师，께 是敬语地点助词，여쭤보다=请教。', listenText: null, audioPath: null },
      { id: 'q7', type: 'dialogue', dimension: 'speaking', prompt: '朋友对你说 안녕하세요!（你好！），请用韩语礼貌回应（提示：你好）', choices: null, answer: '안녕하세요', explanation: '问候语原样回应即可，안녕하세요 是最通用的礼貌问候。', listenText: null, audioPath: null },
      { id: 'q8', type: 'dialogue', dimension: 'speaking', prompt: '朋友邀请你 같이 영화 볼래요?（一起看电影吗？），请用韩语口头接受邀请（提示：好呀）', choices: null, answer: '좋아요', explanation: '좋아요=好呀/好的，表示接受邀请；完整应答可说 좋아요, 같이 봐요.。', listenText: null, audioPath: null },
    ],
  };
}
