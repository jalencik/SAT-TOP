// Uzbek lines for this part of the app. See ../GLOSSARY.md.
// Mock exams: the list, the exam screen, results and score details.
export const mock: Record<string, string> = {
  // Break before Math
  "Break over": "Tanaffus tugadi",
  Break: "Tanaffus",
  "Start Math when you are ready.": "Tayyor bo'lsangiz, Math bo'limini boshlang.",
  "Reading and Writing is done. Rest before Math, as you would on test day.":
    "Reading and Writing tugadi. Haqiqiy SAT'dagidek, Math oldidan dam oling.",
  "Stand up, stretch and look away from the screen.": "O'rningizdan turib, bir kerishib oling, ko'zingizni ekrandan uzing.",
  "Drink some water.": "Suv ichib oling.",
  "Keep this page open. Math waits until you press Start.":
    "Sahifani yopmang. Tugmani bosmaguningizcha Math boshlanmaydi.",

  // What to practice next
  "Practice these next": "Endi shularni mashq qiling",
  "They cost you the most questions. Each one opens a set of {n}.":
    "Eng ko'p xato shu mavzularda. Har biri {n} ta savollik mashqni ochadi.",
  "{missed} of {total} missed": "{missed}/{total} xato",

  // Results
  "Needs work": "Bo'sh",
  "Below average": "O'rtadan past",
  Good: "Yaxshi",
  Strong: "A'lo",
  "Your two sections": "Bo'limlar bo'yicha",
  "Your modules": "Modullar bo'yicha",
  "{n} of {total}": "{n}/{total}",
  "{section}, Module {n}": "{section}, Module {n}",
  "Time ran out": "Vaqt tugadi",
  "Ended by focus mode, scores 0": "Fokus rejimi to'xtatdi: 0 ball",
  "As on the real exam, Module 2 follows from how Module 1 went. Two attempts can have different questions, so compare the scores, not the counts.":
    "Haqiqiy SAT'dagidek, Module 2 savollari Module 1 natijasiga qarab tanlanadi. Har urinishda savollar boshqacha bo'lishi mumkin, shuning uchun to'g'ri javoblar sonini emas, ballni solishtiring.",
  "As on the real exam, Module 2 follows from how Module 1 went. Two attempts can have different questions, so compare the counts with care.":
    "Haqiqiy SAT'dagidek, Module 2 savollari Module 1 natijasiga qarab tanlanadi. Har urinishda savollar boshqacha bo'lishi mumkin, shuning uchun to'g'ri javoblar sonini solishtirishda ehtiyot bo'ling.",
  "This attempt is saved in Performance, with every question, your answer and College Board's explanation.":
    "Bu urinish Statistika bo'limida saqlandi: har bir savol, javobingiz va College Board izohi bilan.",
  "How the score is estimated": "Ball qanday hisoblanadi",
  "Your answers show, question by question, what level you are at, so a harder Module 2 counts for more than an easier one. That level is then read off an official College Board score table. College Board has never published the digital SAT's own formula, so take this as a guide and not as an official score.":
    "Darajangiz har bir savoldagi javobingizga qarab aniqlanadi, shuning uchun qiyin Module 2 osonidan ko'proq ball beradi. Keyin bu daraja College Board'ning rasmiy ball jadvali bo'yicha ballga aylantiriladi. College Board Digital SAT formulasini hech qachon e'lon qilmagan, shuning uchun bu rasmiy ball emas, taxminiy ball.",
  "Your section scores can be off by a little: Reading & Writing is between {rwLow} and {rwHigh}, and Math between {mathLow} and {mathHigh}.":
    "Bo'lim ballari biroz farq qilishi mumkin: Reading & Writing {rwLow}–{rwHigh}, Math esa {mathLow}–{mathHigh} oralig'ida.",
  "{n} of the {total} questions here already have their difficulty measured from real students. The more students practice, the sharper this gets.":
    "Bu yerdagi {total} ta savoldan {n} tasining qiyinligi haqiqiy o'quvchilar javoblaridan aniqlangan. O'quvchilar qancha ko'p ishlasa, ball shuncha aniq bo'ladi.",

  // Score details tables
  Omitted: "Javobsiz",
  "No incorrect answers on this attempt.": "Bu urinishda xato yo'q.",
  "You answered every question you reached.": "Yetib borgan hamma savolingizga javob bergansiz.",
  "There are no questions to show for this attempt.": "Bu urinishda savol yo'q.",
  "0 of {total}, ended by focus mode": "0/{total}, fokus rejimi to'xtatdi",
  "{correct} of {total} correct, time ran out": "{correct}/{total} to'g'ri, vaqt tugadi",
  Question: "Savol",
  Actions: "Ko'rib chiqish",
  "Hidden for now": "Hozircha yashirin",
  "Review question {n}": "{n}-savolni ko'rish",

  // Mocks list
  "Full-length Digital SATs in four timed modules. Module 2 of each section adapts to how you did on Module 1. You choose when each module starts, so you can rest in between, but a clock that is running does not pause.":
    "To'liq Digital SAT: vaqtli to'rtta modul. Har bo'limning Module 2 savollari Module 1 natijangizga qarab tanlanadi. Har modulni qachon boshlashni o'zingiz hal qilasiz, oraliqda dam olsangiz bo'ladi. Lekin boshlangan taymer to'xtamaydi.",
  "No mocks have been published yet.": "Hozircha mock testlar yo'q.",
  "Start over": "Boshidan boshlash",
  "Take again": "Qayta ishlash",
  "Start exam": "Testni boshlash",
  "Ended early by focus mode": "Fokus rejimi to'xtatgan",
  "In progress, module {n} of 4": "Davom etmoqda: {n}/4-modul",
  "Start the mock": "Hali ishlanmagan",
  "Completed {date}": "{date} kuni tugatilgan",
  "View results": "Natijalarni ko'rish",
  "View last result": "Oxirgi natija",
  "98 questions, 2 hr 14 min": "98 ta savol, 2 soat 14 daqiqa",
  "Last score, {date}": "Oxirgi ball, {date}",
  "Last score": "Oxirgi ball",
  "Resuming…": "Ochilmoqda…",
  "Loading mock exams": "Mock testlar yuklanmoqda",

  // Score details
  "Mock exam": "Mock test",
  "Loading your mock": "Mock test yuklanmoqda",
  "Loading question": "Savol yuklanmoqda",
  "Loading score details": "Batafsil natija yuklanmoqda",
  "Score details": "Batafsil natija",
  "Back to results": "Natijalarga qaytish",
  "{title}, finished {date}": "{title}, {date} kuni tugatilgan",
  "This attempt ended early under the focus-mode rule. The answers that reached us are below; the module it ended on is not counted in your score.":
    "Bu urinishni fokus rejimi erta to'xtatdi. Yetib kelgan javoblar quyida. To'xtagan modul ballga qo'shilmaydi.",
  "This attempt ended before all four modules were sat. Every answer that reached us is below.":
    "Bu urinish to'rtta modul tugamasdan to'xtagan. Yetib kelgan hamma javoblar quyida.",
  "One module was ended by focus mode and scores zero. Your answers in it are below, graded, so you can still learn from them.":
    "Bitta modulni fokus rejimi to'xtatdi, u 0 ball oladi. Undagi javoblaringiz tekshirilgan holda quyida turibdi, xatolardan o'rganishingiz mumkin.",
  "{n} modules were ended by focus mode and score zero. Your answers in them are below, graded, so you can still learn from them.":
    "{n} ta modulni fokus rejimi to'xtatdi, ular 0 ball oladi. Ulardagi javoblaringiz tekshirilgan holda quyida turibdi, xatolardan o'rganishingiz mumkin.",
  "One question here is also on the mock you are sitting right now, so its answer is hidden until that attempt ends.":
    "Bitta savol hozir ishlayotgan mock testingizda ham bor, shuning uchun u tugaguncha javobi yashirin.",
  "{n} questions here are also on the mock you are sitting right now, so their answers are hidden until that attempt ends.":
    "{n} ta savol hozir ishlayotgan mock testingizda ham bor, shuning uchun u tugaguncha javoblari yashirin.",
  "estimated score": "taxminiy ball",
  "to review": "savolni ko'rib chiqing",
  "All my mocks in Performance": "Statistikada hamma mock testlarim",
  "Back to mocks": "Mock testlarga qaytish",
  "Knowledge and skills": "Mavzular bo'yicha",
  "How you did in each content area the SAT measures, on this attempt.":
    "Bu urinishda SAT'ning har bir yo'nalishi bo'yicha natijangiz.",

  // One reviewed question
  "Review question": "Savolni ko'rish",
  "All questions": "Hamma savollar",
  incorrect: "xato",
  omitted: "javobsiz",
  "{section} · Module {n}": "{section} · Module {n}",
  ", question {n}": ", {n}-savol",
  "Your answer:": "Javobingiz:",
  "Correct answer:": "To'g'ri javob:",
  none: "yo'q",
  "This question is also on the mock you are sitting right now, so its answer and explanation are hidden until that attempt ends.":
    "Bu savol hozir ishlayotgan mock testingizda ham bor, shuning uchun u tugaguncha javobi va izohi yashirin.",
  "Source: SAT TOP, {book}.": "Manba: SAT TOP, {book}.",
  "Question ID {id}. Source: College Board.": "Savol ID: {id}. Manba: College Board.",
  "Question navigation": "Savollar ro'yxati",
  "Incorrect.": "Xato.",
  "You chose {yours}, the answer is {answer}.": "Siz tanlagan javob: {yours}. To'g'ri javob: {answer}.",
  "Left blank.": "Javob berilmagan.",
  "The answer is {answer}.": "To'g'ri javob: {answer}.",
  "Not counted: this module ended early.": "Hisobga olinmaydi: bu modul erta to'xtagan.",

  // The exam screen
  "R&W": "R&W",
  "{section} Module {n}": "{section} Module {n}",
  "This module": "Bu modul",
  "Module ended - focus mode": "Modul to'xtatildi: fokus rejimi",
  "We detected three separate interruptions - leaving the exam window, switching tabs, or exiting fullscreen - so {module} was ended the moment the third one happened. It scores zero.":
    "Siz uch marta oynadan chiqdingiz (test oynasidan chiqish, boshqa tabga o'tish yoki to'liq ekrandan chiqish). Shuning uchun {module} uchinchi marta chiqqaningizda darhol to'xtatildi. U 0 ball oladi.",
  "The answers that reached us are kept, and you can go through them in your review.":
    "Yetib kelgan javoblaringiz saqlanadi, ularni keyin ko'rib chiqishingiz mumkin.",
  "That was the last module.": "Bu oxirgi modul edi.",
  "The rest of your exam carries on as normal.": "Testning qolgan qismi odatdagidek davom etadi.",
  "Could not reach the server. Check your connection and try again.":
    "Xatolik yuz berdi. Internetni tekshirib, qayta urinib ko'ring.",
  "One moment…": "Biroz kuting…",
  "See your results": "Natijalarni ko'rish",
  "Continue to the next module": "Keyingi modulga o'tish",
  "Submitting your answers": "Javoblar yuborilmoqda",
  "This can take a moment on a slow connection. Do not close this window.":
    "Internet sekin bo'lsa, biroz vaqt ketishi mumkin. Oynani yopmang.",
  "Attempt ended early": "Test erta to'xtatildi",
  "Exam complete": "Test tugadi",
  "{title} stopped before the end. Your answers were saved.":
    "{title} oxirigacha ishlanmadi. Javoblaringiz saqlandi.",
  "You finished {title}. Time ran out on the final module.":
    "Siz {title} testini tugatdingiz. Oxirgi modulda vaqt tugab qoldi.",
  "You finished {title}.": "Siz {title} testini tugatdingiz.",
  "Estimated score": "Taxminiy ball",
  "Estimated score, between {low} and {high}": "Taxminiy ball: {low}–{high}",
  "questions correct": "to'g'ri javob",
  Finish: "Oxiri",
  "This attempt ended early on academic integrity. The module it ended on scores zero; the modules you finished are scored as normal.":
    "Bu urinish akademik halollik qoidasi bo'yicha to'xtatildi. To'xtagan modul 0 ball oladi, tugatgan modullaringiz odatdagidek hisoblanadi.",
  "One module was ended by focus mode and scores zero. Every other module is scored as normal.":
    "Bitta modulni fokus rejimi to'xtatdi, u 0 ball oladi. Qolgan modullar odatdagidek hisoblanadi.",
  "{n} modules were ended by focus mode and score zero. Every other module is scored as normal.":
    "{n} ta modulni fokus rejimi to'xtatdi, ular 0 ball oladi. Qolgan modullar odatdagidek hisoblanadi.",
  "Review your answers": "Javoblarni ko'rib chiqish",
  "This mock is being updated": "Bu mock test yangilanmoqda",
  "{title} was taken down for changes while you were between modules, so the next module can't start yet.":
    "Siz modullar orasida turganingizda {title} tuzatish uchun vaqtincha olib qo'yildi. Shuning uchun keyingi modul hozircha boshlanmaydi.",
  "Nothing is lost. Every module you have already finished is saved and scored, and this attempt carries on from here as soon as the mock is back.":
    "Hech narsa yo'qolmaydi. Tugatgan modullaringiz saqlangan va baholangan. Mock test qaytishi bilan shu joydan davom etasiz.",
  "Module {n} of 4": "Module {n}/4",
  "{n} questions · {minutes} minutes": "{n} ta savol · {minutes} daqiqa",
  "Your last module was ended by focus mode and scores zero. This one starts fresh, with no interruptions counted.":
    "Oldingi modulni fokus rejimi to'xtatdi, u 0 ball oladi. Bu modul yangidan boshlanadi, oynadan chiqishlar noldan sanaladi.",
  "The clock starts when you press Start and does not pause. Take your break before you press it.":
    "Taymer modulni boshlaganingizda ishga tushadi va to'xtamaydi. Dam olmoqchi bo'lsangiz, undan oldin oling.",
  "Focus mode is mandatory for this module. Leaving the exam window - another tab, another app, or exiting fullscreen - counts as an interruption, and three of them end this module at a score of zero; the rest of the exam carries on. A quick interruption is fine: if you are back within a few seconds, nothing is counted.":
    "Bu modulda fokus rejimi majburiy. Test oynasidan chiqsangiz (boshqa tab, boshqa ilova yoki to'liq ekrandan chiqish), bu hisoblanadi. Uch marta chiqsangiz, modul 0 ball bilan to'xtatiladi, testning qolgan qismi esa davom etadi. Bir necha soniyada qaytsangiz, hech narsa hisoblanmaydi.",
  "Could not start the module. Check your connection and press Start again - if the clock has already started, this will pick it up where it is.":
    "Modul boshlanmadi. Internetni tekshirib, tugmani qayta bosing. Taymer allaqachon ishga tushgan bo'lsa, qolgan joyidan davom etadi.",
  "Leave for now": "Hozircha chiqish",
  "Start Math": "Math'ni boshlash",
  "Start module": "Modulni boshlash",
  "Check your work": "Javoblaringizni tekshiring",
  "Close the highlight notice": "Belgilash haqidagi xabarni yopish",
  "1 answer has not reached us yet. It is safe on this phone.":
    "1 ta javob hali yuborilmadi. U shu telefonda saqlangan.",
  "{n} answers have not reached us yet. They are safe on this phone.":
    "{n} ta javob hali yuborilmadi. Ular shu telefonda saqlangan.",
  "Check your connection and press Submit module again.":
    "Internetni tekshirib, Modulni topshirish tugmasini qayta bosing.",
  "Couldn't submit.": "Topshirilmadi.",
  "Couldn't submit. Your answers are saved. Check your connection and press Submit module again.":
    "Topshirilmadi. Javoblaringiz saqlangan. Internetni tekshirib, Modulni topshirish tugmasini qayta bosing.",
  "Back to questions": "Savollarga qaytish",
  "Submitting…": "Topshirilmoqda…",
  "Submit module": "Modulni topshirish",
  "Review and submit": "Tekshirib topshirish",
  "Saving your answers…": "Javoblar saqlanmoqda…",
  "Leaving…": "Chiqilmoqda…",
  "Continue later?": "Keyinroq davom etasizmi?",
  "Close the mock?": "Mock testni yopasizmi?",
  "It is sent only if you open this exam again on this phone before the module's time runs out.":
    "U faqat modul vaqti tugamasdan testni shu telefonda qayta ochsangiz yuboriladi.",
  "They are sent only if you open this exam again on this phone before the module's time runs out.":
    "Ular faqat modul vaqti tugamasdan testni shu telefonda qayta ochsangiz yuboriladi.",
  "Your last answers are still being sent. Leave sends them first.":
    "Oxirgi javoblar hali yuborilmoqda. Chiqishdan oldin ular yuboriladi.",
  "Your answers are saved.": "Javoblaringiz saqlangan.",
  "This attempt stays open - it will say Resume on the mock list and reopen on your first unanswered question.":
    "Test ochiq qoladi: ro'yxatda Davom etish tugmasi chiqadi va test birinchi javobsiz savoldan ochiladi.",
  "This module's clock keeps running while you are away. It does not pause. If it runs out before you come back, the module is closed and scored as it stands.":
    "Siz yo'qligingizda ham taymer ishlayveradi, to'xtamaydi. Qaytguningizcha vaqt tugasa, modul yopiladi va shu holicha baholanadi.",
  "Leave anyway": "Baribir chiqish",
  "Leave and continue later": "Chiqib, keyin davom etish",
  "Stay in the exam": "Testda qolish",
  "You left full screen.": "Siz to'liq ekrandan chiqdingiz.",
  "Go back within a few seconds and nothing is counted. Your answers are as you left them, and the clock keeps running.":
    "Bir necha soniyada qaytsangiz, hech narsa hisoblanmaydi. Javoblaringiz joyida, taymer esa ishlayapti.",
  "Go back to full screen": "To'liq ekranga qaytish",
  "Please stay focused until your time ends.": "Iltimos, vaqt tugaguncha testdan chiqmang.",
  "You left the exam. This is warning {n} of 2 - one more interruption ends this module immediately, and it will score zero.":
    "Siz testdan chiqdingiz. Ogohlantirish: {n}/2. Yana bir marta chiqsangiz, modul darhol to'xtaydi va 0 ball oladi.",
  "The last five minutes of this module have started.": "Modul tugashiga 5 daqiqa qoldi.",
  "{time} remaining": "{time} qoldi",
  "Hide the timer, {time} remaining": "Taymerni yashirish, {time} qoldi",
  "Time is up. This module has not reached us yet, and we keep trying. Stay on this page.":
    "Vaqt tugadi. Modul hali yuborilmadi, qayta urinyapmiz. Sahifadan chiqmang.",
  "An answer reached us after this module had closed, so it was not counted.":
    "Bitta javob modul yopilgandan keyin keldi, shuning uchun hisoblanmadi.",
  "Still saving 1 answer. You can keep working.": "1 ta javob saqlanmoqda. Ishlashda davom etavering.",
  "Still saving {n} answers. You can keep working.": "{n} ta javob saqlanmoqda. Ishlashda davom etavering.",
  "Offline. 1 answer saved on this device and will be sent when you reconnect.":
    "Internet yo'q. 1 ta javob shu qurilmada saqlandi, internet qaytganda yuboriladi.",
  "Offline. {n} answers saved on this device and will be sent when you reconnect.":
    "Internet yo'q. {n} ta javob shu qurilmada saqlandi, internet qaytganda yuboriladi.",
  "{n} of {total} answered": "{n}/{total} javob berilgan",
  "{n} left blank": "{n} ta javobsiz",
  "{n} marked for review": "{n} ta belgilangan",
  "Submitting ends this module. You cannot come back to it.":
    "Topshirgandan keyin bu modulga qaytib bo'lmaydi.",
  "Opening your mock": "Mock test ochilmoqda",
};
