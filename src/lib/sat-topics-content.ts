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
// NOT WRITTEN BY A NATIVE SPEAKER. Owner: you can read this. Please do.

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
    what: "Bitta noma'lumi bo'lgan chiziqli tenglamani yechish yoki uning nechta yechimi borligini aniqlash talab qilinadi. Ba'zi savollar sonli javob emas, balki tenglama cheksiz ko'p yechimga ega bo'lishi yoki umuman yechimga ega bo'lmasligi uchun koeffitsient qanday bo'lishi kerakligini so'raydi.",
    how: [
      "Ikkala tomondagi qavslarni oching va o'xshash hadlarni yig'ing, keyingina noma'lumni ajrating.",
      "Agar ikkala tomon bir xil ko'rinishga kelsa — cheksiz yechim; noma'lum yo'qolib, yolg'on tenglik qolsa — yechim yo'q.",
      "Kasr koeffitsientlarni maxrajlarning eng kichik umumiy karralisiga ko'paytirib yo'qoting.",
    ],
  },
  {
    slug: "linear-equations-two-variables",
    skill: "Linear equations in two variables",
    title: "Ikki noma'lumli chiziqli tenglamalar",
    what: "Ikki o'zgaruvchi orasidagi chiziqli bog'liqlik so'z masalasi, jadval yoki grafik ko'rinishida beriladi. Odatda tenglamani tuzish, burchak koeffitsienti yoki o'q bilan kesishish nuqtasini topish, yoxud koeffitsientlar masalada nimani anglatishini aytish so'raladi.",
    how: [
      "y = mx + b da m — har bir birlik uchun o'zgarish, b — boshlang'ich qiymat. So'z masalasida shu ikkitasini qidiring.",
      "Ikki nuqta berilsa, burchak koeffitsienti (y₂ − y₁)/(x₂ − x₁).",
      "Grafik savollarida bitta nuqtani tenglamaga qo'yib tekshirish ko'pincha uchta variantni darrov yo'qotadi.",
    ],
  },
  {
    slug: "linear-functions",
    skill: "Linear functions",
    title: "Chiziqli funksiyalar",
    what: "Chiziqli funksiya f(x) shaklida beriladi va uning qiymatlari, grafigi yoki modeli haqida savol beriladi. Bu yerda asosiy qiyinchilik hisoblashda emas — funksiya nimani modellashtirayotganini to'g'ri o'qishda.",
    how: [
      "f(3) = 7 degani — grafikda (3, 7) nuqtasi bor. Belgilashni nuqtaga aylantiring.",
      "O'zgarish tezligi doimiy bo'lsa, funksiya chiziqli. Jadvalda farqlarni tekshiring.",
      "Modelda birliklarga e'tibor bering: javob so'm, kun yoki dona ekanini savol aytadi.",
    ],
  },
  {
    slug: "linear-inequalities",
    skill: "Linear inequalities in one or two variables",
    title: "Chiziqli tengsizliklar",
    what: "Bir yoki ikki noma'lumli tengsizlik va uning yechimlar to'plami so'raladi. Ikki o'zgaruvchili holatda javob koordinata tekisligidagi soha bo'ladi, ba'zan tengsizliklar sistemasi bilan chegaralanadi.",
    how: [
      "Manfiy songa ko'paytirganda yoki bo'lganda tengsizlik belgisi teskari aylanadi — eng ko'p yo'qotiladigan ball shu.",
      "Grafik savolida sohadan bitta nuqta oling va uni har bir tengsizlikka qo'yib ko'ring.",
      "Uzluksiz chiziq ⩽ va ⩾ ni, punktir chiziq < va > ni bildiradi.",
    ],
  },
  {
    slug: "systems-of-linear-equations",
    skill: "Systems of two linear equations in two variables",
    title: "Ikki chiziqli tenglamalar sistemasi",
    what: "Ikkita chiziqli tenglama birgalikda beriladi. Yechimni topish yoki sistemaning nechta yechimi borligini aniqlash so'raladi — bu grafiklarning kesishishi, parallel bo'lishi yoki ustma-ust tushishiga bog'liq.",
    how: [
      "Bir noma'lum oson ajralsa — o'rniga qo'yish; koeffitsientlar mos kelsa — qo'shish usuli tezroq.",
      "Burchak koeffitsientlari teng, ozod hadlari har xil bo'lsa yechim yo'q; ikkalasi ham teng bo'lsa cheksiz yechim.",
      "Savol ko'pincha x yoki y ni emas, x + y kabi ifodani so'raydi — oxirida savolni qayta o'qing.",
    ],
  },

  // --------------------------------------------------------- Advanced Math
  {
    slug: "equivalent-expressions",
    skill: "Equivalent expressions",
    title: "Ekvivalent ifodalar",
    what: "Berilgan ifodaga teng kuchli boshqa ifodani tanlash yoki ifodani soddalashtirish talab qilinadi. Ko'paytuvchilarga ajratish, darajalar qoidalari va ratsional ifodalar bilan ishlash shu yerga kiradi.",
    how: [
      "Avval umumiy ko'paytuvchini qavsdan chiqaring — ko'pincha shundan keyin javob o'zi ko'rinadi.",
      "a² − b² = (a − b)(a + b) va to'liq kvadrat formulalarini darrov taniy oling.",
      "Ishonchingiz komil bo'lmasa, x = 2 kabi son qo'yib, ikkala ifodani solishtiring.",
    ],
  },
  {
    slug: "nonlinear-equations",
    skill: "Nonlinear equations in one variable and systems of equations in two variables",
    title: "Chiziqli bo'lmagan tenglamalar va sistemalar",
    what: "Kvadrat, ratsional, ildizli yoki ko'rsatkichli tenglamalar, hamda chiziqli tenglama bilan chiziqli bo'lmagan tenglamadan iborat sistemalar. Yechimlar soni haqidagi savollar bu yerda ayniqsa ko'p uchraydi.",
    how: [
      "Kvadrat tenglamada diskriminant b² − 4ac ishorasi yechimlar sonini aytadi: musbat — ikkita, nol — bitta, manfiy — haqiqiy yechim yo'q.",
      "Sistemada chiziqli tenglamadan bir noma'lumni ifodalab, ikkinchisiga qo'ying.",
      "Ildizli va ratsional tenglamalarda topilgan ildizni asl tenglamaga qaytarib tekshiring — chet ildizlar chiqadi.",
    ],
  },
  {
    slug: "nonlinear-functions",
    skill: "Nonlinear functions",
    title: "Chiziqli bo'lmagan funksiyalar",
    what: "Parabola, ko'rsatkichli o'sish va kamayish, ratsional funksiyalar va ularning grafiklari. Uchi, nollari, o'sish tezligi yoki funksiya ko'rinishlari orasidagi bog'liqlik so'raladi.",
    how: [
      "Kvadrat funksiyaning uchta yozuvi uchta boshqa narsani darrov beradi: standart — kesishish, ko'paytuvchili — nollar, uch ko'rinishi — uchi.",
      "Uch nuqtasining x koordinatasi — nollarning o'rtasi, yoki −b/(2a).",
      "Ko'rsatkichli modelda asos 1 dan katta bo'lsa o'sish, 0 va 1 orasida bo'lsa kamayish.",
    ],
  },

  // ------------------------------------------- Geometry and Trigonometry
  {
    slug: "area-and-volume",
    skill: "Area and volume",
    title: "Yuza va hajm",
    what: "Tekis shakllarning yuzasi va fazoviy jismlarning hajmi. Ko'pincha shakl bo'laklarga bo'linadi yoki bir o'lcham o'zgarganda hajm qanday o'zgarishi so'raladi.",
    how: [
      "Formulalar imtihonda beriladi — ularni yodlashga emas, qaysi biri kerakligini tanlashga vaqt sarflang.",
      "Chiziqli o'lcham k marta ortsa, yuza k², hajm k³ marta ortadi.",
      "Murakkab shaklni tanish bo'laklarga bo'ling va yuzalarni qo'shing yoki ayiring.",
    ],
  },
  {
    slug: "circles",
    skill: "Circles",
    title: "Aylanalar",
    what: "Aylana tenglamasi, radius va markaz, yoy uzunligi, sektor yuzasi hamda radian o'lchov. Savollar ko'pincha bir nechta bosqichni birlashtiradi: avval tenglamadan markaz va radiusni ajratib olish, keyingina asosiy hisobga o'tish kerak bo'ladi.",
    how: [
      "(x − h)² + (y − k)² = r² — markaz (h, k), radius r. Tenglama yoyilgan bo'lsa, to'liq kvadratga keltiring.",
      "Markaziy burchak yoyga proporsional: burchak/360° = yoy/aylana uzunligi = sektor/yuza.",
      "Radian va gradus almashinuvi: 180° = π radian.",
    ],
  },
  {
    slug: "lines-angles-triangles",
    skill: "Lines, angles, and triangles",
    title: "To'g'ri chiziqlar, burchaklar va uchburchaklar",
    what: "Parallel chiziqlar va kesuvchi hosil qiladigan burchaklar, uchburchak burchaklari yig'indisi, o'xshash va teng uchburchaklar. Ko'p savol chizmadagi bitta munosabatni ko'ra bilishga bog'liq.",
    how: [
      "O'xshash uchburchaklarda mos tomonlar nisbati teng — proporsiya tuzing, burchak hisoblamang.",
      "Uchburchakning tashqi burchagi qo'shni bo'lmagan ikki ichki burchak yig'indisiga teng.",
      "Chizma masshtabda bo'lmasligi mumkin; berilgan sonlarga ishoning, ko'rinishga emas.",
    ],
  },
  {
    slug: "right-triangles-trigonometry",
    skill: "Right triangles and trigonometry",
    title: "To'g'ri burchakli uchburchaklar va trigonometriya",
    what: "Pifagor teoremasi, maxsus uchburchaklar va sinus, kosinus, tangens. Qiyinchilik ko'pincha trigonometriyaning o'zida emas — u o'xshashlik bilan birga kelganida, qaysi uchburchak haqida gap ketayotganini ajratishda.",
    how: [
      "30-60-90 va 45-45-90 nisbatlarini yoddan biling — hisoblashning yarmini tejaydi.",
      "sin, cos, tan ni tomonlarning nisbati sifatida yozing: qarama-qarshi, yondosh, gipotenuza.",
      "sin(x) = cos(90° − x) — burchaklar to'ldiruvchi bo'lgan savollarda shu kalit.",
    ],
  },

  // ------------------------------- Problem-Solving and Data Analysis
  {
    slug: "ratios-rates-proportions",
    skill: "Ratios, rates, proportional relationships, and units",
    title: "Nisbatlar, tezliklar va birliklar",
    what: "Nisbat va proporsiya masalalari, birlik tezliklari va o'lchov birliklarini almashtirish. Sof hisoblash emas — ko'p xato birliklarni chalkashtirishdan chiqadi.",
    how: [
      "Proporsiyani yozishda birliklarni ham yozing va ular qisqarishini tekshiring.",
      "Birlikni almashtirishda kerakli birlik yuqorida qoladigan qilib ko'paytiring.",
      "Javobni savol so'ragan birlikda bering — masala metrda bersa ham, javob kilometrda so'ralishi mumkin.",
    ],
  },
  {
    slug: "percentages",
    skill: "Percentages",
    title: "Foizlar",
    what: "Foizni topish, foizli o'zgarish, ketma-ket ortish va kamayish. Ko'rinishidan oson mavzu, lekin ketma-ket o'zgarishlar va butun sifatida qaysi son olinishi ko'pchilikni adashtiradi.",
    how: [
      "20% ortish — 1.20 ga ko'paytirish; 20% kamayish — 0.80 ga. Ketma-ket bo'lsa ko'paytmani oling.",
      "20% ortib, keyin 20% kamaysa, boshlang'ich qiymat qaytmaydi — 0.96 chiqadi.",
      "\"Nimaning foizi\" degan savolni aniqlang: butun har doim ham birinchi son emas.",
    ],
  },
  {
    slug: "one-variable-data",
    skill: "One-variable data: Distributions and measures of center and spread",
    title: "Bir o'zgaruvchili ma'lumot: markaz va tarqoqlik",
    what: "O'rtacha arifmetik, mediana, moda, oraliq va standart og'ish; gistogramma va nuqtali diagrammalarni o'qish. Ko'pincha hisoblash emas, taqqoslash so'raladi.",
    how: [
      "Chetdagi katta qiymat o'rtachani suradi, medianani deyarli qimirlatmaydi.",
      "Standart og'ishni hisoblamang — qaysi to'plam markazga zichroq yig'ilganini ko'ring.",
      "Jadvaldagi chastotalarni unutmang: har bir qiymat necha marta uchraganini hisobga oling.",
    ],
  },
  {
    slug: "two-variable-data",
    skill: "Two-variable data: Models and scatterplots",
    title: "Ikki o'zgaruvchili ma'lumot: modellar va sochilish diagrammalari",
    what: "Sochilish diagrammasi, unga mos keluvchi chiziqli yoki ko'rsatkichli model va modeldan bashorat qilish. Model koeffitsientining kontekstdagi ma'nosi tez-tez so'raladi.",
    how: [
      "Modelning burchak koeffitsienti — x bir birlikka ortganda y qancha o'zgarishi. Shu jumlani tuzing.",
      "Bashorat qiymati bilan haqiqiy nuqta orasidagi farqni diagrammadan o'qing.",
      "Ma'lumot oralig'idan tashqariga bashorat qilish ishonchli emas — savol shuni tekshirishi mumkin.",
    ],
  },
  {
    slug: "probability",
    skill: "Probability and conditional probability",
    title: "Ehtimollik va shartli ehtimollik",
    what: "Ehtimollikni hisoblash, ko'pincha ikki tomonlama jadval asosida. Shartli ehtimollikda hisob butun to'plamdan emas, jadvalning bitta satri yoki ustunidan olinadi.",
    how: [
      "Avval maxrajni aniqlang: butun jadvalmi, bitta satrmi yoki bitta ustunmi?",
      "\"Ayollar orasida\" degan ibora maxrajni ayollar satriga cheklaydi.",
      "Javob 0 va 1 orasida bo'lishi kerak — chiqmasa, maxraj noto'g'ri.",
    ],
  },
  {
    slug: "margin-of-error",
    skill: "Inference from sample statistics and margin of error",
    title: "Tanlanma statistikasi va xatolik chegarasi",
    what: "Tanlanma natijasidan butun aholi haqida qanday xulosa chiqarish mumkinligi va xatolik chegarasi nimani anglatishi. Savollar odatda hisoblash emas, to'g'ri talqinni tanlash haqida.",
    how: [
      "Xatolik chegarasi oraliq beradi: 45% ± 3% degani 42% dan 48% gacha.",
      "Tanlanma kattalashsa, xatolik chegarasi kichrayadi.",
      "Xulosa faqat tanlanma olingan guruhga tegishli — boshqa aholiga ko'chirib bo'lmaydi.",
    ],
  },
  {
    slug: "statistical-claims",
    skill: "Evaluating statistical claims: Observational studies and experiments",
    title: "Statistik da'volarni baholash",
    what: "Kuzatuv tadqiqoti va eksperiment farqi, hamda tadqiqot natijasidan sabab-oqibat xulosasi chiqarish mumkinmi yoki yo'qmi. Hisoblash yo'q — bu yerda ikkita qat'iy qoidani bilish va ularni matnga to'g'ri qo'llash yetarli.",
    how: [
      "Sabab-oqibat xulosasi faqat tasodifiy taqsimlangan eksperimentdan chiqadi.",
      "Kuzatuv tadqiqoti faqat bog'liqlikni ko'rsatadi, sababni emas.",
      "Xulosani tanlanma olingan guruhdan tashqariga kengaytirish mumkin emas.",
    ],
  },

  // ------------------------------------------------ Information and Ideas
  {
    slug: "central-ideas-and-details",
    skill: "Central Ideas and Details",
    title: "Asosiy g'oya va tafsilotlar",
    what: "Parchaning asosiy fikrini aniqlash yoki matnda aniq aytilgan tafsilotni topish. Javob har doim matnda bor — xotiradan yoki umumiy bilimdan emas.",
    how: [
      "Asosiy g'oya butun parchani qamrashi kerak; faqat bitta jumlaga tegishli variant — tuzoq.",
      "Tafsilot savollarida matndagi aniq joyni toping va variantni shu bilan solishtiring.",
      "\"Har doim\", \"hech qachon\" kabi keskin so'zli variantlar odatda matndan kuchliroq.",
    ],
  },
  {
    slug: "command-of-evidence",
    skill: "Command of Evidence",
    title: "Dalillarni tanlash",
    what: "Berilgan da'vo yoki farazni eng kuchli qo'llab-quvvatlaydigan matn yoki ma'lumotni tanlash. Matnli hamda jadval yoki grafikli ko'rinishlari bor; ikkalasida ham noto'g'ri variantlar rost, lekin da'voga aloqasiz bo'lib chiqadi — tuzoq shunda.",
    how: [
      "Avval da'voni o'z so'zingiz bilan aniq ayting, keyin variantlarga qarang.",
      "Variant rost bo'lishi yetarli emas — u aynan shu da'voni qo'llab-quvvatlashi kerak.",
      "Jadval yoki grafikli savolda ma'lumotni o'qing, keyin qaysi variant undan kelib chiqishini tekshiring.",
    ],
  },
  {
    slug: "inferences",
    skill: "Inferences",
    title: "Xulosa chiqarish",
    what: "Parchani mantiqan yakunlaydigan jumlani tanlash. Yangi ma'lumot qo'shmaydigan, faqat aytilganidan kelib chiqadigan xulosa kerak.",
    how: [
      "Parchaning oxirgi jumlasidan oldingi mantiqiy yo'nalishni aniqlang — qarama-qarshilikmi, natijami?",
      "Matnda asosi yo'q har qanday variantni tashlang, qanchalik mantiqli tuyulmasin.",
      "Bo'sh joydan oldingi bog'lovchi so'z ko'pincha javob yo'nalishini aytadi.",
    ],
  },

  // -------------------------------------------------- Craft and Structure
  {
    slug: "words-in-context",
    skill: "Words in Context",
    title: "Kontekstdagi so'zlar",
    what: "Bo'sh joyga eng mos so'z yoki iborani tanlash, yoki matndagi so'z shu o'rinda qanday ma'noda ishlatilganini aniqlash. Lug'atdagi asosiy ma'no emas, parcha talab qilayotgan ma'no hal qiladi.",
    how: [
      "Variantlarga qaramasdan turib, bo'sh joyga o'zingizning so'zingizni qo'ying, keyin eng yaqinini tanlang.",
      "Ohangga e'tibor bering: parcha maqtayaptimi, tanqid qilyaptimi yoki betarafmi?",
      "Tanish so'zning kamdan-kam uchraydigan ma'nosi ko'pincha to'g'ri javob bo'ladi.",
    ],
  },
  {
    slug: "text-structure-and-purpose",
    skill: "Text Structure and Purpose",
    title: "Matn tuzilishi va maqsadi",
    what: "Parcha nima uchun yozilganini yoki uning bir qismi umumiy tuzilishda qanday vazifa bajarayotganini aniqlash. Savol matn nima deyayotgani haqida emas, u nima qilayotgani haqida.",
    how: [
      "Maqsad savolida fe'lga qarang: tushuntiradimi, taqqoslaydimi, e'tiroz bildiradimi?",
      "Ajratilgan jumlaning vazifasini undan oldingi va keyingi jumlaga qarab aniqlang.",
      "Parchani to'g'ri, lekin maqsadni noto'g'ri aytgan variantlar eng ko'p uchraydigan tuzoq.",
    ],
  },
  {
    slug: "cross-text-connections",
    skill: "Cross-Text Connections",
    title: "Ikki matn o'rtasidagi bog'liqlik",
    what: "Ikkita qisqa parcha beriladi va ikkinchi matn muallifi birinchisiga qanday munosabatda bo'lishi so'raladi. Ikkala matnning nuqtai nazarini alohida tushunish shart.",
    how: [
      "Har bir matnni o'qib bo'lgach, muallifning fikrini bir jumlada o'zingizga ayting.",
      "Ular kelishadimi, qisman kelishadimi yoki qarama-qarshimi — shuni aniqlang.",
      "Javob ikkinchi muallifning fikri bo'lishi kerak, sizniki emas.",
    ],
  },

  // -------------------------------------------------- Expression of Ideas
  {
    slug: "transitions",
    skill: "Transitions",
    title: "Bog'lovchi so'zlar",
    what: "Ikki jumla o'rtasidagi mantiqiy bog'lanishni to'g'ri ifodalaydigan so'z yoki iborani tanlash. Grammatika emas — mantiq savoli.",
    how: [
      "Bog'lovchini yopib, ikki jumla orasidagi munosabatni o'zingiz ayting: qarama-qarshilikmi, natijami, misolmi?",
      "Keyin shu munosabatga mos variantni tanlang. Ikki variant bir xil ma'noda bo'lsa, ikkalasi ham noto'g'ri.",
      "\"However\" qarama-qarshilik, \"therefore\" natija, \"for example\" misol — guruhlab yodlang.",
    ],
  },
  {
    slug: "rhetorical-synthesis",
    skill: "Rhetorical Synthesis",
    title: "Ritorik sintez",
    what: "Talabaning qaydlari ro'yxati beriladi va aniq maqsadga eng mos keladigan jumlani tuzish so'raladi. Maqsad savolda aniq yozilgan bo'ladi.",
    how: [
      "Avval maqsadni o'qing, qaydlarni emas — nima talab qilinayotganini bilib olib o'qish tezroq.",
      "Barcha qaydlarni ishlatish shart emas; faqat maqsadga xizmat qilganini oling.",
      "Grammatik to'g'ri, lekin maqsadni bajarmagan variant — noto'g'ri javob.",
    ],
  },

  // ------------------------------------------ Standard English Conventions
  {
    slug: "boundaries",
    skill: "Boundaries",
    title: "Gap chegaralari va tinish belgilari",
    what: "Nuqta, vergul, nuqtali vergul, ikki nuqta va tire yordamida gap chegaralarini to'g'ri belgilash. Variantlar ko'pincha bir-biridan faqat bitta belgi bilan farq qiladi, shuning uchun har bir belgining qoidasini aniq bilish kerak.",
    how: [
      "Bo'sh joyning ikki tomonini alohida o'qing: ikkalasi ham mustaqil gapmi?",
      "Ikkita mustaqil gapni yolg'iz vergul birlashtira olmaydi — nuqta, nuqtali vergul yoki bog'lovchi kerak.",
      "Ikki nuqtadan oldin har doim to'liq mustaqil gap turishi kerak.",
    ],
  },
  {
    slug: "form-structure-and-sense",
    skill: "Form, Structure, and Sense",
    title: "Shakl, tuzilish va ma'no",
    what: "Fe'l zamoni va shakli, ega bilan kesim mosligi, olmoshlar va aniqlovchilarning o'rni. Qoidalar aniq, shuning uchun bu eng tez o'rganiladigan mavzulardan biri.",
    how: [
      "Egani toping — u ko'pincha kesimdan uzoqda va oraliqdagi iboralar chalg'itish uchun qo'yilgan.",
      "Zamonni parchadagi boshqa fe'llarga qarab tanlang, bitta jumlaga qarab emas.",
      "Vergul bilan boshlangan aniqlovchi ibora undan keyingi so'zga tegishli bo'lishi kerak.",
    ],
  },
];
