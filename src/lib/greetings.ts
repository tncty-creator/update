import { getPreferredFirstName, parseAcademicYearFromStage } from './constants';
import type {
  CohortNamesConfig,
  GreetingCategory,
  GreetingMessage,
  HostelConfig,
  HostelState,
  Resident,
} from '../types';

export const BUILTIN_GREETINGS: GreetingMessage[] = [
  // ============================================================================
  // 1. MORNING GREETINGS (1–10)
  // ============================================================================
  {
    id: 'g_001',
    text: 'Good morning, {{name}}! TENACITY wishes you a wonderful day.',
    category: 'Daily',
    language: 'English',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_002',
    text: 'Rise and shine! A new day brings new opportunities.',
    category: 'Daily',
    language: 'English',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_003',
    text: 'Madzuka bwanji, {{name}}? We hope you had a peaceful night.',
    category: 'Chichewa',
    language: 'Chichewa',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_004',
    text: 'A fresh morning, a fresh beginning. Make today count!',
    category: 'Daily',
    language: 'English',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_005',
    text: 'Good morning! May your day be productive and rewarding.',
    category: 'Daily',
    language: 'English',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_006',
    text: 'Wake up with purpose. Your dreams deserve your effort.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_007',
    text: 'Another beautiful morning at TENACITY. Have a great day!',
    category: 'Daily',
    language: 'English',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_008',
    text: 'Start today with gratitude and finish it with achievement.',
    category: 'Inspirational',
    language: 'English',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_009',
    text: 'The future belongs to those who prepare for it. Have a wonderful morning!',
    category: 'Academic Motivation',
    language: 'English',
    period: 'morning',
    enabled: true,
  },
  {
    id: 'g_010',
    text: 'Good morning, scholar! Your journey continues.',
    category: 'Daily',
    language: 'English',
    period: 'morning',
    enabled: true,
  },

  // ============================================================================
  // 2. AFTERNOON GREETINGS (11–20)
  // ============================================================================
  {
    id: 'g_011',
    text: 'Good afternoon, {{name}}! We hope your day is going well.',
    category: 'Daily',
    language: 'English',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_012',
    text: 'Aswelele! TENACITY wishes you a pleasant afternoon.',
    category: 'Yao',
    language: 'Yao',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_013',
    text: 'Mwatandala! May the rest of your day be fruitful.',
    category: 'Chitumbuka',
    language: 'Chitumbuka',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_014',
    text: 'Keep going. Your efforts today are building tomorrow.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_015',
    text: 'Take a moment to breathe, recharge and keep moving.',
    category: 'Daily',
    language: 'English',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_016',
    text: 'We hope your studies are progressing well.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_017',
    text: 'Afternoon greetings from your TENACITY family!',
    category: 'Student Community',
    language: 'English',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_018',
    text: 'Stay focused. Every little effort matters.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_019',
    text: 'May your afternoon be filled with positive energy.',
    category: 'Daily',
    language: 'English',
    period: 'afternoon',
    enabled: true,
  },
  {
    id: 'g_020',
    text: 'Remember to take care of yourself while pursuing your goals.',
    category: 'Inspirational',
    language: 'English',
    period: 'afternoon',
    enabled: true,
  },

  // ============================================================================
  // 3. EVENING AND NIGHT GREETINGS (21–30)
  // ============================================================================
  {
    id: 'g_021',
    text: 'Good evening, {{name}}! Welcome back home.',
    category: 'Daily',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_022',
    text: 'We hope you had a wonderful day.',
    category: 'Daily',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_023',
    text: 'Welcome home to TENACITY. Relax and recharge.',
    category: 'Student Community',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_024',
    text: 'Your day may be ending, but your dreams are still alive.',
    category: 'Inspirational',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_025',
    text: 'May your evening be peaceful and refreshing.',
    category: 'Daily',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_026',
    text: 'Take pride in what you accomplished today.',
    category: 'Inspirational',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_027',
    text: 'Another day completed. Rest well and prepare for tomorrow.',
    category: 'Daily',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_028',
    text: 'We hope you enjoyed a comfortable day at TENACITY.',
    category: 'Student Community',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_029',
    text: 'Good night! May tomorrow bring fresh opportunities.',
    category: 'Daily',
    language: 'English',
    period: 'evening',
    enabled: true,
  },
  {
    id: 'g_030',
    text: 'Rest well, scholar. You deserve a peaceful night.',
    category: 'Daily',
    language: 'English',
    period: 'evening',
    enabled: true,
  },

  // ============================================================================
  // 4. GENERAL ENCOURAGEMENT AND ACADEMIC MOTIVATION (31–45)
  // ============================================================================
  {
    id: 'g_031',
    text: 'Great things take time. Keep working towards your goals.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_032',
    text: 'Your background does not determine your destination.',
    category: 'Inspirational',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_033',
    text: 'Every lecture, every assignment and every examination brings you closer to your dreams.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_034',
    text: 'Believe in your ability to achieve more.',
    category: 'Inspirational',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_035',
    text: 'Success is built through consistency, not shortcuts.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_036',
    text: "Do not compare your journey with someone else's.",
    category: 'Inspirational',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_037',
    text: 'Your degree is more than a qualification. It represents dedication and perseverance.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_038',
    text: 'Small progress is still progress.',
    category: 'Inspirational',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_039',
    text: 'Keep showing up, even on difficult days.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_040',
    text: 'The effort you invest today will shape your opportunities tomorrow.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_041',
    text: 'You came this far for a reason. Keep going.',
    category: 'Inspirational',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_042',
    text: 'Your dreams are worth the discipline.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_043',
    text: 'Be proud of how far you have come.',
    category: 'Inspirational',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_044',
    text: 'Challenges are part of the journey. Do not let them define you.',
    category: 'Inspirational',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_045',
    text: 'TENACITY believes in the power of education and determination.',
    category: 'Academic Motivation',
    language: 'English',
    period: 'any',
    enabled: true,
  },

  // ============================================================================
  // 5. STUDENT COMMUNITY AND BELONGING (46–55)
  // ============================================================================
  {
    id: 'g_046',
    text: 'You are more than a resident. You are part of the TENACITY family.',
    category: 'Student Community',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_047',
    text: 'Welcome home. This is your space to grow.',
    category: 'Welcome',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_048',
    text: 'Different dreams, one community. That is TENACITY.',
    category: 'Student Community',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_049',
    text: 'May your stay here be filled with friendship and memorable experiences.',
    category: 'Student Community',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_050',
    text: 'Together, we make TENACITY more than a place to stay.',
    category: 'Student Community',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_051',
    text: 'Your journey matters to us.',
    category: 'Student Community',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_052',
    text: 'Respect, kindness and responsibility make a great community.',
    category: 'Student Community',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_053',
    text: 'Every resident contributes something special to our community.',
    category: 'Student Community',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_054',
    text: 'We are glad to have you as part of TENACITY.',
    category: 'Welcome',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_055',
    text: 'May your university years become some of your best memories.',
    category: 'Student Community',
    language: 'English',
    period: 'any',
    enabled: true,
  },

  // ============================================================================
  // 6. FRESHERS: FIRST-YEAR STUDENTS (56–65) — 14-day Campaign + Editable {{cohort}}
  // ============================================================================
  {
    id: 'g_056',
    text: 'Welcome home, {{cohort}}! Your university journey officially begins.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_057',
    text: 'Congratulations on taking your first steps into university life.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_058',
    text: '{{cohort}}, new environment, new friendships and endless possibilities await!',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_059',
    text: 'Welcome to TENACITY. We hope you find comfort and belonging here.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_060',
    text: 'Every great academic journey starts somewhere. Yours starts now.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_061',
    text: 'Do not be afraid to ask questions, explore and learn.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_062',
    text: '{{cohort}}, make memories, build friendships and stay focused.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_063',
    text: 'Your first year is an opportunity to discover what you are capable of.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_064',
    text: 'Welcome to your new chapter. We are happy to have you here.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_065',
    text: '{{cohort}}, make this journey count!',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 1,
    isCampaign: true,
    enabled: true,
  },

  // ============================================================================
  // 7. CONTIES: SECOND-YEAR STUDENTS (66–73)
  // ============================================================================
  {
    id: 'g_066',
    text: '{{cohort}}, welcome back! We are glad to have you home.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 2,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_067',
    text: 'Another academic year, another opportunity to excel.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 2,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_068',
    text: '{{cohort}}, you have found your university rhythm. Keep pushing!',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 2,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_069',
    text: 'Welcome back, {{cohort}}. Let this semester be even better.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 2,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_070',
    text: 'You have grown, learned and progressed. Keep building on that foundation.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 2,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_071',
    text: '{{cohort}}, your journey is unfolding beautifully.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 2,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_072',
    text: 'Keep your ambition alive and your discipline strong.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 2,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_073',
    text: 'Another year closer to your dreams. Welcome back!',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 2,
    isCampaign: true,
    enabled: true,
  },

  // ============================================================================
  // 8. ASSOCIATES: THIRD-YEAR STUDENTS (74–81)
  // ============================================================================
  {
    id: 'g_074',
    text: '{{cohort}}, welcome back! Your progress is worth celebrating.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 3,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_075',
    text: 'Third year looks good on you. Keep moving forward!',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 3,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_076',
    text: '{{cohort}}, your determination is taking you places.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 3,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_077',
    text: 'You have come a long way. Do not lose momentum now.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 3,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_078',
    text: 'Welcome back, {{cohort}}. Another chapter of growth begins.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 3,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_079',
    text: 'Keep building the knowledge that will shape your future.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 3,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_080',
    text: '{{cohort}}, your hard work deserves recognition.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 3,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_081',
    text: 'Stay focused. The finish line is getting closer!',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 3,
    isCampaign: true,
    enabled: true,
  },

  // ============================================================================
  // 9. AMBUYE FINALE AND GALANTA: FOURTH-YEAR STUDENTS (82–91)
  // ============================================================================
  {
    id: 'g_082',
    text: '{{cohort}}! Welcome back, scholars. Your journey deserves celebration.',
    category: 'Semester Campaign',
    language: 'Multilingual',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_083',
    text: 'AMBUYE FINALE! TENACITY welcomes you back. Keep shining!',
    category: 'Semester Campaign',
    language: 'Multilingual',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_084',
    text: '{{cohort}}, another semester to demonstrate your determination.',
    category: 'Semester Campaign',
    language: 'Multilingual',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_085',
    text: '{{cohort}}, your journey is an inspiration to those coming behind you.',
    category: 'Semester Campaign',
    language: 'Multilingual',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_086',
    text: 'Welcome back, fourth-years! Make this chapter unforgettable.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_087',
    text: 'Ambuye Finale! Your dedication has brought you this far.',
    category: 'Semester Campaign',
    language: 'Multilingual',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_088',
    text: 'AMBUYE FINALE! Keep pushing towards your academic dreams.',
    category: 'Semester Campaign',
    language: 'Multilingual',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_089',
    text: '{{cohort}}, stand tall. Your journey is worth celebrating.',
    category: 'Semester Campaign',
    language: 'Multilingual',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_090',
    text: 'Another opportunity to grow, achieve and make your mark.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_091',
    text: 'TENACITY celebrates every fourth-year scholar. Welcome home!',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 4,
    isCampaign: true,
    enabled: true,
  },

  // ============================================================================
  // 10. FIFTH-YEAR HONOURS STUDENTS (92–100) — Editable {{cohort}} / {HonoursNickname}
  // ============================================================================
  {
    id: 'g_092',
    text: 'Welcome back, {{cohort}}! Your academic journey deserves recognition.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_093',
    text: 'To our {{cohort}}, your persistence is admirable.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_094',
    text: 'Another chapter of dedication and academic growth begins.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_095',
    text: 'Your journey has required commitment. Keep making it count.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_096',
    text: 'Welcome home, {{cohort}}. TENACITY is proud to have you.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_097',
    text: 'Your academic experience is a story of perseverance. Keep writing it.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_098',
    text: 'May this semester bring new discoveries and meaningful achievements.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_099',
    text: 'Keep reaching beyond what you thought was possible.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_100',
    text: 'Welcome back, {{cohort}}. We wish you an exceptional semester.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    academicYear: 5,
    isCampaign: true,
    enabled: true,
  },

  // ============================================================================
  // 11. EXAMINATION AND ASSIGNMENT ENCOURAGEMENT (101–110)
  // ============================================================================
  {
    id: 'g_101',
    text: 'Examination season is here. Stay calm, prepared and confident.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_102',
    text: 'Trust your preparation. Give every paper your best effort.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_103',
    text: 'One examination at a time. You have got this!',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_104',
    text: 'Remember to balance studying with adequate rest.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_105',
    text: 'Your preparation today is your confidence tomorrow.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_106',
    text: 'Assignments are opportunities to demonstrate what you know.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_107',
    text: 'Stay organised and keep your deadlines in sight.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_108',
    text: 'Wishing all TENACITY scholars success in their examinations.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_109',
    text: 'Do your best. Your effort matters.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_110',
    text: 'May your hard work produce excellent results!',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },

  // ============================================================================
  // 12. HOLIDAYS AND SPECIAL OCCASIONS (111–120)
  // ============================================================================
  {
    id: 'g_111',
    text: 'Merry Christmas from the TENACITY family! May your celebrations be peaceful and joyful.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_112',
    text: 'Happy New Year! May the year ahead bring growth, happiness and achievement.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_113',
    text: 'Happy Easter! Wishing you a season of hope and renewal.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_114',
    text: 'Happy Independence Day, Malawi! Let us celebrate our nation and its future.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_115',
    text: "Happy International Students' Day to all our hardworking scholars.",
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_116',
    text: 'Happy graduation season! Congratulations to everyone reaching this important milestone.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_117',
    text: 'Enjoy your semester break. Rest, refresh and return ready for new opportunities.',
    category: 'Semester Closing',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_118',
    text: 'Happy holidays! TENACITY wishes you safe travels and beautiful memories.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_119',
    text: 'Congratulations on completing another semester. Your progress deserves celebration.',
    category: 'Semester Closing',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_120',
    text: 'As another academic chapter closes, remember how far you have come. We look forward to welcoming you back!',
    category: 'Semester Closing',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_hol_01',
    text: 'Happy holidays, {{name}}! Take time to rest, recharge, and enjoy warm moments with family and friends.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_hol_02',
    text: 'Tiyeni tipume bwino, {{name}}! TENACITY wishes you a peaceful, joyful holiday break and safe travels.',
    category: 'Holiday',
    language: 'Chichewa',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_hol_03',
    text: 'Your room record remains active throughout the holiday break—rest well and reserve next semester’s space anytime.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_hol_04',
    text: 'Mwende makola pa holide, {{name}}! May your holiday season bring laughter, safety, and renewed energy.',
    category: 'Holiday',
    language: 'Chitumbuka',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_hol_05',
    text: 'Step back from lecture notes and enjoy a well-earned holiday, {{name}}. We look forward to welcoming you back refreshed.',
    category: 'Holiday',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_hol_06',
    text: 'Kwende chenene pa holide, {{name}}! Safe journeys and bright memories wherever this break takes you.',
    category: 'Holiday',
    language: 'Yao',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_exm_01',
    text: 'Final stretch, {{name}}! Revise steadily, hydrate well, and walk into every examination room with quiet confidence.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_exm_02',
    text: 'Exam season is here, {{cohort}}—protect your sleep, keep your focus sharp, and trust the work you have put in all semester.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_exm_03',
    text: 'Limbikira, {{name}}! Take your exams one paper at a time; calm preparation always outlasts last-minute panic.',
    category: 'Exam Encouragement',
    language: 'Chichewa',
    period: 'any',
    enabled: true,
  },
  {
    id: 'g_exm_04',
    text: 'Success in examinations starts with small, steady revision blocks today. Wishing every TENACITY resident clarity and excellence.',
    category: 'Exam Encouragement',
    language: 'English',
    period: 'any',
    enabled: true,
  },

  // ============================================================================
  // POSTGRADUATE LEVEL-ADDRESSED SEMESTER CAMPAIGN (by PG level type)
  // ============================================================================
  {
    id: 'g_pg_01',
    text: 'Welcome back, {{name}}! Wishing you a focused, rewarding {{cohort}} semester here at TENACITY.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    targetGroup: 'postgraduate',
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_pg_02',
    text: 'Takulandirani, {{name}}! May your {{cohort}} coursework, thesis, and research milestones thrive this semester.',
    category: 'Semester Campaign',
    language: 'Multilingual',
    period: 'any',
    targetGroup: 'postgraduate',
    isCampaign: true,
    enabled: true,
  },
  {
    id: 'g_pg_03',
    text: 'Warm semester greetings to our {{cohort}} community, {{name}} — wishing you clarity, calm focus, and steady breakthroughs.',
    category: 'Semester Campaign',
    language: 'English',
    period: 'any',
    targetGroup: 'postgraduate',
    isCampaign: true,
    enabled: true,
  },

  // ============================================================================
  // 13. BIBLE-INSPIRED MESSAGES AND SCRIPTURE REFERENCES (10)
  // ============================================================================
  {
    id: 'g_bib_01',
    text: 'Commit your work to the Lord, and your plans will succeed.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Proverbs 16:3',
    enabled: true,
  },
  {
    id: 'g_bib_02',
    text: 'Strength and perseverance through faith carry you through every challenge.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Philippians 4:13',
    enabled: true,
  },
  {
    id: 'g_bib_03',
    text: 'Walk forward with assurance — you are held by plans of hope and a bright future.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Jeremiah 29:11',
    enabled: true,
  },
  {
    id: 'g_bib_04',
    text: 'Be strong and courageous as you step into today’s responsibilities.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Joshua 1:9',
    enabled: true,
  },
  {
    id: 'g_bib_05',
    text: 'Trust and seek steady guidance in every academic and life decision.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Proverbs 3:5–6',
    enabled: true,
  },
  {
    id: 'g_bib_06',
    text: 'Do not grow weary in doing good, for diligence bears fruit in due season.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Galatians 6:9',
    enabled: true,
  },
  {
    id: 'g_bib_07',
    text: 'Look up with confidence — daily help and quiet protection surround you.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Psalm 121:1–2',
    enabled: true,
  },
  {
    id: 'g_bib_08',
    text: 'There is a right time for every purpose, every season of study, and every milestone.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Ecclesiastes 3:1',
    enabled: true,
  },
  {
    id: 'g_bib_09',
    text: 'Work wholeheartedly at everything before you today.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Colossians 3:23',
    enabled: true,
  },
  {
    id: 'g_bib_10',
    text: 'Pause and receive renewed strength for the road ahead.',
    category: 'Bible Verse',
    language: 'English',
    period: 'any',
    attribution: 'Isaiah 40:31',
    enabled: true,
  },

  // ============================================================================
  // 14. ADMINISTRATOR AND STAFF GREETINGS (10)
  // ============================================================================
  {
    id: 'g_stf_01',
    text: 'Welcome back, {{name}}. Wishing you a productive day.',
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_02',
    text: 'Good morning! Another opportunity to serve our residents with excellence.',
    category: 'Staff',
    language: 'English',
    period: 'morning',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_03',
    text: 'Thank you for helping make TENACITY a better place.',
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_04',
    text: "Your dedication contributes to our residents' experience.",
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_05',
    text: 'Every detail matters when creating a comfortable home.',
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_06',
    text: 'Wishing you a successful and productive day.',
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_07',
    text: 'Thank you for your continued commitment to TENACITY.',
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_08',
    text: 'Leadership begins with consistency and responsibility.',
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_09',
    text: 'Together, we continue building a stronger TENACITY.',
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
  {
    id: 'g_stf_10',
    text: 'Your contribution makes a difference.',
    category: 'Staff',
    language: 'English',
    period: 'any',
    targetGroup: 'staff',
    enabled: true,
  },
];

export const GREETING_CATEGORIES: GreetingCategory[] = [
  'Daily',
  'Chichewa',
  'Chitumbuka',
  'Yao',
  'Academic Motivation',
  'Student Community',
  'Welcome',
  'Holiday',
  'Exam Encouragement',
  'Semester Opening',
  'Semester Closing',
  'Inspirational',
  'Bible Verse',
  'Quotation',
  'Semester Campaign',
  'Staff',
];

export const BIBLE_TRANSLATIONS = ['NIV', 'KJV', 'NKJV', 'ESV', 'NLT', 'CSB', 'GNT'];

export interface BlantyreTimeInfo {
  dateStr: string;
  hour: number;
  period: 'morning' | 'afternoon' | 'evening';
}

/**
 * Returns local date & hour in Africa/Blantyre timezone accurately.
 */
export function getBlantyreTimeInfo(now = new Date()): BlantyreTimeInfo {
  let dateStr = now.toISOString().slice(0, 10);
  let hour = now.getUTCHours() + 2; // UTC+2 fallback for Malawi
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Blantyre',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    const y = get('year');
    const m = get('month');
    const d = get('day');
    const h = get('hour');
    if (y && m && d) dateStr = `${y}-${m}-${d}`;
    if (h !== undefined) {
      const parsed = Number(h);
      hour = parsed === 24 ? 0 : parsed;
    }
  } catch {
    // fallback already set
  }
  const period: 'morning' | 'afternoon' | 'evening' =
    hour >= 5 && hour < 12
      ? 'morning'
      : hour >= 12 && hour < 17
        ? 'afternoon'
        : 'evening';
  return { dateStr, hour, period };
}

