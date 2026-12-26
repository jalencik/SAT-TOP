// Uzbek lines for this part of the app. See ../GLOSSARY.md.
// The practice chrome (the strips above and below a question, the clock, the
// list of questions), the Question Bank and its filters, Saved and Mistakes.
export const practiceLists: Record<string, string> = {
  // The strip above a question
  Exit: "Chiqish",
  "You left the question. Focus mode: {n} interruption.": "Oynadan chiqdingiz. Fokus rejimi: jami {n} marta.",
  "You left the question. Focus mode: {n} interruptions.": "Oynadan chiqdingiz. Fokus rejimi: jami {n} marta.",
  "Dismiss this notice": "Xabarni yopish",
  "Battery, charging": "Batareya, zaryadlanmoqda",
  Battery: "Batareya",

  // The clock
  "Show the time": "Vaqtni ko'rsatish",
  Paused: "Pauza",
  "Hide the time, {time}": "Vaqtni yashirish, {time}",
  "Hide the time, {time}, paused": "Vaqtni yashirish, {time}, pauza",
  "Resume the timer": "Taymerni davom ettirish",
  "Pause the timer": "Taymerni to'xtatish",
  Pause: "Pauza",

  // The row over the question
  "Mark for review": "Keyin ko'rish uchun belgilash",
  "Marked for review": "Belgilangan",
  Mark: "Belgilash",
  Marked: "Belgilangan",
  "Report a problem with this question": "Savol bo'yicha muammo haqida yozish",

  // The strip under a question
  "Back to the previous question": "Oldingi savolga qaytish",
  // "Finish" alone is the flag at the top of the mock's mountain (see mock.ts);
  // the practice button that ends a set looks this line up instead.
  "Finish (end the set)": "Tugatish",

  // The list of questions
  "Go to question": "Savolga o'tish",
  "Close the question navigator": "Savollar ro'yxatini yopish",
  "not answered": "javobsiz",
  "marked for review": "belgilangan",
  "Not answered": "Javobsiz",

  // Chips on a question
  "Missed {count}×": "{count} marta xato",
  "{mode}: {time} for this question": "{mode}: bu savolga {time}",
  "left for this question": "bu savolga qoldi",
  "Time is up for this question. You can still answer it.":
    "Bu savolga vaqt tugadi, lekin baribir javob berishingiz mumkin.",

  // Before a set ends with blanks
  "1 question is not answered": "1 ta savol javobsiz qoldi",
  "{n} questions are not answered": "{n} ta savol javobsiz qoldi",
  "If you finish now, it is left out of your result.": "Hozir tugatsangiz, u natijaga kirmaydi.",
  "If you finish now, they are left out of your result.": "Hozir tugatsangiz, ular natijaga kirmaydi.",
  "Finish anyway": "Baribir tugatish",

  // The end of a set
  "Set ended": "Mashq tugadi",
  "You did not answer anything this time. Come back when you are ready.":
    "Bu safar hech qaysi savolga javob bermadingiz. Tayyor bo'lsangiz, qaytib keling.",
  "1 question answered": "1 ta savolga javob berdingiz",
  "{n} questions answered": "{n} ta savolga javob berdingiz",
  "Answer five or more in a set for a fuller picture of where you stand.":
    "Darajangizni aniqroq bilish uchun kamida 5 ta savol ishlang.",
  Outstanding: "Ajoyib natija",
  "This is the level that moves your score.": "Shunday davom eting, ballingiz albatta o'sadi.",
  "Strong set": "Yaxshi natija",
  "Fix the few misses below and this becomes automatic.":
    "Pastdagi xatolarni ko'rib chiqing, keyingi safar bular oson bo'ladi.",
  "Good work": "Yomon emas",
  "The skills below are where your next points are.": "Pastdagi mavzularni ishlasangiz, ballingiz oshadi.",
  "A tough set": "Bu safar qiyin bo'ldi",
  "Low scores on new material are normal. The questions you missed are worth the most to you now.":
    "Yangi mavzuda bu normal holat. Endi xato qilgan savollaringizni ko'rib chiqing, eng foydalisi shu.",
  "Questions you have seen before": "Avval ko'rgan savollaringiz",
  "No new ones left here": "Yangi savol qolmadi",
  "No more match this filter": "Bu filtrga boshqa savol yo'q",
  "{n} you have not seen left": "Yana {n} ta yangi savol bor",
  "{n} more match this filter": "Bu filtrga yana {n} ta savol mos",
  "{percent}% correct in {time}, {each} a question": "{percent}% to'g'ri, {time}, har savolga {each}",
  "You: {n} right": "Siz: {n} ta to'g'ri",
  "Top: all {n} right": "Hammasi to'g'ri: {n}/{n}",
  "You answered {answered} of the {total} questions in this set.":
    "{total} ta savoldan {answered} tasiga javob berdingiz.",
  "Where your next points are": "Xato qilgan mavzularingiz",
  "{wrong} of {total} missed": "{wrong}/{total} xato",
  "No mistakes here": "Xato yo'q",
  "Review all your mistakes": "Hamma xatolarni ko'rish",
  "See it in Performance": "Statistikada ko'rish",
  "Practice this set again": "Shu savollarni qayta ishlash",
  "Continue practice": "Mashqni davom ettirish",

  // An open set on the section page
  "Resume question {position} of {total}": "{position}/{total}-savoldan davom etish",
  "Starting below ends this set": "Yangisini boshlasangiz, bu mashq tugaydi",

  // Past Papers' subject strip
  Subject: "Fan",

  // Saved and Mistakes lists
  "All skills": "Hamma mavzular",
  "Filter by": "Filtr",
  "Question type": "Savol turi",
  "{shown} of {total} match": "Mos: {shown}/{total}",
  "{n} to review": "{n} ta savolni ko'rib chiqing",
  "1 question": "1 ta savol",
  "Show {n} more ({left} left)": "Yana {n} ta ko'rsatish ({left} ta qoldi)",

  // The Question Bank
  "Practice by topic": "Mavzular bo'yicha mashq",
  "Counting questions…": "Savollar sanalmoqda…",
  "Pick a section, then the topics you want.": "Bo'limni, keyin kerakli mavzularni tanlang.",
  "Loading the bank": "Savollar banki yuklanmoqda",
  "Loading topics": "Mavzular yuklanmoqda",
  "No questions match this filter.": "Bu filtrga mos savol yo'q.",
  "Go back and choose a broader set of topics.": "Orqaga qaytib, ko'proq mavzu tanlang.",

  // The filters
  "That session is finished - pick filters to start a new one.":
    "Bu mashq tugagan. Yangisini boshlash uchun filtrlarni tanlang.",
  "unanswered question ready to practice": "ta savol hali ishlanmagan",
  "unanswered questions ready to practice": "ta savol hali ishlanmagan",
  "question match your filters": "ta savol filtrga mos",
  "questions match your filters": "ta savol filtrga mos",
  "You've answered every question here. Start will let you try them again.":
    "Bu yerdagi hamma savolni ishlagansiz. Boshlash tugmasini bossangiz, ularni qayta ishlaysiz.",
  Topics: "Mavzular",
  "Recently practiced": "Yaqinda ishlanganlar",
  "Most missed": "Ko'p xato qilinganlar",
  "{n} unanswered": "{n} ta javobsiz",
  "1 match": "1 ta mos",
  "{n} matches": "{n} ta mos",
  "1 mistake": "1 ta xato",
  "{n} mistakes": "{n} ta xato",
  Yesterday: "Kecha",
  "{n} days ago": "{n} kun oldin",
  "{n}w ago": "{n} hafta oldin",
  "{n}mo ago": "{n} oy oldin",
  unanswered: "javobsiz",
  match: "ta mos",
  matches: "ta mos",
  "{n}% done": "{n}% ishlangan",
  "Which questions": "Qaysi savollar",
  Status: "Holati",
  "Always right": "Doim to'g'ri",
  "Your set": "Mashq sozlamalari",
  Length: "Savollar soni",
  Quick: "Qisqa",
  Standard: "O'rtacha",
  Deep: "Uzun",
  Endless: "Cheksiz",
  "10 questions": "10 ta savol",
  "25 questions": "25 ta savol",
  "50 questions": "50 ta savol",
  "No stopping point": "To'xtamasdan davom etadi",
  "A checkpoint, not a limit: you can carry straight on afterwards.":
    "Bu chegara emas: tugagach, xohlasangiz davom etaverasiz.",
  Timing: "Vaqt",
  // "No clock" and "Room to think" are in practice-screen.ts.
  "Clear all": "Tozalash",
  "Nothing matches": "Mos savol yo'q",
  "{n} match": "{n} ta mos",

  // Saved
  "Loading Saved": "Saqlanganlar yuklanmoqda",
  "Questions you mark while practicing land here.": "Mashqda belgilagan savollaringiz shu yerda saqlanadi.",
  "1 question saved, across 1 topic.": "1 ta mavzudan 1 ta savol saqlangan.",
  "1 question saved, across {topics} topics.": "{topics} ta mavzudan 1 ta savol saqlangan.",
  "{n} questions saved, across 1 topic.": "1 ta mavzudan {n} ta savol saqlangan.",
  "{n} questions saved, across {topics} topics.": "{topics} ta mavzudan {n} ta savol saqlangan.",
  "Practice 50 of {n}": "{n} tadan 50 tasini ishlash",
  "Practice them all ({n})": "Hammasini ishlash ({n})",
  "Nothing saved yet": "Hozircha saqlangan savol yo'q",
  "Tap Mark on any question while you practice, and you will find it here again.":
    "Mashq paytida savoldagi Belgilash tugmasini bosing, savol shu yerda paydo bo'ladi.",
  "Open the Question Bank": "Savollar bankini ochish",

  // Mistakes
  "Loading Mistakes": "Xatolar yuklanmoqda",
  "Questions you answer incorrectly land here, grouped by topic.":
    "Xato javob bergan savollaringiz shu yerda, mavzular bo'yicha.",
  "Grouped by topic, so you know exactly where to focus next.":
    "Mavzular bo'yicha ajratilgan, nimani takrorlash kerakligi darhol ko'rinadi.",
  "Nothing to review right now": "Hozircha xato yo'q",
  "Every question you get wrong lands here by itself, so you can come back and turn it into a strength.":
    "Xato qilgan har bir savolingiz o'zi shu yerga tushadi. Keyin qaytib, ularni qayta ishlab olasiz.",
  "Your biggest opportunity right now:": "Eng ko'p xato shu bo'limda:",
  "1 question to review.": "1 ta savolni ko'rib chiqing.",
  "{n} questions to review.": "{n} ta savolni ko'rib chiqing.",

  // Practice from Saved or Mistakes
  "Nothing to practice here yet.": "Hozircha bu yerda savol yo'q.",
  "Your Saved list is empty.": "Saqlanganlar bo'sh.",
  "Your Mistakes list is empty.": "Xatolar bo'sh.",
  "Calc": "Kalk.",
  "Cross out": "Chizish",
  "Practice 50 of these {n}": "Shu {n} tadan 50 tasini ishlash",
  "Practice these {n}": "Shu {n} tasini ishlash",
  "Preparing your set": "Savollar tayyorlanmoqda",
  "Your answers": "Javoblaringiz",
  "Question {n}, correct, {skill}": "{n}-savol, to'g'ri, {skill}",
  "Question {n}, incorrect, {skill}": "{n}-savol, xato, {skill}",
};
