// EVERY WORD IN THIS FILE IS SAT TOP'S OWN.
//
// This is the editorial half of the public /sat-mavzulari pages. It contains
// no College Board question text, no official rationale, and no excerpt of
// either - only descriptions of what each skill tests and how to approach it,
// written here. That is deliberate and it is the whole reason these pages can
// be public while the question bank stays behind sign-in: a provenance
// investigation on 2026-09-05 established that the repo can show where the
// bank came from and can show NOTHING about the right to republish it, and
// that SAT-TOP-DECISION-DOCUMENT.md:140 instructs the opposite - questions to
// signed-in students only, never a public endpoint. Nothing here changes that.
//
// The skill and domain names ARE College Board's published taxonomy labels.
// They are factual category names, they appear on College Board's own public
// pages, and a student searching for help types them verbatim. They stay in
// English for the same reason section names do on the exam-dates page: that
// is how Uzbek students, every local competitor, and the exam itself write
// them. The prose around them is Uzbek because that is the differentiator -
// satexam.uz's whole pitch is UZ/RU explanations, and a student stuck on
// Transitions at 11pm is not searching in a second language.
//
// `skill` MUST match public.questions.skill byte for byte. It is the join key
// that pulls the real question counts in sat-topics.ts, and a typo there does
// not throw - it silently produces a page claiming zero questions. There is a
// check for exactly that in getSatTopics().
//
// The prose NEVER states a number about the bank - not a count, not "more
// than half are hard", not "the biggest topic". The page renders those live
// from the database, and a copy typed in here is a hardcoded statistic that
// rots on the next import while sitting right next to the live figure that
// contradicts it. tests/sat-topics.test.ts fails the build on that vocabulary.
//
// ---------------------------------------------------------------------------
// HOW THIS IS WRITTEN, and why it was rewritten on 2026-09-06
// ---------------------------------------------------------------------------
// The first version was rejected by the owner - a native speaker - as reading
// like machine translation. He was right, and the faults were specific rather
// than a matter of taste:
//
//   * "talab qilinadi" in nearly every entry. That is the passive of an
//     official form. No teacher explains anything to a teenager that way.
//   * Verbless noun-phrase fragments - "Bo'sh joyga eng mos so'z tanlash,
//     yoki matndagi so'z qanday ma'noda ishlatilganini aniqlash" - which read
//     like a textbook's contents page rather than a sentence.
//   * Forty-word sentences where three short ones belonged.
//   * All 29 entries built to one template, so the SET read as generated even
//     where an individual line was defensible.
//
// The rules this rewrite follows, and that a future edit should keep:
//   1. Talk TO the student, in "siz". Not about an abstract test-taker.
//   2. Short sentences. If a line needs a comma to stay upright, split it.
//   3. Never "talab qilinadi", "amalga oshiriladi", "hisoblanadi". Say
//      "kerak", "so'rashadi", "beriladi", "qarang".
//   4. Something concrete in every entry - a real number, a real trap, a real
//      thing to write down. Never advice that would fit any other topic.
//   5. Vary the shape. Some entries open with what you are given, some with
//      the trap, some with the one rule that settles it.
//
// STILL NOT WRITTEN BY A NATIVE SPEAKER. Owner: you can read this, and the
// last version proved that reading it is worth doing. If a line still sounds
// translated, it is one file and one edit.

export type TopicContent = {
  /** URL segment. Short and searchable, not a slugified 70-character label. */
  slug: string;
  /** Join key into public.questions.skill. Must match exactly. */
  skill: string;
  /** Uzbek heading for the page. */
  title: string;
  /** What the skill actually asks a student to do. Never how many, how hard
   *  or how ranked it is in the bank - those figures render live. */
  what: string;
  /** How to approach it. Three or four concrete moves, not encouragement. */
  how: string[];
};