export const DEFAULT_COHORT_NAMES: Required<CohortNamesConfig> = {
  y1: 'FRESHMAN',
  y2: 'CONTIE',
  y3: 'ASSOCIATE',
  y4: 'AMBUYE FINALE',
  y5: 'GALANTA',
  pgDiploma: 'Postgraduate Diploma',
  masters: "Master's Degree",
  phd: 'Doctoral Degree (PhD)',
};

export function resolveCohortNames(
  cfg: Pick<HostelConfig, 'honoursNickname' | 'cohortNames'>
): Required<CohortNamesConfig> {
  const cn = cfg.cohortNames || {};
  return {
    y1: (cn.y1 || '').trim() || DEFAULT_COHORT_NAMES.y1,
    y2: (cn.y2 || '').trim() || DEFAULT_COHORT_NAMES.y2,
    y3: (cn.y3 || '').trim() || DEFAULT_COHORT_NAMES.y3,
    y4: (cn.y4 || '').trim() || DEFAULT_COHORT_NAMES.y4,
    y5:
      (cn.y5 || '').trim() ||
      (cfg.honoursNickname || '').trim() ||
      DEFAULT_COHORT_NAMES.y5,
    pgDiploma: (cn.pgDiploma || '').trim() || DEFAULT_COHORT_NAMES.pgDiploma,
    masters: (cn.masters || '').trim() || DEFAULT_COHORT_NAMES.masters,
    phd: (cn.phd || '').trim() || DEFAULT_COHORT_NAMES.phd,
  };
}

