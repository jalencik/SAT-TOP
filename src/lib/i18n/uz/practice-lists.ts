// Uzbek lines for this part of the app. See ../GLOSSARY.md.
// The practice chrome (the strips above and below a question, the clock, the
// list of questions), the Question Bank and its filters, Saved and Mistakes.
export const practiceLists: Record<string, string> = {
  // The strip above a question
  Exit: "Chiqish",
  Calculator: "Kalkulyator",
  Reference: "Formulalar",
  "Add a word": "So'z qo'shish",
  "You left the question. Focus mode: {n} interruption.": "Siz savoldan chiqdingiz. Diqqat rejimi: {n} ta uzilish.",
  "You left the question. Focus mode: {n} interruptions.": "Siz savoldan chiqdingiz. Diqqat rejimi: {n} ta uzilish.",
  "Dismiss this notice": "Bu xabarni yopish",
  "Battery, charging": "Batareya, quvvatlanmoqda",
  Battery: "Batareya",

  // The clock
  "Show the time": "Vaqtni ko'rsatish",
  Show: "Ko'rsatish",
  Hide: "Yashirish",
  Paused: "To'xtatilgan",
  "Hide the time, {time}": "Vaqtni yashirish, {time}",
  "Hide the time, {time}, paused": "Vaqtni yashirish, {time}, to'xtatilgan",
  "Resume the timer": "Taymerni davom ettirish",
  "Pause the timer": "Taymerni to'xtatish",
  Resume: "Davom ettirish",
  Pause: "To'xtatish",

  // The row over the question
  "Mark for review": "Keyinroq ko'rish uchun belgilash",
  "Marked for review": "Keyinroq ko'rish uchun belgilangan",
  Mark: "Belgilash",
  Marked: "Belgilangan",
  "Hide the cross-out buttons": "Variantni chizib qo'yish tugmalarini yashirish",
  "Show the cross-out buttons": "Variantni chizib qo'yish tugmalarini ko'rsatish",
  "Report a problem with this question": "Bu savol bo'yicha muammo haqida xabar berish",
  Report: "Xabar berish",

  // The strip under a question
  "Back to the previous question": "Oldingi savolga qaytish",
  "Open the question navigator": "Savollar ro'yxatini ochish",
  Check: "Tekshirish",
  // "Finish" alone is the flag at the top of the mock's mountain ("Marra");
  // the practice button that ends a set looks this line up instead.
  "Finish (end the set)": "Yakunlash",
  Review: "Ko'rib chiqish",

  // The list of questions
  "Go to question": "Savolga o'tish",
  "Close the question navigator": "Savollar ro'yxatini yopish",
  answered: "javob berilgan",
  "not answered": "javob berilmagan",
  "marked for review": "keyinroq ko'rish uchun belgilangan",
  "Not answered": "Javob berilmagan",

  // Chips on a question
  "Missed {count}×": "{count} marta xato",
  "{mode}: {time} for this question": "{mode}: bu savol uchun {time}",
  "left for this question": "bu savolga qolgan vaqt",
  "Time is up for this question. You can still answer it.":
    "Bu savol uchun vaqt tugadi. Unga baribir javob berishingiz mumkin.",
  Timed: "Vaqtli",

  // Before a set ends with blanks
  "1 question is not answered": "1 ta savolga javob berilmagan",
  "{n} questions are not answered": "{n} ta savolga javob berilmagan",
  "If you finish now, it is left out of your result.": "Hozir yakunlasangiz, u natijangizga kirmaydi.",
  "If you finish now, they are left out of your result.": "Hozir yakunlasangiz, ular natijangizga kirmaydi.",
  "Go to question {n}": "{n}-savolga o'tish",
  "Finish anyway": "Baribir yakunlash",

  // The end of a set
  "Set ended": "To'plam yakunlandi",
  "You did not answer anything this time. Come back when you are ready.":
    "Bu safar hech bir savolga javob bermadingiz. Tayyor bo'lganingizda qayting.",
  "1 question answered": "1 ta savolga javob berildi",
  "{n} questions answered": "{n} ta savolga javob berildi",
  "Answer five or more in a set for a fuller picture of where you stand.":
    "Qaysi darajada ekaningizni aniqroq ko'rish uchun bitta to'plamda kamida beshta savolga javob bering.",
  Outstanding: "A'lo natija",
  "This is the level that moves your score.": "Aynan shu daraja ballingizni oshiradi.",
  "Strong set": "Kuchli natija",
  "Fix the few misses below and this becomes automatic.":
    "Quyidagi bir nechta xatoni tuzating, shunda bu odatga aylanadi.",
  "Good work": "Yaxshi ish",
  "The skills below are where your next points are.": "Keyingi ballaringiz quyidagi ko'nikmalarda.",
  "A tough set": "Qiyin to'plam",
  "Low scores on new material are normal. The questions you missed are worth the most to you now.":
    "Yangi mavzuda past natija odatiy hol. Hozir siz uchun eng foydalisi xato qilgan savollaringiz.",
  "Questions you have seen before": "Oldin ko'rgan savollaringiz",
  "No new ones left here": "Bu yerda yangi savol qolmadi",
  "No more match this filter": "Bu filtrga boshqa savol mos kelmaydi",
  "{n} you have not seen left": "Ko'rmagan {n} ta savolingiz qoldi",
  "{n} more match this filter": "Bu filtrga yana {n} ta savol mos keladi",
  "Questions {from} to {to}": "{from}–{to}-savollar",
  "{percent}% correct in {time}, {each} a question": "{time} ichida {percent}% to'g'ri, har bir savolga {each}",
  "You: {n} right": "Siz: {n} ta to'g'ri",
  "Top: all {n} right": "Cho'qqi: barcha {n} tasi to'g'ri",
  "You answered {answered} of the {total} questions in this set.":
    "Bu to'plamdagi {total} ta savoldan {answered} tasiga javob berdingiz.",
  "Where your next points are": "Keyingi ballaringiz shu yerda",
  "{wrong} of {total} missed": "{total} tadan {wrong} tasi xato",
  "No mistakes here": "Bu yerda xato yo'q",
  "Review all your mistakes": "Barcha xatolaringizni ko'rib chiqish",
  "See it in Performance": "Ko'rsatkichlarda ko'rish",
  "Practice this set again": "Bu to'plamni qayta mashq qilish",
  "Starting…": "Boshlanmoqda…",
  "Continue practice": "Mashqni davom ettirish",
  "Saving your results": "Natijalaringiz saqlanmoqda",

  // An open set on the section page
  "Resume question {position} of {total}": "Davom etish: {position}-savol, jami {total} ta",
  "Starting below ends this set": "Quyida yangisini boshlasangiz, bu to'plam yakunlanadi",

  // Past Papers' subject strip
  Subject: "Fan",

  // Saved and Mistakes lists
  "All types": "Barcha turlar",
  Reading: "Reading",
  Writing: "Writing",
  "All skills": "Barcha ko'nikmalar",
  "Filter by": "Filtrlash",
  "Question type": "Savol turi",
  Skill: "Ko'nikma",
  "{shown} of {total} match": "{total} tadan {shown} tasi mos",
  "Nothing here with those filters.": "Bu filtrlar bo'yicha hech narsa topilmadi.",
  "{n} to review": "Ko'rib chiqish uchun {n} ta",
  "1 question": "1 ta savol",
  "{n} questions": "{n} ta savol",
  "Show {n} more ({left} left)": "Yana {n} tasini ko'rsatish ({left} ta qoldi)",

  // The Question Bank
  "Practice by topic": "Mavzular bo'yicha mashq",
  "Counting questions…": "Savollar sanalmoqda…",
  "Pick a section, then the topics you want.": "Bo'limni, so'ng kerakli mavzularni tanlang.",
  "Loading the bank": "Savollar bazasi yuklanmoqda",
  "Loading topics": "Mavzular yuklanmoqda",
  "Loading questions": "Savollar yuklanmoqda",
  "No questions match this filter.": "Bu filtrga mos savol yo'q.",
  "Go back and choose a broader set of topics.": "Orqaga qaytib, kengroq mavzular to'plamini tanlang.",

  // The filters
  "That session is finished - pick filters to start a new one.":
    "Bu mashg'ulot yakunlangan. Yangisini boshlash uchun filtrlarni tanlang.",
  "unanswered question ready to practice": "ta javob berilmagan savol mashq qilishga tayyor",
  "unanswered questions ready to practice": "ta javob berilmagan savol mashq qilishga tayyor",
  "question match your filters": "ta savol filtrlaringizga mos keladi",
  "questions match your filters": "ta savol filtrlaringizga mos keladi",
  "You've answered every question here. Start will let you try them again.":
    "Bu yerdagi barcha savollarga javob bergansiz. Boshlash tugmasi ularni qayta yechish imkonini beradi.",
  Topics: "Mavzular",
  "Recently practiced": "Yaqinda mashq qilingan",
  "Most missed": "Eng ko'p xato qilingan",
  "{n} unanswered": "{n} ta javob berilmagan",
  "1 match": "1 ta mos",
  "{n} matches": "{n} ta mos",
  "1 mistake": "1 ta xato",
  "{n} mistakes": "{n} ta xato",
  Today: "Bugun",
  Yesterday: "Kecha",
  "{n} days ago": "{n} kun oldin",
  "{n}w ago": "{n} hafta oldin",
  "{n}mo ago": "{n} oy oldin",
  "Not started": "Boshlanmagan",
  unanswered: "javob berilmagan",
  match: "ta mos",
  matches: "ta mos",
  "{n}% done": "{n}% bajarildi",
  "Which questions": "Qaysi savollar",
  Difficulty: "Qiyinlik darajasi",
  Status: "Holati",
  "Always right": "Doim to'g'ri",
  "Your set": "To'plamingiz",
  Length: "Hajmi",
  Quick: "Qisqa",
  Standard: "Odatiy",
  Deep: "Chuqur",
  Endless: "Cheksiz",
  "10 questions": "10 ta savol",
  "25 questions": "25 ta savol",
  "50 questions": "50 ta savol",
  "No stopping point": "To'xtash nuqtasi yo'q",
  "A checkpoint, not a limit: you can carry straight on afterwards.":
    "Bu chegara emas, nazorat nuqtasi: keyin bemalol davom etishingiz mumkin.",
  Timing: "Vaqt",
  // "No clock" and "Room to think" are in practice-screen.ts.
  Untimed: "Vaqtsiz",
  "Easy mode": "Oson rejim",
  "Normal mode": "Oddiy rejim",
  "Real SAT pace": "Haqiqiy SAT sur'ati",
  "Hard mode": "Qiyin rejim",
  "Faster than the SAT": "SAT'dan tezroq",
  "Clear all": "Hammasini tozalash",
  "Nothing matches": "Hech narsa mos kelmaydi",
  "{n} match": "{n} ta mos",

  // Saved
  "Loading Saved": "Saqlanganlar yuklanmoqda",
  "Questions you mark while practicing land here.": "Mashq paytida belgilagan savollaringiz shu yerga tushadi.",
  "1 question saved, across 1 topic.": "1 ta mavzu bo'yicha 1 ta savol saqlangan.",
  "1 question saved, across {topics} topics.": "{topics} ta mavzu bo'yicha 1 ta savol saqlangan.",
  "{n} questions saved, across 1 topic.": "1 ta mavzu bo'yicha {n} ta savol saqlangan.",
  "{n} questions saved, across {topics} topics.": "{topics} ta mavzu bo'yicha {n} ta savol saqlangan.",
  "Practice 50 of {n}": "{n} tadan 50 tasini mashq qilish",
  "Practice them all ({n})": "Hammasini mashq qilish ({n})",
  "Nothing saved yet": "Hozircha saqlangan savol yo'q",
  "Tap Mark on any question while you practice, and you will find it here again.":
    "Mashq paytida istalgan savolda Belgilash tugmasini bosing, shunda uni shu yerdan qayta topasiz.",
  "Open the Question Bank": "Savollar bazasini ochish",

  // Mistakes
  "Loading Mistakes": "Xatolar yuklanmoqda",
  "Questions you answer incorrectly land here, grouped by topic.":
    "Noto'g'ri javob bergan savollaringiz mavzular bo'yicha shu yerga tushadi.",
  "Grouped by topic, so you know exactly where to focus next.":
    "Mavzular bo'yicha guruhlangan, shunda keyin nimaga e'tibor berishni aniq bilasiz.",
  "Nothing to review right now": "Hozircha ko'rib chiqadigan narsa yo'q",
  "Every question you get wrong lands here by itself, so you can come back and turn it into a strength.":
    "Xato qilgan har bir savolingiz o'zi shu yerga tushadi, shunda qaytib, uni kuchli tomoningizga aylantira olasiz.",
  "Start practicing": "Mashqni boshlash",
  "Your biggest opportunity right now:": "Hozirgi eng katta imkoniyatingiz:",
  "1 question to review.": "ko'rib chiqish uchun 1 ta savol.",
  "{n} questions to review.": "ko'rib chiqish uchun {n} ta savol.",

  // Practice from Saved or Mistakes
  "Nothing to practice here yet.": "Hozircha bu yerda mashq qilish uchun savol yo'q.",
  "Your Saved list is empty.": "Saqlanganlar ro'yxatingiz bo'sh.",
  "Your Mistakes list is empty.": "Xatolar ro'yxatingiz bo'sh.",
  "Calc": "Kalk.",
  "Word": "So'z",
  "Cross out": "Chizish",
  "Practice 50 of these {n}": "Shu {n} tadan 50 tasini mashq qilish",
  "Practice these {n}": "Shu {n} tasini mashq qilish",
  "Preparing your set": "To'plamingiz tayyorlanmoqda",
  "Your answers": "Javoblaringiz",
  "Question {n}, correct, {skill}": "{n}-savol, to'g'ri, {skill}",
  "Question {n}, incorrect, {skill}": "{n}-savol, noto'g'ri, {skill}",
};