export const TOPIC_CONTENT: TopicContent[] = [
  // ---------------------------------------------------------------- Algebra
  {
    slug: "linear-equations-one-variable",
    skill: "Linear equations in one variable",
    title: "Bir noma'lumli chiziqli tenglamalar",
    what: "Sizga bitta noma'lumli tenglama beriladi va uni yechasiz. Ba'zan son emas, yechimlar soni so'raladi: bitta, cheksiz ko'p yoki umuman yo'q. O'shanda koeffitsientlarga qaraysiz.",
    how: [
      "Avval qavslarni oching va o'xshash hadlarni yig'ing. Noma'lumni shundan keyin ajrating.",
      "Ikkala tomon bir xil bo'lib qolsa — cheksiz yechim. Noma'lum yo'qolib, 3 = 5 kabi narsa qolsa — yechim yo'q.",
      "Kasr ko'rsangiz, butun tenglamani umumiy maxrajga ko'paytiring. Kasr bilan ishlagandan tez.",
    ],
  },
  {
    slug: "linear-equations-two-variables",
    skill: "Linear equations in two variables",
    title: "Ikki noma'lumli chiziqli tenglamalar",
    what: "Ikki kattalik orasidagi bog'liqlik so'z bilan, jadval bilan yoki grafik bilan beriladi. Tenglamasini tuzasiz yoki undagi sonlar masalada nimani anglatishini aytasiz.",
    how: [
      "y = mx + b da m — har bir birlikda qancha o'zgarishi, b — boshlang'ich qiymat. So'z masalasida shu ikkisini qidiring.",
      "Ikki nuqta berilgan bo'lsa, burchak koeffitsienti (y₂ − y₁)/(x₂ − x₁).",
      "Grafikli savolda bitta nuqtani har bir variantga qo'yib ko'ring. Ko'pincha uchtasi darrov tushib qoladi.",
    ],
  },
  {
    slug: "linear-functions",
    skill: "Linear functions",
    title: "Chiziqli funksiyalar",
    what: "Funksiya f(x) ko'rinishida yoziladi. Qiyinchilik hisobda emas, belgilashni o'qishda: f(3) = 7 degani grafikda (3, 7) nuqtasi bor degani, boshqa hech narsa emas.",
    how: [
      "Belgilashni nuqtaga aylantiring. f(a) = b ni ko'rsangiz, chetiga (a, b) deb yozib qo'ying.",
      "Jadvalda x bir xil qadam bilan o'ssa va y ham bir xil qadam bilan o'zgarsa, funksiya chiziqli.",
      "Javob berishdan oldin birlikni tekshiring: savol so'mmi, kunmi yoki donami?",
    ],
  },
  {
    slug: "linear-inequalities",
    skill: "Linear inequalities in one or two variables",
    title: "Chiziqli tengsizliklar",
    what: "Tengsizlikni yechasiz. Ikki noma'lumli bo'lsa, javob son emas — koordinata tekisligidagi soha bo'ladi.",
    how: [
      "Manfiy songa ko'paytirsangiz yoki bo'lsangiz, belgini teskari aylantiring. Eng ko'p ball shu yerda yo'qoladi.",
      "Grafikli savolda sohadan bitta nuqtani oling va har bir tengsizlikka qo'yib ko'ring. (0, 0) odatda eng qulayi.",
      "To'liq chiziq ⩽ va ⩾ ni bildiradi, punktir chiziq < va > ni.",
    ],
  },
  {
    slug: "systems-of-linear-equations",
    skill: "Systems of two linear equations in two variables",
    title: "Ikki chiziqli tenglamalar sistemasi",
    what: "Ikkita tenglama birga beriladi. Yechimini topasiz yoki nechta yechim borligini aytasiz — bu ikki chiziq kesishishi, parallel bo'lishi yoki ustma-ust tushishiga bog'liq.",
    how: [
      "Bir noma'lum oson ajralsa — o'rniga qo'ying. Koeffitsientlar mos kelsa — qo'shing yoki ayiring.",
      "Burchak koeffitsientlari teng, ozod hadlari har xil bo'lsa — yechim yo'q. Ikkalasi ham teng bo'lsa — cheksiz yechim.",
      "Oxirida savolni qayta o'qing. Ko'pincha x ham, y ham emas, x + y so'raladi.",
    ],
  },

  // --------------------------------------------------------- Advanced Math
  {
    slug: "equivalent-expressions",
    skill: "Equivalent expressions",
    title: "Ekvivalent ifodalar",
    what: "Berilgan ifodaga teng bo'lgan boshqa ifodani tanlaysiz yoki uni soddalashtirasiz. Ko'paytuvchilarga ajratish, daraja qoidalari va kasrli ifodalar shu yerda.",
    how: [
      "Birinchi harakat — umumiy ko'paytuvchini qavsdan chiqarish. Ko'pincha javob shundan keyin o'zi ko'rinadi.",
      "a² − b² = (a − b)(a + b) ni ko'rishga o'rganing. Bu eng ko'p uchraydigan shakl.",
      "Ishonchingiz komil bo'lmasa, x = 2 qo'ying va ikkala ifodani hisoblang. Teng chiqmasa, variant noto'g'ri.",
    ],
  },
  {
    slug: "nonlinear-equations",
    skill: "Nonlinear equations in one variable and systems of equations in two variables",
    title: "Chiziqli bo'lmagan tenglamalar va sistemalar",
    what: "Kvadrat, kasrli, ildizli yoki ko'rsatkichli tenglamalar. Sistemada esa bitta chiziqli va bitta chiziqli bo'lmagan tenglama birga keladi. Yechimlar soni haqidagi savollar ayniqsa ko'p.",
    how: [
      "Diskriminant b² − 4ac ishorasi yechimlar sonini aytadi: musbat — ikkita, nol — bitta, manfiy — haqiqiy yechim yo'q.",
      "Sistemada chiziqli tenglamadan bir noma'lumni ifodalab, ikkinchisiga qo'ying.",
      "Ildizli va kasrli tenglamada topgan javobingizni asl tenglamaga qaytarib qo'ying. Ba'zilari mos kelmaydi — ularni tashlaysiz.",
    ],
  },
  {
    slug: "nonlinear-functions",
    skill: "Nonlinear functions",
    title: "Chiziqli bo'lmagan funksiyalar",
    what: "Parabola, ko'rsatkichli o'sish va kamayish, kasrli funksiyalar va ularning grafiklari. Uchi qayerda, nollari qayerda, qaysi biri tezroq o'sadi — shular so'raladi.",
    how: [
      "Kvadrat funksiyaning uchta yozuvi uchta boshqa narsani beradi: standart ko'rinish — o'q bilan kesishishni, ko'paytuvchili — nollarni, uch ko'rinishi — uchini.",
      "Uch nuqtasining x koordinatasi ikkita nolning o'rtasida turadi. Nollar bo'lmasa, −b/(2a).",
      "Ko'rsatkichli funksiyada asos 1 dan katta bo'lsa o'sadi, 0 bilan 1 orasida bo'lsa kamayadi.",
    ],
  },

  // ------------------------------------------- Geometry and Trigonometry
  {
    slug: "area-and-volume",
    skill: "Area and volume",
    title: "Yuza va hajm",
    what: "Yuza va hajm hisoblaysiz. Ko'pincha shakl bir nechta oddiy shaklga bo'linadi, yoki bir o'lcham o'zgarganda hajm qanday o'zgarishi so'raladi.",
    how: [
      "Formulalar imtihonning o'zida beriladi. Yodlashga emas, qaysi biri kerakligini tanlashga vaqt sarflang.",
      "O'lcham k marta ortsa, yuza k² marta, hajm k³ marta ortadi. Radius ikki barobar bo'lsa, hajm sakkiz barobar.",
      "Murakkab shaklni tanish bo'laklarga bo'ling, keyin qo'shing yoki ayiring.",
    ],
  },
  {
    slug: "circles",
    skill: "Circles",
    title: "Aylanalar",
    what: "Aylana tenglamasi, radius va markaz, yoy, sektor va radian. Qiyin ko'rinadi, lekin qoidalari sanoqli.",
    how: [
      "(x − h)² + (y − k)² = r² — markaz (h, k), radius r. Tenglama yoyilgan holda berilsa, to'liq kvadratga keltiring.",
      "Markaziy burchak, yoy va sektor bir xil nisbatda: burchak/360° = yoy/aylana = sektor/yuza.",
      "180° = π radian. Bundan boshqa hech narsani yodlash shart emas.",
    ],
  },
  {
    slug: "lines-angles-triangles",
    skill: "Lines, angles, and triangles",
    title: "To'g'ri chiziqlar, burchaklar va uchburchaklar",
    what: "Parallel chiziqlar, ular hosil qilgan burchaklar, uchburchak burchaklari va o'xshash uchburchaklar. Ko'p savol chizmadagi bitta munosabatni ko'rishga bog'liq.",
    how: [
      "O'xshash uchburchaklarda burchak hisoblamang — mos tomonlar nisbatini yozing va proporsiya tuzing.",
      "Uchburchakning tashqi burchagi qo'shni bo'lmagan ikki ichki burchak yig'indisiga teng.",
      "Chizma masshtabda bo'lmasligi mumkin. Yozilgan sonlarga ishoning, ko'zga emas.",
    ],
  },
  {
    slug: "right-triangles-trigonometry",
    skill: "Right triangles and trigonometry",
    title: "To'g'ri burchakli uchburchaklar va trigonometriya",
    what: "Pifagor teoremasi, maxsus uchburchaklar va sinus, kosinus, tangens. Bu yerda trigonometriya ko'pincha o'xshashlik bilan birga keladi.",
    how: [
      "30-60-90 va 45-45-90 nisbatlarini yoddan biling. Hisoblashning yarmini shu tejaydi.",
      "sin, cos, tan — bu tomonlar nisbati: qarshi/gipotenuza, yondosh/gipotenuza, qarshi/yondosh.",
      "sin(x) = cos(90° − x). Burchaklar yig'indisi 90° bo'lgan savollarda kalit shu.",
    ],
  },

  // ------------------------------- Problem-Solving and Data Analysis
  {
    slug: "ratios-rates-proportions",
    skill: "Ratios, rates, proportional relationships, and units",
    title: "Nisbatlar, tezliklar va birliklar",
    what: "Nisbat, proporsiya va birliklarni almashtirish. Hisob oson — xatolar deyarli har doim birlikdan chiqadi.",
    how: [
      "Proporsiya yozganda sonlar bilan birga birliklarni ham yozing va ular qisqarishini ko'ring.",
      "Birlikni almashtirganda kerakli birlik yuqorida qoladigan qilib ko'paytiring.",
      "Masala metrda bergan bo'lishi mumkin, javob esa kilometrda so'raladi. Oxirgi qadam — birlikni tekshirish.",
    ],
  },
  {
    slug: "percentages",
    skill: "Percentages",
    title: "Foizlar",
    what: "Foiz topish, foizli o'zgarish, ketma-ket ortish va kamayish. Ko'rinishidan oson, lekin imtihon bu yerda ataylab chalg'itadi.",
    how: [
      "20% ortish — 1.20 ga ko'paytirish. 20% kamayish — 0.80 ga. Ketma-ket bo'lsa ikkalasini ko'paytiring.",
      "20% ortib keyin 20% kamaysa, boshlang'ich qiymat qaytmaydi: 1.20 × 0.80 = 0.96.",
      "\"Nimaning foizi?\" degan savolni o'zingizga bering. Butun har doim ham birinchi son emas.",
    ],
  },
  {
    slug: "one-variable-data",
    skill: "One-variable data: Distributions and measures of center and spread",
    title: "Bir o'zgaruvchili ma'lumot: markaz va tarqoqlik",
    what: "O'rtacha, mediana, moda, oraliq va standart og'ish. Diagrammalarni o'qiysiz. Ko'pincha hisoblash emas, ikki to'plamni taqqoslash so'raladi.",
    how: [
      "Chetdagi bitta katta son o'rtachani suradi, medianani deyarli qimirlatmaydi. Savol aynan shuni tekshiradi.",
      "Standart og'ishni hisoblamang. Qaysi to'plam markazga zichroq yig'ilganiga qarang — javob shu.",
      "Jadvalda chastota bo'lsa, har bir qiymat necha marta uchraganini hisobga oling.",
    ],
  },
  {
    slug: "two-variable-data",
    skill: "Two-variable data: Models and scatterplots",
    title: "Ikki o'zgaruvchili ma'lumot: modellar va sochilish diagrammalari",
    what: "Nuqtalar tarqalgan diagramma va unga mos model beriladi. Model bo'yicha bashorat qilasiz yoki modeldagi sonlar masalada nimani anglatishini aytasiz.",
    how: [
      "Modelning burchak koeffitsienti — x bir birlikka ortganda y qancha o'zgarishi. Shu jumlani og'zaki tuzib ko'ring.",
      "Bashorat bilan haqiqiy nuqta orasidagi farqni diagrammadan o'qing, hisoblamang.",
      "Ma'lumot oralig'idan tashqariga bashorat qilib bo'lmaydi. Savol ba'zan aynan shuni tekshiradi.",
    ],
  },
  {
    slug: "probability",
    skill: "Probability and conditional probability",
    title: "Ehtimollik va shartli ehtimollik",
    what: "Ehtimollik hisoblaysiz, odatda ikki tomonlama jadval bo'yicha. Shartli ehtimollikda hisob butun jadvaldan emas, bitta satr yoki ustundan olinadi.",
    how: [
      "Birinchi ish — maxrajni aniqlash. Butun jadvalmi, bitta satrmi yoki bitta ustunmi?",
      "\"Qizlar orasida\" degan ibora maxrajni faqat qizlar satriga cheklaydi. Shunday so'zlarni qidiring.",
      "Javob 0 bilan 1 orasida chiqishi kerak. Chiqmasa, maxrajni noto'g'ri olgansiz.",
    ],
  },
  {
    slug: "margin-of-error",
    skill: "Inference from sample statistics and margin of error",
    title: "Tanlanma statistikasi va xatolik chegarasi",
    what: "Kichik guruhdan olingan natija bo'yicha katta guruh haqida xulosa chiqarasiz. Hisob deyarli yo'q — to'g'ri talqinni tanlaysiz.",
    how: [
      "Xatolik chegarasi oraliq beradi: 45% ± 3% degani 42% dan 48% gacha.",
      "Tanlanma qancha katta bo'lsa, xatolik chegarasi shuncha kichik bo'ladi.",
      "Xulosa faqat tanlanma olingan guruhga tegishli. Boshqa maktabga yoki boshqa shaharga ko'chirib bo'lmaydi.",
    ],
  },
  {
    slug: "statistical-claims",
    skill: "Evaluating statistical claims: Observational studies and experiments",
    title: "Statistik da'volarni baholash",
    what: "Tadqiqot tasvirlanadi va undan qanday xulosa chiqarish mumkinligini aytasiz. Qoidasi kam, lekin qat'iy.",
    how: [
      "Sabab-oqibat xulosasi faqat tasodifiy taqsimlangan eksperimentdan chiqadi.",
      "Kuzatuv tadqiqoti faqat bog'liqlikni ko'rsatadi. \"A B ga sabab bo'ladi\" degan variant bunda noto'g'ri.",
      "Natijani tanlanma olingan guruhdan tashqariga kengaytirgan variantni tashlang.",
    ],
  },

  // ------------------------------------------------ Information and Ideas
  {
    slug: "central-ideas-and-details",
    skill: "Central Ideas and Details",
    title: "Asosiy g'oya va tafsilotlar",
    what: "Parchaning asosiy fikrini topasiz yoki unda aniq aytilgan tafsilotni ko'rsatasiz. Javob har doim matnning ichida — xotiradan yoki umumiy bilimdan emas.",
    how: [
      "Asosiy g'oya butun parchani qamrashi kerak. Faqat bitta jumlaga to'g'ri keladigan variant — tuzoq.",
      "Tafsilot savolida matndagi aniq joyni toping va variantni o'sha jumla bilan solishtiring.",
      "\"Har doim\", \"hech qachon\", \"barcha\" degan variantlar odatda matndan kuchliroq gapiradi. Ehtiyot bo'ling.",
    ],
  },
  {
    slug: "command-of-evidence",
    skill: "Command of Evidence",
    title: "Dalillarni tanlash",
    what: "Da'vo beriladi va uni eng kuchli qo'llab-quvvatlaydigan dalilni tanlaysiz. Ba'zan dalil matndan, ba'zan jadval yoki grafikdan keladi.",
    how: [
      "Avval da'voni o'z so'zingiz bilan ayting. Nimani isbotlash kerakligini bilmasangiz, variantlar bir xil ko'rinadi.",
      "Variant rost bo'lishi yetarli emas. U aynan shu da'voni qo'llab-quvvatlashi kerak — bu ikki xil narsa.",
      "Grafikli savolda avval ma'lumotni o'qing, keyin qaysi variant undan kelib chiqishini tekshiring.",
    ],
  },
  {
    slug: "inferences",
    skill: "Inferences",
    title: "Xulosa chiqarish",
    what: "Parchani mantiqan yakunlaydigan jumlani tanlaysiz. Yangi ma'lumot qo'shmaysiz — faqat aytilganidan kelib chiqadigan xulosani olasiz.",
    how: [
      "Bo'sh joydan oldingi bog'lovchi so'zga qarang. \"Lekin\" bir yo'nalishni, \"shuning uchun\" boshqasini ko'rsatadi.",
      "Parchaning mantiqi qayoqqa ketayotganini ayting: qarama-qarshilikkami yoki natijagami?",
      "Matnda asosi bo'lmagan variantni tashlang, qanchalik to'g'ri tuyulmasin.",
    ],
  },

  // -------------------------------------------------- Craft and Structure
  {
    slug: "words-in-context",
    skill: "Words in Context",
    title: "Kontekstdagi so'zlar",
    what: "Parchada bo'sh joy bo'ladi va unga eng mos so'zni qo'yasiz. Ba'zan aksincha: matndagi so'z shu yerda qaysi ma'noda kelganini so'rashadi. Lug'atdagi birinchi ma'no bu yerda ishlamaydi.",
    how: [
      "Variantlarga qaramang. Avval bo'sh joyga o'z so'zingizni qo'ying, keyin unga eng yaqinini tanlang.",
      "Ohangni ushlang: muallif maqtayaptimi, tanqid qilyaptimi yoki betarafmi?",
      "Tanish so'zning kutilmagan ma'nosi ko'pincha to'g'ri javob bo'ladi.",
    ],
  },
  {
    slug: "text-structure-and-purpose",
    skill: "Text Structure and Purpose",
    title: "Matn tuzilishi va maqsadi",
    what: "Parcha nima uchun yozilgani yoki uning bir qismi umumiy tuzilishda qanday vazifa bajarayotgani so'raladi. Savol matn nima deyayotgani haqida emas — u nima qilayotgani haqida.",
    how: [
      "Maqsad savolida fe'lga qarang: tushuntiryaptimi, taqqoslayaptimi, e'tiroz bildiryaptimi?",
      "Ajratilgan jumlaning vazifasini bilish uchun undan oldingi va keyingi jumlani o'qing.",
      "Parchani to'g'ri takrorlagan, lekin maqsadni noto'g'ri aytgan variant — bu yerdagi eng ko'p uchraydigan tuzoq.",
    ],
  },
  {
    slug: "cross-text-connections",
    skill: "Cross-Text Connections",
    title: "Ikki matn o'rtasidagi bog'liqlik",
    what: "Ikkita qisqa parcha beriladi. Ikkinchi matn muallifi birinchisiga qanday qarashini aytasiz. Ikkalasining fikrini alohida tushunmasangiz, savolga javob berib bo'lmaydi.",
    how: [
      "Har bir matnni o'qib bo'lgach, muallifning fikrini o'zingizga bir jumlada ayting.",
      "Ular kelishadimi, qisman kelishadimi yoki qarama-qarshimi — shuni aniqlang.",
      "Javob ikkinchi muallifning fikri bo'lishi kerak, sizniki emas.",
    ],
  },

  // -------------------------------------------------- Expression of Ideas
  {
    slug: "transitions",
    skill: "Transitions",
    title: "Bog'lovchi so'zlar",
    what: "Ikki gap orasiga bog'lovchi qo'yasiz. Bu grammatika savoli emas — mantiq savoli. Gaplar bir-biriga qanday bog'langanini topsangiz, javob o'zi chiqadi.",
    how: [
      "Bog'lovchini yoping va ikki gapni o'qing. Munosabatni o'zingiz ayting: qarama-qarshimi, natijami, misolmi?",
      "Endi shu munosabatga mos variantni oling. Ikki variant bir xil ma'noni bersa, ikkalasi ham noto'g'ri — javob bitta bo'ladi.",
      "Guruhlab yodlang: however va but — qarama-qarshilik, therefore va thus — natija, for example — misol.",
    ],
  },
  {
    slug: "rhetorical-synthesis",
    skill: "Rhetorical Synthesis",
    title: "Ritorik sintez",
    what: "Talabaning qaydlari ro'yxati beriladi va aniq maqsadga mos jumlani tuzasiz. Maqsad savolning o'zida yozilgan bo'ladi — o'ylab topish shart emas.",
    how: [
      "Avval maqsadni o'qing, keyin qaydlarni. Nimani qidirayotganingizni bilib o'qish ancha tez.",
      "Hamma qaydni ishlatish shart emas. Faqat maqsadga xizmat qilganini oling.",
      "Grammatik jihatdan to'g'ri, lekin maqsadni bajarmagan variant — noto'g'ri javob.",
    ],
  },

  // ------------------------------------------ Standard English Conventions
  {
    slug: "boundaries",
    skill: "Boundaries",
    title: "Gap chegaralari va tinish belgilari",
    what: "Nuqta, vergul, nuqtali vergul, ikki nuqta va tire. Gap qayerda tugashini belgilaysiz. Qoidalari sanoqli, shuning uchun tez o'rganiladi.",
    how: [
      "Bo'sh joyning ikki tomonini alohida o'qing. Har ikkisi ham mustaqil gapmi?",
      "Ikkita mustaqil gapni yolg'iz vergul birlashtira olmaydi. Nuqta, nuqtali vergul yoki bog'lovchi kerak.",
      "Ikki nuqtadan oldin har doim to'liq gap turadi. Shu bitta qoida ko'p savolni hal qiladi.",
    ],
  },
  {
    slug: "form-structure-and-sense",
    skill: "Form, Structure, and Sense",
    title: "Shakl, tuzilish va ma'no",
    what: "Fe'l zamoni, ega bilan kesim mosligi, olmoshlar va aniqlovchilar. Qoidalar aniq va o'zgarmaydi, shuning uchun mashq qilgan sari ball tez ko'tariladi.",
    how: [
      "Egani toping. U ko'pincha kesimdan uzoqda turadi va oradagi iboralar ataylab chalg'itish uchun qo'yilgan.",
      "Zamonni bitta jumlaga emas, butun parchaga qarab tanlang.",
      "Vergul bilan boshlangan ibora undan keyingi so'zga tegishli bo'lishi kerak. Aks holda gap kulgili chiqadi.",
    ],
  },
];