export function isPostgraduateLevel(lvl?: string): boolean {
  if (!lvl) return false;
  return /postgraduate|master|doctoral|phd/i.test(lvl);
}

export function getAcademicYearNickname(
  year: 1 | 2 | 3 | 4 | 5 | undefined,
  cfg: Pick<HostelConfig, 'honoursNickname' | 'cohortNames'>
): string {
  const resolved = resolveCohortNames(cfg);
  if (year === 1) return resolved.y1;
  if (year === 2) return resolved.y2;
  if (year === 3) return resolved.y3;
  if (year === 4) return resolved.y4;
  if (year === 5) return resolved.y5;
  return '';
}

export function getResidentCohortNickname(
  resident: Pick<Resident, 'cat' | 'lvl' | 'stg' | 'academicYear'>,
  cfg: Pick<HostelConfig, 'honoursNickname' | 'cohortNames'>
): string {
  if (resident.cat === 'Non-student resident') return '';
  const resolved = resolveCohortNames(cfg);
  if (isPostgraduateLevel(resident.lvl)) {
    const lvl = (resident.lvl || '').trim();
    if (/doctoral|phd/i.test(lvl)) return resolved.phd;
    if (/master/i.test(lvl)) return resolved.masters;
    if (/postgraduate/i.test(lvl)) return resolved.pgDiploma;
    return lvl || 'Postgraduate';
  }
  const year = resident.academicYear || parseAcademicYearFromStage(resident.stg);
  return getAcademicYearNickname(year, cfg);
}

