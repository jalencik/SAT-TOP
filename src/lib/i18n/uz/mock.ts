// Uzbek lines for this part of the app. See ../GLOSSARY.md.
// Mock exams: the list, the exam screen, results and score details.
export const mock: Record<string, string> = {
  // Break before Math
  "Break over": "Tanaffus tugadi",
  Break: "Tanaffus",
  "Start Math when you are ready.": "Tayyor bo'lganingizda Math bo'limini boshlang.",
  "Reading and Writing is done. Rest before Math, as you would on test day.":
    "Reading and Writing yakunlandi. Imtihon kunidagidek, Math oldidan dam oling.",
  "Stand up, stretch and look away from the screen.": "O'rningizdan turib, bir oz kerishing va ekrandan ko'z uzing.",
  "Drink some water.": "Bir oz suv iching.",
  "Keep this page open. Math waits until you press Start.":
    "Bu sahifani yopmang. Math siz boshlamaguningizcha kutib turadi.",

  // What to practice next
  "Practice these next": "Keyingi navbatda shularni mashq qiling",
  "They cost you the most questions. Each one opens a set of {n}.":
    "Eng ko'p savolni shu ko'nikmalarda yo'qotdingiz. Har biri {n} ta savoldan iborat to'plamni ochadi.",
  "{missed} of {total} missed": "{total} tadan {missed} tasi xato",

  // Results
  "Needs work": "Ishlash kerak",
  "Below average": "O'rtachadan past",
  Good: "Yaxshi",
  Strong: "Kuchli",
  "Your two sections": "Ikki bo'limingiz",
  "Your modules": "Modullaringiz",
  "{correct} of {total} correct": "{total} tadan {correct} tasi to'g'ri",
  "{correct} of {total}": "{total} tadan {correct} ta",
  "{n} of {total}": "{n} / {total}",
  correct: "to'g'ri",
  "{section}, Module {n}": "{section}, Module {n}",
  "Time ran out": "Vaqt tugadi",
  "Ended by focus mode, scores 0": "Diqqat rejimi yakunladi, 0 ball",
  "As on the real exam, Module 2 follows from how Module 1 went. Two attempts can have different questions, so compare the scores, not the counts.":
    "Haqiqiy imtihondagidek, Module 2 Module 1 natijasiga qarab tanlanadi. Ikki urinishda savollar har xil bo'lishi mumkin, shuning uchun to'g'ri javoblar sonini emas, ballarni solishtiring.",
  "As on the real exam, Module 2 follows from how Module 1 went. Two attempts can have different questions, so compare the counts with care.":
    "Haqiqiy imtihondagidek, Module 2 Module 1 natijasiga qarab tanlanadi. Ikki urinishda savollar har xil bo'lishi mumkin, shuning uchun to'g'ri javoblar sonini ehtiyot bo'lib solishtiring.",
  "This attempt is saved in Performance, with every question, your answer and College Board's explanation.":
    "Bu urinish har bir savol, javobingiz va College Board tushuntirishi bilan Ko'rsatkichlar bo'limida saqlandi.",
  "How the score is estimated": "Ball qanday hisoblanadi",
  "Your answers show, question by question, what level you are at, so a harder Module 2 counts for more than an easier one. That level is then read off an official College Board score table. College Board has never published the digital SAT's own formula, so take this as a guide and not as an official score.":
    "Javoblaringiz savolma-savol darajangizni ko'rsatadi, shuning uchun qiyinroq Module 2 osonrog'idan ko'proq hisoblanadi. So'ng shu daraja College Board'ning rasmiy ball jadvalidan olinadi. College Board raqamli SAT formulasini hech qachon e'lon qilmagan, shuning uchun buni rasmiy ball emas, mo'ljal deb qabul qiling.",
  "Your section scores can be off by a little: Reading & Writing is between {rwLow} and {rwHigh}, and Math between {mathLow} and {mathHigh}.":
    "Bo'lim ballaringiz biroz farq qilishi mumkin: Reading & Writing {rwLow}–{rwHigh}, Math esa {mathLow}–{mathHigh} oralig'ida.",
  "{n} of the {total} questions here already have their difficulty measured from real students. The more students practice, the sharper this gets.":
    "Bu yerdagi {total} ta savoldan {n} tasining qiyinlik darajasi haqiqiy o'quvchilar javoblari asosida o'lchangan. O'quvchilar qancha ko'p mashq qilsa, baho shuncha aniqlashadi.",

  // Score details tables
  Show: "Ko'rsatish",
  Omitted: "Javob berilmagan",
  "No incorrect answers on this attempt.": "Bu urinishda noto'g'ri javob yo'q.",
  "You answered every question you reached.": "Yetib borgan har bir savolingizga javob berdingiz.",
  "There are no questions to show for this attempt.": "Bu urinish uchun ko'rsatiladigan savol yo'q.",
  "0 of {total}, ended by focus mode": "{total} tadan 0 ta, diqqat rejimi yakunladi",
  "{correct} of {total} correct, time ran out": "{total} tadan {correct} tasi to'g'ri, vaqt tugadi",
  Question: "Savol",
  "Correct answer": "To'g'ri javob",
  "Your answer": "Javobingiz",
  Actions: "Amallar",
  "Hidden for now": "Hozircha yashirin",
  "Review question {n}": "{n}-savolni ko'rib chiqish",
  Review: "Ko'rib chiqish",

  // Mocks list
  "Mock exams": "Mock imtihonlar",
  "Full-length Digital SATs in four timed modules. Module 2 of each section adapts to how you did on Module 1. You choose when each module starts, so you can rest in between, but a clock that is running does not pause.":
    "To'liq hajmli raqamli SAT imtihonlari: vaqt belgilangan to'rtta modul. Har bir bo'limning Module 2 qismi Module 1 natijangizga moslashadi. Har bir modul qachon boshlanishini o'zingiz tanlaysiz, shuning uchun oraliqda dam olishingiz mumkin, lekin boshlangan taymer to'xtamaydi.",
  "No mocks have been published yet.": "Hozircha mock imtihonlar e'lon qilinmagan.",
  "Start over": "Qaytadan boshlash",
  Resume: "Davom ettirish",
  "Take again": "Qayta topshirish",
  "Start exam": "Imtihonni boshlash",
  "Ended early by focus mode": "Diqqat rejimi tufayli erta yakunlangan",
  "In progress, module {n} of 4": "Jarayonda: {n}-modul, jami 4 ta",
  "Start the mock": "Mock imtihonni boshlang",
  "Completed {date}": "{date} kuni yakunlangan",
  Completed: "Yakunlangan",
  "View results": "Natijalarni ko'rish",
  "View last result": "Oxirgi natijani ko'rish",
  "98 questions, 2 hr 14 min": "98 ta savol, 2 soat 14 daqiqa",
  "Last score, {date}": "Oxirgi ball, {date}",
  "Last score": "Oxirgi ball",
  "Resuming…": "Davom ettirilmoqda…",
  "Starting…": "Boshlanmoqda…",
  "Loading mock exams": "Mock imtihonlar yuklanmoqda",

  // Score details
  "Mock exam": "Mock imtihon",
  "Loading your mock": "Mock imtihoningiz yuklanmoqda",
  "Loading question": "Savol yuklanmoqda",
  "Loading score details": "Ball tafsilotlari yuklanmoqda",
  "Score details": "Ball tafsilotlari",
  "Back to results": "Natijalarga qaytish",
  "{title}, finished {date}": "{title}, {date} kuni yakunlangan",
  "This attempt ended early under the focus-mode rule. The answers that reached us are below; the module it ended on is not counted in your score.":
    "Bu urinish diqqat rejimi qoidasi bo'yicha erta yakunlandi. Bizga yetib kelgan javoblar quyida. U yakunlangan modul balingizga hisoblanmaydi.",
  "This attempt ended before all four modules were sat. Every answer that reached us is below.":
    "Bu urinish to'rtala modul ishlanmasdan yakunlandi. Bizga yetib kelgan barcha javoblar quyida.",
  "One module was ended by focus mode and scores zero. Your answers in it are below, graded, so you can still learn from them.":
    "Bitta modulni diqqat rejimi yakunladi va u 0 ball oladi. Undagi javoblaringiz quyida baholangan holda turibdi, ulardan baribir o'rganishingiz mumkin.",
  "{n} modules were ended by focus mode and score zero. Your answers in them are below, graded, so you can still learn from them.":
    "{n} ta modulni diqqat rejimi yakunladi va ular 0 ball oladi. Ulardagi javoblaringiz quyida baholangan holda turibdi, ulardan baribir o'rganishingiz mumkin.",
  "One question here is also on the mock you are sitting right now, so its answer is hidden until that attempt ends.":
    "Bu yerdagi bitta savol hozir ishlayotgan mock imtihoningizda ham bor, shuning uchun uning javobi o'sha urinish tugaguncha yashirin.",
  "{n} questions here are also on the mock you are sitting right now, so their answers are hidden until that attempt ends.":
    "Bu yerdagi {n} ta savol hozir ishlayotgan mock imtihoningizda ham bor, shuning uchun ularning javoblari o'sha urinish tugaguncha yashirin.",
  "estimated score": "taxminiy ball",
  "to review": "ko'rib chiqish kerak",
  Questions: "Savollar",
  "All my mocks in Performance": "Ko'rsatkichlardagi barcha mock imtihonlarim",
  "Back to mocks": "Mock imtihonlarga qaytish",
  "Knowledge and skills": "Bilim va ko'nikmalar",
  "How you did in each content area the SAT measures, on this attempt.":
    "Bu urinishda SAT o'lchaydigan har bir yo'nalishda qanday natija ko'rsatganingiz.",

  // One reviewed question
  "Review question": "Savolni ko'rib chiqish",
  "All questions": "Barcha savollar",
  incorrect: "noto'g'ri",
  omitted: "javob berilmagan",
  "{section} · Module {n}": "{section} · Module {n}",
  ", question {n}": ", {n}-savol",
  "Your answer:": "Javobingiz:",
  "Correct answer:": "To'g'ri javob:",
  none: "yo'q",
  "This question is also on the mock you are sitting right now, so its answer and explanation are hidden until that attempt ends.":
    "Bu savol hozir ishlayotgan mock imtihoningizda ham bor, shuning uchun uning javobi va tushuntirishi o'sha urinish tugaguncha yashirin.",
  Explanation: "Tushuntirish",
  "Source: SAT TOP, {book}.": "Manba: SAT TOP, {book}.",
  "Question ID {id}. Source: College Board.": "Savol ID {id}. Manba: College Board.",
  "Question navigation": "Savollar bo'ylab harakat",
  "Incorrect.": "Noto'g'ri.",
  "You chose {yours}, the answer is {answer}.": "Siz tanlagan javob: {yours}, to'g'ri javob: {answer}.",
  "Left blank.": "Javob berilmagan.",
  "The answer is {answer}.": "Javob: {answer}.",
  "Not counted: this module ended early.": "Hisoblanmaydi: bu modul erta yakunlangan.",

  // The exam screen
  "R&W": "R&W",
  "{section} Module {n}": "{section} Module {n}",
  "This module": "Bu modul",
  "Module ended - focus mode": "Modul yakunlandi - diqqat rejimi",
  "We detected three separate interruptions - leaving the exam window, switching tabs, or exiting fullscreen - so {module} was ended the moment the third one happened. It scores zero.":
    "Uch marta chalg'ish qayd etildi: imtihon oynasidan chiqish, boshqa varaqqa o'tish yoki to'liq ekrandan chiqish. Shu sababli {module} uchinchisi sodir bo'lgan zahoti yakunlandi. U 0 ball oladi.",
  "The answers that reached us are kept, and you can go through them in your review.":
    "Bizga yetib kelgan javoblar saqlanadi, ularni ko'rib chiqishda ko'rishingiz mumkin.",
  "That was the last module.": "Bu oxirgi modul edi.",
  "The rest of your exam carries on as normal.": "Imtihoningizning qolgan qismi odatdagidek davom etadi.",
  "Could not reach the server. Check your connection and try again.":
    "Serverga ulanib bo'lmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  "One moment…": "Bir lahza…",
  "See your results": "Natijalaringizni ko'rish",
  "Continue to the next module": "Keyingi modulga o'tish",
  "Submitting your answers": "Javoblaringiz topshirilmoqda",
  "This can take a moment on a slow connection. Do not close this window.":
    "Internet sekin bo'lsa, bu biroz vaqt olishi mumkin. Bu oynani yopmang.",
  "Attempt ended early": "Urinish erta yakunlandi",
  "Exam complete": "Imtihon yakunlandi",
  "{title} stopped before the end. Your answers were saved.":
    "{title} oxirigacha yetmasdan to'xtadi. Javoblaringiz saqlandi.",
  "You finished {title}. Time ran out on the final module.":
    "Siz {title} imtihonini yakunladingiz. Oxirgi modulda vaqt tugadi.",
  "You finished {title}.": "Siz {title} imtihonini yakunladingiz.",
  "Estimated score": "Taxminiy ball",
  "Estimated score, between {low} and {high}": "Taxminiy ball, {low}–{high} oralig'ida",
  "questions correct": "to'g'ri javob",
  Finish: "Marra",
  "This attempt ended early on academic integrity. The module it ended on scores zero; the modules you finished are scored as normal.":
    "Bu urinish akademik halollik qoidasi bo'yicha erta yakunlandi. U yakunlangan modul 0 ball oladi, siz tugatgan modullar odatdagidek baholanadi.",
  "One module was ended by focus mode and scores zero. Every other module is scored as normal.":
    "Bitta modulni diqqat rejimi yakunladi va u 0 ball oladi. Qolgan modullar odatdagidek baholanadi.",
  "{n} modules were ended by focus mode and score zero. Every other module is scored as normal.":
    "{n} ta modulni diqqat rejimi yakunladi va ular 0 ball oladi. Qolgan modullar odatdagidek baholanadi.",
  "Review your answers": "Javoblaringizni ko'rib chiqish",
  "This mock is being updated": "Bu mock imtihon yangilanmoqda",
  "{title} was taken down for changes while you were between modules, so the next module can't start yet.":
    "Siz modullar oralig'ida bo'lganingizda {title} o'zgartirish uchun vaqtincha olib qo'yildi, shuning uchun keyingi modul hozircha boshlanmaydi.",
  "Nothing is lost. Every module you have already finished is saved and scored, and this attempt carries on from here as soon as the mock is back.":
    "Hech narsa yo'qolmaydi. Tugatgan har bir modulingiz saqlangan va baholangan. Mock imtihon qaytishi bilan bu urinish shu yerdan davom etadi.",
  "Module {n} of 4": "Module {n} / 4",
  "{n} questions · {minutes} minutes": "{n} ta savol · {minutes} daqiqa",
  "Your last module was ended by focus mode and scores zero. This one starts fresh, with no interruptions counted.":
    "Oldingi modulingizni diqqat rejimi yakunladi va u 0 ball oladi. Bu modul yangidan boshlanadi, chalg'ishlar qaytadan sanaladi.",
  "The clock starts when you press Start and does not pause. Take your break before you press it.":
    "Taymer modulni boshlaganingizda ishga tushadi va to'xtamaydi. Tanaffusni undan oldin qiling.",
  "Focus mode is mandatory for this module. Leaving the exam window - another tab, another app, or exiting fullscreen - counts as an interruption, and three of them end this module at a score of zero; the rest of the exam carries on. A quick interruption is fine: if you are back within a few seconds, nothing is counted.":
    "Bu modulda diqqat rejimi majburiy. Imtihon oynasidan chiqish (boshqa varaq, boshqa ilova yoki to'liq ekrandan chiqish) chalg'ish hisoblanadi. Uch marta chalg'isangiz, bu modul 0 ball bilan yakunlanadi, imtihonning qolgan qismi esa davom etadi. Qisqa chalg'ish muammo emas: bir necha soniyada qaytsangiz, hech narsa hisoblanmaydi.",
  "Could not start the module. Check your connection and press Start again - if the clock has already started, this will pick it up where it is.":
    "Modulni boshlab bo'lmadi. Internet aloqasini tekshirib, modulni yana boshlang. Agar taymer allaqachon ishga tushgan bo'lsa, u to'xtagan joyidan davom etadi.",
  "Leave for now": "Hozircha chiqish",
  "Start Math": "Math bo'limini boshlash",
  "Start module": "Modulni boshlash",
  "Check your work": "Ishingizni tekshiring",
  "Question {n} of {total}": "Savol {n} / {total}",
  Reference: "Formulalar",
  "That highlight did not save - check your connection and try again.":
    "Belgilash saqlanmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  "That change to your highlight did not save - check your connection.":
    "Belgilashdagi o'zgarish saqlanmadi. Internet aloqasini tekshiring.",
  "That note did not save - check your connection and write it again.":
    "Eslatma saqlanmadi. Internet aloqasini tekshirib, uni qaytadan yozing.",
  "That highlight was not removed - check your connection and try again.":
    "Belgilash o'chirilmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  "Close the highlight notice": "Belgilash haqidagi xabarni yopish",
  "1 answer has not reached us yet. It is safe on this phone.":
    "1 ta javob hali bizga yetib kelmadi. U shu telefonda saqlanib turibdi.",
  "{n} answers have not reached us yet. They are safe on this phone.":
    "{n} ta javob hali bizga yetib kelmadi. Ular shu telefonda saqlanib turibdi.",
  "Check your connection and press Submit module again.":
    "Internet aloqasini tekshirib, Modulni topshirish tugmasini yana bosing.",
  "Couldn't submit.": "Topshirib bo'lmadi.",
  "Couldn't submit. Your answers are saved. Check your connection and press Submit module again.":
    "Topshirib bo'lmadi. Javoblaringiz saqlangan. Internet aloqasini tekshirib, Modulni topshirish tugmasini yana bosing.",
  "Back to questions": "Savollarga qaytish",
  "Submitting…": "Topshirilmoqda…",
  "Submit module": "Modulni topshirish",
  "Review and submit": "Ko'rib chiqish va topshirish",
  "Saving your answers…": "Javoblaringiz saqlanmoqda…",
  "Leaving…": "Chiqilmoqda…",
  "Continue later?": "Keyinroq davom etasizmi?",
  "Close the mock?": "Mock imtihonni yopasizmi?",
  "It is sent only if you open this exam again on this phone before the module's time runs out.":
    "U faqat modul vaqti tugashidan oldin shu imtihonni shu telefonda qayta ochsangiz yuboriladi.",
  "They are sent only if you open this exam again on this phone before the module's time runs out.":
    "Ular faqat modul vaqti tugashidan oldin shu imtihonni shu telefonda qayta ochsangiz yuboriladi.",
  "Your last answers are still being sent. Leave sends them first.":
    "Oxirgi javoblaringiz hali yuborilmoqda. Chiqishdan oldin ular yuboriladi.",
  "Your answers are saved.": "Javoblaringiz saqlangan.",
  "This attempt stays open - it will say Resume on the mock list and reopen on your first unanswered question.":
    "Bu urinish ochiq qoladi: mock imtihonlar ro'yxatida Davom ettirish tugmasi chiqadi va u birinchi javob berilmagan savolingizdan ochiladi.",
  "This module's clock keeps running while you are away. It does not pause. If it runs out before you come back, the module is closed and scored as it stands.":
    "Siz yo'q paytingizda ham bu modul taymeri ishlashda davom etadi. U to'xtamaydi. Qaytishingizdan oldin vaqt tugasa, modul yopiladi va shu holicha baholanadi.",
  "Leave anyway": "Baribir chiqish",
  "Leave and continue later": "Chiqish va keyinroq davom etish",
  "Close the mock": "Mock imtihonni yopish",
  "Stay in the exam": "Imtihonda qolish",
  "You left full screen.": "Siz to'liq ekrandan chiqdingiz.",
  "Go back within a few seconds and nothing is counted. Your answers are as you left them, and the clock keeps running.":
    "Bir necha soniya ichida qaytsangiz, hech narsa hisoblanmaydi. Javoblaringiz joyida, taymer esa ishlashda davom etadi.",
  "Go back to full screen": "To'liq ekranga qaytish",
  "Please stay focused until your time ends.": "Iltimos, vaqtingiz tugaguncha chalg'imang.",
  "You left the exam. This is warning {n} of 2 - one more interruption ends this module immediately, and it will score zero.":
    "Siz imtihondan chiqdingiz. Bu {n}-ogohlantirish, jami 2 ta. Yana bir marta chalg'isangiz, bu modul darhol yakunlanadi va 0 ball oladi.",
  "The last five minutes of this module have started.": "Bu modulning oxirgi besh daqiqasi boshlandi.",
  "{time} remaining": "{time} qoldi",
  Hide: "Yashirish",
  "Hide the timer, {time} remaining": "Taymerni yashirish, {time} qoldi",
  "Time is up. This module has not reached us yet, and we keep trying. Stay on this page.":
    "Vaqt tugadi. Bu modul hali bizga yetib kelmadi, urinishda davom etyapmiz. Shu sahifada qoling.",
  "An answer reached us after this module had closed, so it was not counted.":
    "Bitta javob bu modul yopilganidan keyin yetib keldi, shuning uchun u hisoblanmadi.",
  "Still saving 1 answer. You can keep working.": "1 ta javob hali saqlanmoqda. Ishlashda davom etavering.",
  "Still saving {n} answers. You can keep working.": "{n} ta javob hali saqlanmoqda. Ishlashda davom etavering.",
  "Offline. 1 answer saved on this device and will be sent when you reconnect.":
    "Internet yo'q. 1 ta javob shu qurilmada saqlandi va internet qaytganda yuboriladi.",
  "Offline. {n} answers saved on this device and will be sent when you reconnect.":
    "Internet yo'q. {n} ta javob shu qurilmada saqlandi va internet qaytganda yuboriladi.",
  "{n} of {total} answered": "{total} tadan {n} tasiga javob berilgan",
  "{n} left blank": "{n} tasi javobsiz",
  "{n} marked for review": "{n} tasi belgilangan",
  "Submitting ends this module. You cannot come back to it.":
    "Topshirganingizda bu modul yakunlanadi. Unga qaytib bo'lmaydi.",
  "Opening your mock": "Mock imtihoningiz ochilmoqda",
};
