// Uzbek lines for this part of the app. See ../GLOSSARY.md.
// The practice question screen: QuestionScreen and the parts drawn inside it
// (the question, the answer choices, the highlighter and notes, the
// explanation panel, the calculator, the formula sheet, the word modal).
// Notes and the explanation share this screen, so a student's note is
// "eslatma" here and the explanation is "izoh".
export const practiceScreen: Record<string, string> = {
  // QuestionScreen: the strips and the headings
  "{section}, session {n}": "{section}, {n}-mashg'ulot",
  "Question {n}, {position} of {total} in this set": "{n}-savol, to'plamda {position}/{total}",
  "{position} of {total}": "{position}/{total}",
  "Source: College Board": "Manba: College Board",
  // QuestionMetaLine: the details line over the question
  "College Board": "College Board",
  "SAT TOP, {book}": "SAT TOP, {book}",
  "ID {id}": "ID {id}",
  "Copy question ID {id}": "Savol ID {id} ni nusxalash",
  Copied: "Nusxalandi",
  "of students chose this answer": "o'quvchi shu javobni tanlagan",
  "How many students picked each answer shows here once 30 students have answered it.":
    "Har bir javobni necha foiz o'quvchi tanlagani bu savolga 30 ta o'quvchi javob bergach shu yerda chiqadi.",
  "Loading question {n}": "{n}-savol yuklanmoqda",

  // QuestionScreen: a question that is locked or did not load
  "This question is on your mock exam": "Bu savol mock testingizda bor",
  "You have a mock exam open with this question in it, so practice keeps it closed for now. It opens again when you finish the mock, or a day after you last worked on it. Every answer you have already given is saved.":
    "Bu savol ochiq turgan mock testingizda bor, shuning uchun mashqda hozircha yopiq. Mockni tugatsangiz yoki unga oxirgi kirganingizdan bir kun o'tsa, yana ochiladi. Bergan javoblaringiz saqlangan.",
  "Skip to the next question": "Keyingi savolga o'tish",
  "This question did not load": "Savol yuklanmadi",
  "This is usually the connection. Every answer you have already given is saved; none of them are lost.":
    "Ko'pincha bunga internet sabab bo'ladi. Javoblaringiz saqlangan, hech biri yo'qolmagan.",
  "Reload the page": "Sahifani yangilash",

  // QuestionScreen: the verdict and the answer that did not save
  "Not quite": "Xato",
  "Not quite. Try another answer and check again.": "Xato. Boshqa javob yozib, qayta tekshiring.",
  "Not quite. Pick another answer and check again.": "Xato. Boshqa variantni tanlab, qayta tekshiring.",
  "Question {n}: that answer did not save.": "{n}-savol: javob saqlanmadi.",

  // QuestionScreen: a highlight or note the server did not take
  "That highlight did not save - check your connection and highlight it again.":
    "Belgi saqlanmadi. Internetni tekshirib, qayta belgilang.",

  // Timing modes (src/lib/practice-timing.ts), shown in the chip beside the question
  "No clock": "Taymer yo'q",
  "Room to think": "O'ylashga vaqt ko'p",

  // QuestionBody: the question, the answer box, the enlarged figure
  "This picture didn't load. It shows: {description}": "Rasm yuklanmadi. Rasmda: {description}",
  "This picture didn't load. Check your connection and reload the page.":
    "Rasm yuklanmadi. Internetni tekshirib, sahifani yangilang.",
  "Resize the two panes": "Panellar o'lchamini o'zgartirish",
  "Correct.": "To'g'ri.",
  "Not right. Try another answer.": "Xato. Boshqa javob yozib ko'ring.",
  "Zoom out": "Kichraytirish",
  "Zoom in": "Kattalashtirish",

  // How to type a grid-in answer (src/lib/answer-check.ts)
  "If there is more than one, type them all with a comma between.":
    "Javob bir nechta bo'lsa, hammasini vergul bilan yozing.",
  "Type a root as sqrt(3), π as pi and a fraction as (a+b)/c. A decimal needs at least four digits.":
    "Ildizni sqrt(3), π ni pi, kasrni (a+b)/c deb yozing. O'nli kasrda kamida 4 ta raqam bo'lsin.",
  "Answer with a word.": "Javobni so'z bilan yozing.",

  // AnswerChoice
  "Enlarge the picture in choice {label}": "{label} variantdagi rasmni kattalashtirish",
  "Undo cross out on choice {label}": "{label} variantdagi chiziqni olib tashlash",
  "Cross out choice {label}": "{label} variantni chizib tashlash",
  Undo: "Qaytarish",

  // AnnotatableHtml: the highlighter
  "Highlighting: select text with the keyboard to open the highlight toolbar, then Tab to reach it. Existing highlights are focus stops - press Enter on one to restyle, annotate or delete it.":
    "Belgilash: matnni klaviatura bilan tanlang, belgilash paneli ochiladi, unga Tab bilan o'ting. Qo'yilgan belgilarga ham Tab bilan o'tsa bo'ladi: rangini o'zgartirish, eslatma yozish yoki o'chirish uchun belgida Enter'ni bosing.",
  "Highlight this text": "Matnni belgilash",
  "Highlight in yellow": "Sariq bilan belgilash",
  "Highlight in blue": "Ko'k bilan belgilash",
  "Highlight in pink": "Pushti bilan belgilash",
  "Underline style": "Chiziq turi",
  solid: "oddiy",
  dashed: "shtrix",
  dotted: "nuqtali",
  "Delete this highlight": "Belgini o'chirish",
  "Clear the selection": "Tanlovni bekor qilish",
  "Write a note on this highlight": "Belgiga eslatma yozish",
  "Highlight this and write a note": "Belgilab, eslatma yozish",

  // NotesPanel
  "Your notes": "Eslatmalaringiz",
  "Delete this note": "Eslatmani o'chirish",
  "Note on “{quote}”": "“{quote}” uchun eslatma",
  "Why does this matter?": "Bu nega muhim?",
  "Notes are saved automatically.": "Eslatmalar avtomatik saqlanadi.",

  // ExplanationPanel
  "Close the explanation": "Izohni yopish",
  "Explanation views": "Izoh bo'limlari",
  "Ask AI": "AI'dan so'rash",
  "Question info": "Savol haqida",
  "Question ID": "Savol ID",
  Domain: "Bo'lim",
  "Back to the question": "Savolga qaytish",

  // OfficialExplanation
  "How to solve it": "Qanday yechiladi",
  "Why {answer} is right": "Nega javob {answer}",
  "About the letters below": "Variant harflari haqida",
  "This explanation names the choices in a different order, so its letters do not match this question. The correct answer here is {answer}. Follow its reasoning, not its letters.":
    "Bu izohda variantlar boshqa tartibda, shuning uchun harflari bu savolga mos emas. Bu yerda to'g'ri javob: {answer}. Harflarga emas, yechimga qarang.",
  "Official explanation": "Rasmiy izoh",
  "The choices": "Variantlar",
  "Answer choices": "Javob variantlari",
  Choice: "Variant",
  "Why this answer is wrong": "Bu javob nega xato",
  "The official explanation does not give a separate reason for this choice. The explanation above shows why {answer} is right.":
    "Rasmiy izohda bu variant alohida tushuntirilmagan. Nega javob {answer} ekani yuqorida yozilgan.",
  "{percent}% of students chose this.": "O'quvchilarning {percent}% shuni tanlagan.",

  // Step headings over a worked explanation (src/lib/rationale-parse.ts).
  // The same lines as past-papers.ts, kept here too because the parser is
  // this screen's.

  // A question card with only a figure in it (src/lib/question-card-text.ts)
  "Open it to see the figure.": "Rasmni ko'rish uchun savolni oching.",

  // AddVocabWordModal
  "Added \"{word}\" - but we could not fill in the meaning, so write it yourself in My library.":
    "\"{word}\" qo'shildi, lekin ma'nosini topa olmadik. Uni Mening so'zlarim bo'limida o'zingiz yozing.",
  "The word you didn't understand": "Tushunmagan so'zingiz",
  "Could not add that word - check your connection and try again.":
    "So'z qo'shilmadi. Internetni tekshirib, qayta urinib ko'ring.",
  "“{word}” doesn't look like a real word. Did you mean:": "“{word}” xato yozilganga o'xshaydi. Balki shulardan biri:",
  "“{word}” doesn't look like a real word.": "“{word}” xato yozilganga o'xshaydi.",
  "It's a real word - add it anyway": "So'z to'g'ri, baribir qo'shish",
  Add: "Qo'shish",
  "We'll check it against a dictionary and fill in the definition for you.":
    "So'zni lug'atdan tekshirib, ma'nosini o'zimiz yozib qo'yamiz.",

  // ReferenceSheet
  "Special right triangle": "Maxsus to'g'ri burchakli uchburchak",
  ", 30, 60 and 90 degrees": ", burchaklari 30, 60 va 90 gradus",
  ", 45, 45 and 90 degrees": ", burchaklari 45, 45 va 90 gradus",
  "The number of degrees of arc in a circle is 360.": "Aylananing to'liq yoyi 360 gradus.",
  "The number of radians of arc in a circle is {value}.": "Aylananing to'liq yoyi {value} radian.",
  "The sum of the measures in degrees of the angles of a triangle is 180.":
    "Uchburchak burchaklari yig'indisi 180 gradus.",

  // DesmosCalculator
  "Graphing Calculator": "Grafik kalkulyator",
  "Undock the calculator": "Kalkulyatorni ajratish",
  "Dock the calculator beside the question": "Kalkulyatorni savol yoniga qo'yish",
  Undock: "Ajratish",
  Dock: "Yoniga qo'yish",
  "Shrink the calculator": "Kalkulyatorni kichraytirish",
  "Expand the calculator": "Kalkulyatorni kattalashtirish",
  Shrink: "Kichraytirish",
  Expand: "Kattalashtirish",
  "Still loading the calculator.": "Kalkulyator hali yuklanmoqda.",
  "Loading the calculator…": "Kalkulyator yuklanmoqda…",
  "This connection is slow. You can close this panel and keep working - the calculator carries on loading and will be quick to open next time.":
    "Internet sekin. Panelni yopib, ishlashda davom etavering: kalkulyator yuklanib turadi va keyingi safar tez ochiladi.",
  "The calculator could not load. Check your connection.": "Kalkulyator yuklanmadi. Internetni tekshiring.",

  // FloatingPanel ({title} is the panel's own name, already in Uzbek)
  "Move the {title} panel with the arrow keys": "\"{title}\" panelini strelkalar bilan surish",
  "Expand the {title} panel": "\"{title}\" panelini ochish",
  "Collapse the {title} panel": "\"{title}\" panelini yig'ish",
  "Close the {title} panel": "\"{title}\" panelini yopish",

  // MoreMenu
  "More options": "Qo'shimcha menyu",
  "Exit focus mode": "Fokus rejimidan chiqish",
  "Focus mode": "Fokus rejimi",
  "White page": "Oq fon",
  "Dark page": "Qora fon",
  "Continue later": "Keyinroq davom etish",
  "Numbers only, up to 5 characters: a fraction like 7/2 or a decimal like 3.5. A minus sign may go first.":
    "Faqat raqam, ko'pi bilan 5 ta belgi: 7/2 kabi kasr yoki 3.5 kabi o'nli son. Boshida minus bo'lishi mumkin.",
};