export type SemesterPhase = 'holiday' | 'opening' | 'exams' | 'mid_semester';

export interface SemesterPhaseInfo {
  phase: SemesterPhase;
  label: string;
  shortLabel: string;
  detail: string;
  campaignActive: boolean;
  campaignDay: number;
  daysTotal: number;
  daysLeft: number | null;
}

/**
 * Determines the current academic phase in Africa/Blantyre time:
 * - 'holiday': Portal explicitly set to Holiday Mode (messages focus on holidays/break)
 * - 'opening': First N days (default 14) of the semester (cohort welcome campaign)
 * - 'exams': Final 14 days leading up to semester end (exam encouragement)
 * - 'mid_semester': Active in-session period between opening and exams
 */
export function getSemesterPhase(
  cfg: Pick<
    HostelConfig,
    'start' | 'end' | 'semesterStatus' | 'holidayNotice' | 'welcomeCampaignEnabled' | 'semesterWelcomeDays'
  >,
  dateStr = getBlantyreTimeInfo().dateStr
): SemesterPhaseInfo {
  const daysTotal = Math.max(1, Math.min(30, cfg.semesterWelcomeDays || 14));
  const examWindowDays = 14;

  if (cfg.semesterStatus === 'holiday') {
    return {
      phase: 'holiday',
      label: 'Holiday Mode',
      shortLabel: 'Holiday Break',
      detail:
        (cfg.holidayNotice || '').trim() ||
        'Holiday & semester break — portal greetings focus on rest, safe travels, and holidays.',
      campaignActive: false,
      campaignDay: 0,
      daysTotal,
      daysLeft: null,
    };
  }

  const todayMs = new Date(`${dateStr}T00:00:00Z`).getTime();
  const startMs = cfg.start ? new Date(`${cfg.start}T00:00:00Z`).getTime() : NaN;
  const endMs = cfg.end ? new Date(`${cfg.end}T00:00:00Z`).getTime() : NaN;

  const fromStart =
    !Number.isNaN(todayMs) && !Number.isNaN(startMs)
      ? Math.floor((todayMs - startMs) / 86400000)
      : -1;
  const toEnd =
    !Number.isNaN(todayMs) && !Number.isNaN(endMs)
      ? Math.floor((endMs - todayMs) / 86400000)
      : -1;

  const inOpening = fromStart >= 0 && fromStart < daysTotal;
  const inExams = toEnd >= 0 && toEnd <= examWindowDays;

  // On short test semesters where both overlap, prefer exams when <= 7 days remain
  if (inExams && (!inOpening || toEnd <= 7)) {
    return {
      phase: 'exams',
      label: `Exam Season (${toEnd === 0 ? 'Final day' : `${toEnd}d to semester end`})`,
      shortLabel: toEnd === 0 ? 'Exam Finale' : `Exam Season · ${toEnd}d left`,
      detail: `Final ${examWindowDays} days before semester end — greetings prioritize examination focus and encouragement.`,
      campaignActive: false,
      campaignDay: 0,
      daysTotal,
      daysLeft: toEnd,
    };
  }

  if (inOpening) {
    const campaignActive = cfg.welcomeCampaignEnabled !== false;
    return {
      phase: 'opening',
      label: `Semester Opening (Day ${fromStart + 1} of ${daysTotal})`,
      shortLabel: `Welcome · Day ${fromStart + 1}`,
      detail: campaignActive
        ? `First ${daysTotal} days of semester — cohort-level welcome messages and level tags are active.`
        : `First ${daysTotal} days of semester (welcome campaign paused by admin).`,
      campaignActive,
      campaignDay: fromStart + 1,
      daysTotal,
      daysLeft: toEnd >= 0 ? toEnd : null,
    };
  }

  return {
    phase: 'mid_semester',
    label: 'Active Semester',
    shortLabel: 'Active Semester',
    detail: 'Mid-semester active period — greetings follow time of day and curated themes.',
    campaignActive: false,
    campaignDay: 0,
    daysTotal,
    daysLeft: toEnd >= 0 ? toEnd : null,
  };
}

export function getSemesterCampaignStatus(
  cfg: Pick<HostelConfig, 'start' | 'semesterStatus' | 'welcomeCampaignEnabled' | 'semesterWelcomeDays'>,
  dateStr = getBlantyreTimeInfo().dateStr
): { active: boolean; dayNumber: number; daysTotal: number } {
  const daysTotal = Math.max(1, Math.min(30, cfg.semesterWelcomeDays || 14));
  if (cfg.semesterStatus === 'holiday' || cfg.welcomeCampaignEnabled === false || !cfg.start) {
    return { active: false, dayNumber: 0, daysTotal };
  }
  const startMs = new Date(`${cfg.start}T00:00:00Z`).getTime();
  const todayMs = new Date(`${dateStr}T00:00:00Z`).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(todayMs)) {
    return { active: false, dayNumber: 0, daysTotal };
  }
  const diffDays = Math.floor((todayMs - startMs) / 86400000);
  return {
    active: diffDays >= 0 && diffDays < daysTotal,
    dayNumber: diffDays + 1,
    daysTotal,
  };
}

export type CohortTagMode = 'auto' | 'always' | 'off';

export function getCohortTagDisplayStatus(
  cfg: Pick<HostelConfig, 'start' | 'end' | 'semesterStatus' | 'semesterWelcomeDays' | 'cohortTagMode'>,
  dateStr = getBlantyreTimeInfo().dateStr
): {
  show: boolean;
  mode: CohortTagMode;
  reason: 'auto_opening' | 'auto_closing' | 'auto_holiday' | 'auto_mid' | 'always' | 'off';
  daysTotal: number;
  label: string;
} {
  const daysTotal = Math.max(1, Math.min(30, cfg.semesterWelcomeDays || 14));
  const mode: CohortTagMode =
    cfg.cohortTagMode === 'always' || cfg.cohortTagMode === 'off'
      ? cfg.cohortTagMode
      : 'auto';

  if (mode === 'off') {
    return { show: false, mode, reason: 'off', daysTotal, label: 'Hidden (turned off)' };
  }
  if (mode === 'always') {
    return { show: true, mode, reason: 'always', daysTotal, label: 'Shown (always on)' };
  }

  if (cfg.semesterStatus === 'holiday') {
    return {
      show: false,
      mode,
      reason: 'auto_holiday',
      daysTotal,
      label: 'Auto · Paused during Holiday Mode',
    };
  }

  const todayMs = new Date(`${dateStr}T00:00:00Z`).getTime();
  if (!Number.isNaN(todayMs)) {
    if (cfg.start) {
      const startMs = new Date(`${cfg.start}T00:00:00Z`).getTime();
      if (!Number.isNaN(startMs)) {
        const fromStart = Math.floor((todayMs - startMs) / 86400000);
        if (fromStart >= 0 && fromStart < daysTotal) {
          return {
            show: true,
            mode,
            reason: 'auto_opening',
            daysTotal,
            label: `Auto · Opening window (Day ${fromStart + 1} of ${daysTotal})`,
          };
        }
      }
    }
    if (cfg.end) {
      const endMs = new Date(`${cfg.end}T00:00:00Z`).getTime();
      if (!Number.isNaN(endMs)) {
        const toEnd = Math.floor((endMs - todayMs) / 86400000);
        if (toEnd >= 0 && toEnd <= 14) {
          return {
            show: true,
            mode,
            reason: 'auto_closing',
            daysTotal,
            label: `Auto · Exam / Closing window (${toEnd === 0 ? 'final day' : `${toEnd}d left`})`,
          };
        }
      }
    }
  }

  return {
    show: false,
    mode,
    reason: 'auto_mid',
    daysTotal,
    label: 'Auto · Hidden mid-semester',
  };
}

/**
 * Checks whether a seasonal fixed-date holiday matches the current calendar date.
 */
function isExactCalendarHolidayMatch(msg: GreetingMessage, dateStr: string): boolean {
  if (msg.scheduledStart || msg.scheduledEnd) {
    if (msg.scheduledStart && dateStr < msg.scheduledStart) return false;
    if (msg.scheduledEnd && dateStr > msg.scheduledEnd) return false;
    return true;
  }
  const mmdd = dateStr.slice(5); // MM-DD
  if (msg.id === 'g_111') return mmdd >= '12-20' && mmdd <= '12-31'; // Christmas
  if (msg.id === 'g_112') return mmdd >= '01-01' && mmdd <= '01-07'; // New Year
  if (msg.id === 'g_113') return mmdd >= '03-20' && mmdd <= '04-28'; // Easter window unless custom-scheduled
  if (msg.id === 'g_114') return mmdd >= '07-01' && mmdd <= '07-07'; // Malawi Independence Day (July 6)
  if (msg.id === 'g_115') return mmdd >= '11-14' && mmdd <= '11-19'; // International Students' Day (Nov 17)
  return false;
}

/**
 * Prevents seasonal fixed-date holidays from showing out of season and prevents general
 * break messages from appearing during active mid-semester/exam weeks unless scheduled.
 */
function isHolidayInSeason(msg: GreetingMessage, dateStr: string, inHolidayMode = false): boolean {
  if (msg.category !== 'Holiday') return true;
  if (msg.scheduledStart || msg.scheduledEnd) {
    if (msg.scheduledStart && dateStr < msg.scheduledStart) return false;
    if (msg.scheduledEnd && dateStr > msg.scheduledEnd) return false;
    return true;
  }
  // Fixed calendar holidays only appear in their real date window (even during holiday mode)
  if (
    msg.id === 'g_111' ||
    msg.id === 'g_112' ||
    msg.id === 'g_113' ||
    msg.id === 'g_114' ||
    msg.id === 'g_115'
  ) {
    return isExactCalendarHolidayMatch(msg, dateStr);
  }
  // General break / graduation / holiday messages show when portal is in Holiday Mode
  if (inHolidayMode) return true;
  return false;
}

/**
 * Merges built-in curated library with admin custom/edited messages + disabled flags.
 */
export function getMergedGreetings(state: Pick<HostelState, 'cfg' | 'greetings'>): GreetingMessage[] {
  const disabledSet = new Set(state.cfg.disabledGreetingIds || []);
  const customMap = new Map((state.greetings || []).map((g) => [g.id, g]));

  const merged: GreetingMessage[] = BUILTIN_GREETINGS.map((b) => {
    const override = customMap.get(b.id);
    if (override) {
      customMap.delete(b.id);
      return {
        ...override,
        enabled: override.enabled && !disabledSet.has(override.id),
      };
    }
    return {
      ...b,
      enabled: !disabledSet.has(b.id),
    };
  });

  for (const extra of customMap.values()) {
    merged.push({
      ...extra,
      enabled: extra.enabled && !disabledSet.has(extra.id),
    });
  }
  return merged;
}

export function formatGreetingText(
  msg: GreetingMessage,
  displayName: string,
  cfg: Pick<HostelConfig, 'honoursNickname' | 'cohortNames'>,
  cohortLabel?: string
): string {
  const resolved = resolveCohortNames(cfg);
  const effectiveCohort =
    (cohortLabel || '').trim() ||
    (msg.targetGroup === 'postgraduate'
      ? resolved.masters
      : getAcademicYearNickname(msg.academicYear, cfg)) ||
    'Residents';
  return msg.text
    .replace(/\{\{\s*name\s*\}\}/gi, displayName)
    .replace(/\{\s*FirstName\s*\}/gi, displayName)
    .replace(/\{\{\s*cohort\s*\}\}/gi, effectiveCohort)
    .replace(/\{\{\s*honours\s*\}\}/gi, resolved.y5)
    .replace(/\{\s*HonoursNickname\s*\}/gi, resolved.y5);
}

export function formatGreetingAttribution(
  msg: Pick<GreetingMessage, 'category' | 'attribution'>,
  cfg: Pick<HostelConfig, 'bibleTranslation'>
): string {
  if (!msg.attribution) return '';
  if (msg.category === 'Bible Verse') {
    const trans = (cfg.bibleTranslation || '').trim() || 'NIV';
    return `${msg.attribution} (${trans})`;
  }
  return msg.attribution;
}

const RECENT_IDS_KEY = 'tncty_greeting_recent_v1';
const LAST_SHOWN_DAY_KEY = 'tncty_greeting_day_v1';

function readStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, val: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, val);
  } catch {
    // ignore
  }
}

export interface SelectedGreeting {
  message: GreetingMessage;
  formattedText: string;
  formattedAttribution: string;
  period: 'morning' | 'afternoon' | 'evening';
  blantyreDate: string;
  yearNickname: string;
  campaignActive: boolean;
  campaignDay: number;
  phase: SemesterPhase;
  phaseLabel: string;
  cohortTagVisible: boolean;
}

/**
 * Selects an appropriate, non-repeating greeting tailored to Africa/Blantyre time,
 * semester phase (Holiday Mode, First 14 Days, Exam Season 14 days before end, Mid-Semester),
 * role privacy, and resident academic year / level.
 */
export function isCohortTagBlockedForResident(resident?: Resident | null): boolean {
  if (!resident) return false;
  return resident.yearConfirmationPending === true;
}

export function selectPersonalizedGreeting(options: {
  state: Pick<HostelState, 'cfg' | 'greetings'>;
  role: 'admin' | 'student';
  resident?: Resident | null;
  userKey?: string;
  now?: Date;
  respectFrequency?: boolean;
  seedOffset?: number;
}): SelectedGreeting | null {
  const {
    state,
    role,
    resident,
    userKey = role === 'admin' ? 'admin' : resident?.id || 'student',
    now = new Date(),
    respectFrequency = true,
    seedOffset = 0,
  } = options;

  const freq = state.cfg.greetingFrequency || 'every_login';
  if (respectFrequency && freq === 'off') return null;

  const { dateStr, period } = getBlantyreTimeInfo(now);
  const phaseInfo = getSemesterPhase(state.cfg, dateStr);
  const inHolidayMode = phaseInfo.phase === 'holiday';
  const awaitingYearConfirm = role === 'student' && isCohortTagBlockedForResident(resident);
  const cohortTagVisible =
    role === 'student' && !awaitingYearConfirm && getCohortTagDisplayStatus(state.cfg, dateStr).show;

  const isPostgrad =
    role === 'student' && Boolean(resident) && isPostgraduateLevel(resident?.lvl);
  const year =
    role === 'student' && resident && !isPostgrad
      ? resident.academicYear || parseAcademicYearFromStage(resident.stg)
      : undefined;
  const displayName =
    role === 'admin'
      ? (state.cfg.adminName || '').trim().split(/\s+/)[0] || 'Administrator'
      : resident
        ? getPreferredFirstName(resident)
        : 'Friend';
  const yearNickname =
    role === 'student' && !awaitingYearConfirm && resident && resident.cat !== 'Non-student resident'
      ? getResidentCohortNickname(resident, state.cfg)
      : '';

  const allEnabled = getMergedGreetings(state).filter((g) => {
    if (!g.enabled) return false;
    if (role === 'student' && (g.targetGroup === 'staff' || g.category === 'Staff')) {
      return false;
    }
    if (g.scheduledStart && dateStr < g.scheduledStart) return false;
    if (g.scheduledEnd && dateStr > g.scheduledEnd) return false;
    if (!isHolidayInSeason(g, dateStr, inHolidayMode)) return false;
    return true;
  });

  if (allEnabled.length === 0) return null;

  let pool: GreetingMessage[] = [];

  if (inHolidayMode) {
    // Holiday Mode: focus squarely on Holiday & Semester Closing messages
    const exactHoliday = allEnabled.filter(
      (g) => g.category === 'Holiday' && isExactCalendarHolidayMatch(g, dateStr)
    );
    const holidayAndClosing = allEnabled.filter(
      (g) => g.category === 'Holiday' || g.category === 'Semester Closing'
    );
    if (exactHoliday.length > 0 && seedOffset % 2 === 0) {
      pool = exactHoliday;
    } else if (holidayAndClosing.length > 0) {
      pool = holidayAndClosing;
    }
  } else if (role === 'admin') {
    if (phaseInfo.phase === 'exams') {
      const examOrStaff = allEnabled.filter(
        (g) =>
          g.category === 'Exam Encouragement' ||
          ((g.targetGroup === 'staff' || g.category === 'Staff') &&
            (g.period === 'any' || g.period === period))
      );
      if (examOrStaff.length > 0) pool = examOrStaff;
    }
    if (pool.length === 0) {
      const staffMatches = allEnabled.filter(
        (g) =>
          (g.targetGroup === 'staff' || g.category === 'Staff') &&
          (g.period === 'any' || g.period === period)
      );
      const adminGeneral = allEnabled.filter(
        (g) =>
          !g.isCampaign &&
          g.category !== 'Semester Closing' &&
          (g.period === period || g.period === 'any')
      );
      pool = staffMatches.length > 0 && seedOffset % 3 !== 2 ? staffMatches : adminGeneral;
    }
  } else {
    // Student / Resident
    if (
      !awaitingYearConfirm &&
      phaseInfo.phase === 'opening' &&
      phaseInfo.campaignActive &&
      resident?.cat !== 'Non-student resident'
    ) {
      if (isPostgrad) {
        pool = allEnabled.filter((g) => g.isCampaign && g.targetGroup === 'postgraduate');
      } else if (year) {
        pool = allEnabled.filter(
          (g) => g.isCampaign && g.academicYear === year && g.targetGroup !== 'postgraduate'
        );
      }
    } else if (phaseInfo.phase === 'exams') {
      // Final 14 days before semester end: Exam Season!
      const examMsgs = allEnabled.filter((g) => g.category === 'Exam Encouragement');
      const closingMsgs =
        phaseInfo.daysLeft !== null && phaseInfo.daysLeft <= 2
          ? allEnabled.filter((g) => g.category === 'Semester Closing')
          : [];
      pool = [...examMsgs, ...closingMsgs];
    }

    if (pool.length === 0) {
      const periodMatches = allEnabled.filter(
        (g) =>
          !g.isCampaign &&
          g.category !== 'Semester Closing' &&
          g.category !== 'Exam Encouragement' &&
          g.period === period
      );
      const generalMatches = allEnabled.filter(
        (g) =>
          !g.isCampaign &&
          g.category !== 'Semester Closing' &&
          (g.period === 'any' || g.period === period)
      );
      pool = periodMatches.length >= 3 && seedOffset % 2 === 0 ? periodMatches : generalMatches;
    }
  }

  if (pool.length === 0) pool = allEnabled;

  // Avoid recent repetitions stored locally
  let recent: string[] = [];
  try {
    const raw = readStorage(`${RECENT_IDS_KEY}_${userKey}`);
    if (raw) recent = JSON.parse(raw) as string[];
  } catch {
    recent = [];
  }

  const freshPool = pool.filter((g) => !recent.includes(g.id));
  const candidates = freshPool.length > 0 ? freshPool : pool;

  const idx =
    Math.abs(
      now.getHours() * 31 + now.getMinutes() * 7 + dateStr.charCodeAt(dateStr.length - 1) + seedOffset
    ) % candidates.length;
  const chosen = candidates[idx];

  const updatedRecent = [chosen.id, ...recent.filter((id) => id !== chosen.id)].slice(0, 12);
  writeStorage(`${RECENT_IDS_KEY}_${userKey}`, JSON.stringify(updatedRecent));
  writeStorage(`${LAST_SHOWN_DAY_KEY}_${userKey}`, dateStr);

  return {
    message: chosen,
    formattedText: formatGreetingText(chosen, displayName, state.cfg, yearNickname),
    formattedAttribution: formatGreetingAttribution(chosen, state.cfg),
    period,
    blantyreDate: dateStr,
    yearNickname,
    campaignActive: phaseInfo.campaignActive,
    campaignDay: phaseInfo.campaignDay,
    phase: phaseInfo.phase,
    phaseLabel: phaseInfo.shortLabel,
    cohortTagVisible,
  };
}

/**
 * Pure, side-effect-free selector that returns up to `count` distinct personalized
 * greetings, quotes, verses, or phase-aware messages for rotating inside the home slideshow.
 */
export function selectPersonalizedGreetingBatch(options: {
  state: Pick<HostelState, 'cfg' | 'greetings'>;
  role: 'admin' | 'student';
  resident?: Resident | null;
  count?: number;
  now?: Date;
  seedOffset?: number;
}): SelectedGreeting[] {
  const {
    state,
    role,
    resident,
    count = 3,
    now = new Date(),
    seedOffset = 0,
  } = options;

  const freq = state.cfg.greetingFrequency || 'every_login';
  if (freq === 'off' || count <= 0) return [];

  const { dateStr, period } = getBlantyreTimeInfo(now);
  const phaseInfo = getSemesterPhase(state.cfg, dateStr);
  const inHolidayMode = phaseInfo.phase === 'holiday';
  const awaitingYearConfirm = role === 'student' && isCohortTagBlockedForResident(resident);
  const cohortTagVisible =
    role === 'student' && !awaitingYearConfirm && getCohortTagDisplayStatus(state.cfg, dateStr).show;

  const isPostgrad =
    role === 'student' && Boolean(resident) && isPostgraduateLevel(resident?.lvl);
  const year =
    role === 'student' && resident && !isPostgrad
      ? resident.academicYear || parseAcademicYearFromStage(resident.stg)
      : undefined;
  const displayName =
    role === 'admin'
      ? (state.cfg.adminName || '').trim().split(/\s+/)[0] || 'Administrator'
      : resident
        ? getPreferredFirstName(resident)
        : 'Friend';
  const yearNickname =
    role === 'student' && !awaitingYearConfirm && resident && resident.cat !== 'Non-student resident'
      ? getResidentCohortNickname(resident, state.cfg)
      : '';

  const allEnabled = getMergedGreetings(state).filter((g) => {
    if (!g.enabled) return false;
    if (role === 'student' && (g.targetGroup === 'staff' || g.category === 'Staff')) {
      return false;
    }
    if (g.scheduledStart && dateStr < g.scheduledStart) return false;
    if (g.scheduledEnd && dateStr > g.scheduledEnd) return false;
    if (!isHolidayInSeason(g, dateStr, inHolidayMode)) return false;
    return true;
  });

  if (allEnabled.length === 0) return [];

  let campaignPool: GreetingMessage[] = [];
  let primaryPool: GreetingMessage[] = [];

  if (inHolidayMode) {
    // Holiday Mode: surface Holiday & Semester Closing messages first across every quote slot
    const exactHoliday = allEnabled.filter(
      (g) => g.category === 'Holiday' && isExactCalendarHolidayMatch(g, dateStr)
    );
    const holidayGeneral = allEnabled.filter(
      (g) => g.category === 'Holiday' || g.category === 'Semester Closing'
    );
    primaryPool = [...exactHoliday, ...holidayGeneral];
  } else if (phaseInfo.phase === 'exams') {
    // 14 days before semester end: Exam Season messages lead
    const examMsgs = allEnabled.filter((g) => g.category === 'Exam Encouragement');
    const closingMsgs =
      phaseInfo.daysLeft !== null && phaseInfo.daysLeft <= 2
        ? allEnabled.filter((g) => g.category === 'Semester Closing')
        : [];
    const supportVerses = allEnabled.filter(
      (g) => g.category === 'Bible Verse' || g.category === 'Quotation'
    );
    if (role === 'admin') {
      const staffMsgs = allEnabled.filter(
        (g) => g.targetGroup === 'staff' || g.category === 'Staff'
      );
      primaryPool = [...examMsgs, ...staffMsgs, ...supportVerses];
    } else {
      primaryPool =
        examMsgs.length >= count
          ? [...examMsgs, ...closingMsgs]
          : [...examMsgs, ...closingMsgs, ...supportVerses];
    }
  } else if (role === 'admin') {
    const staffMatches = allEnabled.filter(
      (g) =>
        (g.targetGroup === 'staff' || g.category === 'Staff') &&
        (g.period === 'any' || g.period === period)
    );
    const generalMatches = allEnabled.filter(
      (g) =>
        !g.isCampaign &&
        g.category !== 'Semester Closing' &&
        (g.period === period || g.period === 'any')
    );
    primaryPool = [...staffMatches, ...generalMatches];
  } else {
    if (
      !awaitingYearConfirm &&
      phaseInfo.phase === 'opening' &&
      phaseInfo.campaignActive &&
      resident?.cat !== 'Non-student resident'
    ) {
      if (isPostgrad) {
        campaignPool = allEnabled.filter((g) => g.isCampaign && g.targetGroup === 'postgraduate');
      } else if (year) {
        campaignPool = allEnabled.filter(
          (g) => g.isCampaign && g.academicYear === year && g.targetGroup !== 'postgraduate'
        );
      }
    }
    const openingBoost =
      phaseInfo.phase === 'opening'
        ? allEnabled.filter((g) => g.category === 'Welcome' || g.category === 'Semester Opening')
        : [];
    const periodMatches = allEnabled.filter(
      (g) =>
        !g.isCampaign &&
        g.category !== 'Semester Closing' &&
        g.category !== 'Exam Encouragement' &&
        g.period === period
    );
    const generalMatches = allEnabled.filter(
      (g) =>
        !g.isCampaign &&
        g.category !== 'Semester Closing' &&
        (g.period === 'any' || g.period === period)
    );
    primaryPool = [...openingBoost, ...periodMatches, ...generalMatches];
  }

  const uniqueById = (arr: GreetingMessage[]) => {
    const seen = new Set<string>();
    const out: GreetingMessage[] = [];
    for (const item of arr) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  };

  const uniqueCampaign = uniqueById(campaignPool);
  const uniquePrimary = uniqueById(primaryPool.length > 0 ? primaryPool : allEnabled);
  const fallbackPool = uniqueById(allEnabled.filter((g) => !g.isCampaign));
  const rotationPool = uniquePrimary.length > 0 ? uniquePrimary : fallbackPool;

  const baseSeed = Math.abs(
    now.getHours() * 31 +
      now.getDate() * 17 +
      dateStr.charCodeAt(dateStr.length - 1) +
      seedOffset * 7
  );

  const picked: GreetingMessage[] = [];
  const usedIds = new Set<string>();
  const usedCategories = new Set<GreetingCategory>();

  const pushMsg = (msg?: GreetingMessage) => {
    if (!msg || usedIds.has(msg.id)) return;
    picked.push(msg);
    usedIds.add(msg.id);
    usedCategories.add(msg.category);
  };

  // Lead with 1 active cohort welcome message during First 14 Days
  if (uniqueCampaign.length > 0) {
    pushMsg(uniqueCampaign[(baseSeed + seedOffset) % uniqueCampaign.length]);
  }

  // Prefer variety across languages/categories when in general/opening mode,
  // or rotate cleanly across all matching messages when in holiday/exam focus mode.
  const relaxCategoryUniqueness = inHolidayMode || phaseInfo.phase === 'exams';

  let attempts = 0;
  while (picked.length < count && attempts < Math.max(rotationPool.length * 2, 12)) {
    const idx = (baseSeed + attempts * 5 + seedOffset * 3) % rotationPool.length;
    const candidate = rotationPool[idx];
    if (
      candidate &&
      !usedIds.has(candidate.id) &&
      (relaxCategoryUniqueness || !usedCategories.has(candidate.category))
    ) {
      pushMsg(candidate);
    }
    attempts++;
  }

  let fill = 0;
  while (picked.length < count && fill < Math.max(rotationPool.length, allEnabled.length)) {
    const candidate = rotationPool[(baseSeed + fill + seedOffset) % rotationPool.length];
    if (candidate && !usedIds.has(candidate.id)) {
      pushMsg(candidate);
    } else if (allEnabled[fill] && !usedIds.has(allEnabled[fill].id)) {
      pushMsg(allEnabled[fill]);
    }
    fill++;
  }

  return picked.map((msg) => ({
    message: msg,
    formattedText: formatGreetingText(msg, displayName, state.cfg, yearNickname),
    formattedAttribution: formatGreetingAttribution(msg, state.cfg),
    period,
    blantyreDate: dateStr,
    yearNickname,
    campaignActive: phaseInfo.campaignActive,
    campaignDay: phaseInfo.campaignDay,
    phase: phaseInfo.phase,
    phaseLabel: phaseInfo.shortLabel,
    cohortTagVisible,
  }));
}
