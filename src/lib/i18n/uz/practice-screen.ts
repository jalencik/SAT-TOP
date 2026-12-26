// Uzbek lines for this part of the app. See ../GLOSSARY.md.
// The practice question screen: QuestionScreen and the parts drawn inside it
// (the question, the answer choices, the highlighter and notes, the
// explanation panel, the calculator, the formula sheet, the word modal).
export const practiceScreen: Record<string, string> = {
  // QuestionScreen: the strips and the headings
  "{section}, session {n}": "{section}, {n}-mashg'ulot",
  "Saving your results": "Natijalaringiz saqlanmoqda",
  "Question {n}, {position} of {total} in this set": "{n}-savol, bu to'plamda {total} tadan {position}-savol",
  "Question {n} of {total}": "Savol {n} / {total}",
  "{position} of {total}": "{position} / {total}",
  "Question ID {id}": "Savol ID {id}",
  "Source: College Board": "Manba: College Board",
  "Loading question {n}": "{n}-savol yuklanmoqda",

  // QuestionScreen: a question that is locked or did not load
  "This question is on your mock exam": "Bu savol mock imtihoningizda bor",
  "You have a mock exam open with this question in it, so practice keeps it closed for now. It opens again when you finish the mock, or a day after you last worked on it. Every answer you have already given is saved.":
    "Sizda shu savol bor ochiq mock imtihon turibdi, shuning uchun mashqda u hozircha yopiq. Mock imtihonni yakunlaganingizda yoki unda oxirgi marta ishlaganingizdan bir kun o'tib u yana ochiladi. Bergan barcha javoblaringiz saqlangan.",
  "Skip to the next question": "Keyingi savolga o'tish",
  "This question did not load": "Bu savol yuklanmadi",
  "This is usually the connection. Every answer you have already given is saved; none of them are lost.":
    "Odatda bunga internet aloqasi sabab bo'ladi. Bergan barcha javoblaringiz saqlangan, hech biri yo'qolmagan.",
  "Reload the page": "Sahifani qayta yuklash",

  // QuestionScreen: the verdict and the answer that did not save
  "Not quite": "Unchalik emas",
  "Not quite. Try another answer and check again.": "Unchalik emas. Boshqa javob yozib, qayta tekshiring.",
  "Not quite. Pick another answer and check again.": "Unchalik emas. Boshqa javobni tanlab, qayta tekshiring.",
  Explanation: "Tushuntirish",
  "That answer did not save. Check your connection and send it again.":
    "Javob saqlanmadi. Internet aloqasini tekshirib, qaytadan yuboring.",
  "Send again": "Qaytadan yuborish",
  "That answer did not save. Check your connection and choose again.":
    "Javob saqlanmadi. Internet aloqasini tekshirib, qaytadan tanlang.",
  "Question {n}: that answer did not save.": "{n}-savol: javob saqlanmadi.",
  "Go to question {n}": "{n}-savolga o'tish",

  // QuestionScreen: a highlight or note the server did not take
  "That highlight did not save - check your connection and highlight it again.":
    "Belgilash saqlanmadi. Internet aloqasini tekshirib, uni qaytadan belgilang.",
  "That change to your highlight did not save - check your connection.":
    "Belgilashdagi o'zgarish saqlanmadi. Internet aloqasini tekshiring.",
  "That note did not save - check your connection and write it again.":
    "Eslatma saqlanmadi. Internet aloqasini tekshirib, uni qaytadan yozing.",
  "That highlight was not removed - check your connection and try again.":
    "Belgilash o'chirilmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",

  // Timing modes (src/lib/practice-timing.ts), shown in the chip beside the question
  Timed: "Vaqtli",
  Untimed: "Vaqtsiz",
  "Easy mode": "Oson rejim",
  "Normal mode": "Oddiy rejim",
  "Hard mode": "Qiyin rejim",
  "No clock": "Taymersiz",
  "Room to think": "O'ylashga vaqt bor",
  "Real SAT pace": "Haqiqiy SAT sur'ati",
  "Faster than the SAT": "SAT'dan tezroq",

  // QuestionBody: the question, the answer box, the enlarged figure
  "Enlarge figure: {description}": "Rasmni kattalashtirish: {description}",
  "Enlarge figure": "Rasmni kattalashtirish",
  "This picture didn't load. It shows: {description}": "Rasm yuklanmadi. Unda tasvirlangan: {description}",
  "This picture didn't load. Check your connection and reload the page.":
    "Rasm yuklanmadi. Internet aloqasini tekshirib, sahifani qayta yuklang.",
  "Resize the two panes": "Ikki panel o'lchamini o'zgartirish",
  "Your answer": "Javobingiz",
  "Correct.": "To'g'ri.",
  "Not right. Try another answer.": "Noto'g'ri. Boshqa javob yozib ko'ring.",
  Figure: "Rasm",
  "Zoom out": "Kichraytirish",
  "Zoom in": "Kattalashtirish",

  // How to type a grid-in answer (src/lib/answer-check.ts)
  "Use a point for decimals, like 3.5. Don't put a comma or a space in big numbers.":
    "O'nli kasrlarda nuqta ishlating, masalan 3.5. Katta sonlarda vergul yoki bo'sh joy qo'ymang.",
  "If there is more than one, type them all with a comma between.":
    "Javob bir nechta bo'lsa, hammasini vergul bilan ajratib yozing.",
  "Type a root as sqrt(3), π as pi and a fraction as (a+b)/c. A decimal needs at least four digits.":
    "Ildizni sqrt(3), π ni pi, kasrni (a+b)/c ko'rinishida yozing. O'nli kasrda kamida to'rtta raqam bo'lsin.",
  "Answer with a word.": "Javobni so'z bilan yozing.",

  // AnswerChoice
  "Enlarge the picture in choice {label}": "{label} variantidagi rasmni kattalashtirish",
  "Undo cross out on choice {label}": "{label} variantini chizishni bekor qilish",
  "Cross out choice {label}": "{label} variantini chizib qo'yish",
  Undo: "Qaytarish",

  // AnnotatableHtml: the highlighter
  "Highlighting: select text with the keyboard to open the highlight toolbar, then Tab to reach it. Existing highlights are focus stops - press Enter on one to restyle, annotate or delete it.":
    "Belgilash: belgilash panelini ochish uchun matnni klaviatura bilan tanlang, so'ng unga Tab bilan o'ting. Mavjud belgilashlarga Tab bilan o'tish mumkin: rangini o'zgartirish, eslatma yozish yoki o'chirish uchun ulardan birida Enter tugmasini bosing.",
  "Highlight this text": "Bu matnni belgilash",
  "Highlight in yellow": "Sariq rang bilan belgilash",
  "Highlight in blue": "Ko'k rang bilan belgilash",
  "Highlight in pink": "Pushti rang bilan belgilash",
  "Underline style": "Tagiga chizish turi",
  solid: "tutash",
  dashed: "uzuq-uzuq",
  dotted: "nuqtali",
  "Delete this highlight": "Bu belgilashni o'chirish",
  "Clear the selection": "Tanlovni bekor qilish",
  "Write a note on this highlight": "Bu belgilashga eslatma yozish",
  "Highlight this and write a note": "Belgilab, eslatma yozish",

  // NotesPanel
  "Your notes": "Eslatmalaringiz",
  "Delete this note": "Bu eslatmani o'chirish",
  "Note on “{quote}”": "“{quote}” uchun eslatma",
  "Why does this matter?": "Bu nega muhim?",
  "Notes are saved automatically.": "Eslatmalar avtomatik saqlanadi.",

  // ExplanationPanel
  Report: "Xabar berish",
  "Close the explanation": "Tushuntirishni yopish",
  "Explanation views": "Tushuntirish bo'limlari",
  "Ask AI": "AI'dan so'rash",
  "Question info": "Savol haqida",
  Book: "Kitob",
  "Question ID": "Savol ID",
  Domain: "Soha",
  Skill: "Ko'nikma",
  Difficulty: "Qiyinlik darajasi",
  "Back to the question": "Savolga qaytish",

  // OfficialExplanation
  "How to solve it": "Qanday yechiladi",
  "Why {answer} is right": "Nega {answer} to'g'ri",
  "About the letters below": "Quyidagi harflar haqida",
  "This explanation names the choices in a different order, so its letters do not match this question. The correct answer here is {answer}. Follow its reasoning, not its letters.":
    "Bu tushuntirishda variantlar boshqa tartibda keltirilgan, shuning uchun undagi harflar bu savolga mos kelmaydi. Bu yerda to'g'ri javob: {answer}. Harflarga emas, mulohazaga e'tibor bering.",
  "Official explanation": "Rasmiy tushuntirish",
  "The choices": "Variantlar",
  "Answer choices": "Javob variantlari",
  Choice: "Variant",
  "Correct answer": "To'g'ri javob",
  "Why this answer is wrong": "Bu javob nega noto'g'ri",
  "The official explanation does not give a separate reason for this choice. The explanation above shows why {answer} is right.":
    "Rasmiy tushuntirishda bu variant uchun alohida sabab keltirilmagan. Yuqoridagi tushuntirish nega {answer} to'g'ri ekanini ko'rsatadi.",
  "{percent}% of students chose this.": "O'quvchilarning {percent}% shu javobni tanlagan.",

  // Step headings over a worked explanation (src/lib/rationale-parse.ts).
  // The same lines as past-papers.ts, kept here too because the parser is
  // this screen's.
  "Substitute the values": "Qiymatlarni qo'ying",
  "Add to both sides": "Ikkala tomonga qo'shing",
  "Subtract from both sides": "Ikkala tomondan ayiring",
  "Multiply both sides": "Ikkala tomonni ko'paytiring",
  "Divide both sides": "Ikkala tomonni bo'ling",
  "Solve for the variable": "O'zgaruvchini toping",
  Simplify: "Soddalashtiring",
  "Factor the expression": "Ifodani ko'paytuvchilarga ajrating",
  "Expand the expression": "Qavslarni oching",
  "Combine like terms": "O'xshash hadlarni birlashtiring",
  "Square both sides": "Ikkala tomonni kvadratga oshiring",
  "Apply the rule": "Qoidani qo'llang",
  "Take the value": "Qiymatni oling",
  "Set it up": "Tenglamani tuzing",
  "Reach the answer": "Javobga keling",
  "Use what is given": "Berilganlardan foydalaning",
  "Notice this": "Bunga e'tibor bering",
  "Read the figure": "Rasmni o'qing",
  "Consider the case": "Holatni ko'rib chiqing",
  "Identify the equation": "Tenglamani aniqlang",
  "Start from the question": "Savoldan boshlang",
  "Work it through": "Yechimni davom ettiring",

  // A question card with only a figure in it (src/lib/question-card-text.ts)
  "Open it to see the figure.": "Rasmni ko'rish uchun savolni oching.",

  // AddVocabWordModal
  "Add a word": "So'z qo'shish",
  "\"{word}\" is already in My library.": "\"{word}\" allaqachon Mening so'zlarim ro'yxatida bor.",
  "Added \"{word}\" to My library.": "\"{word}\" Mening so'zlarim ro'yxatiga qo'shildi.",
  "Added \"{word}\" - but we could not fill in the meaning, so write it yourself in My library.":
    "\"{word}\" qo'shildi, lekin ma'nosini topa olmadik. Uni Mening so'zlarim ro'yxatida o'zingiz yozing.",
  "The word you didn't understand": "Tushunmagan so'zingiz",
  "Could not add that word - check your connection and try again.":
    "So'z qo'shilmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  "“{word}” doesn't look like a real word. Did you mean:": "“{word}” haqiqiy so'zga o'xshamaydi. Balki shulardan birini nazarda tutgandirsiz:",
  "“{word}” doesn't look like a real word.": "“{word}” haqiqiy so'zga o'xshamaydi.",
  "It's a real word - add it anyway": "Bu haqiqiy so'z, baribir qo'shish",
  "Adding…": "Qo'shilmoqda…",
  Add: "Qo'shish",
  "We'll check it against a dictionary and fill in the definition for you.":
    "Biz uni lug'atdan tekshirib, ma'nosini o'zimiz yozib qo'yamiz.",

  // ReferenceSheet
  Reference: "Formulalar",
  "Special right triangle": "Maxsus to'g'ri burchakli uchburchak",
  ", 30, 60 and 90 degrees": ", burchaklari 30, 60 va 90 gradus",
  ", 45, 45 and 90 degrees": ", burchaklari 45, 45 va 90 gradus",
  "The number of degrees of arc in a circle is 360.": "Aylana yoyining gradus o'lchovi 360 ga teng.",
  "The number of radians of arc in a circle is {value}.": "Aylana yoyining radian o'lchovi {value} ga teng.",
  "The sum of the measures in degrees of the angles of a triangle is 180.":
    "Uchburchak burchaklarining gradus o'lchovlari yig'indisi 180 ga teng.",

  // DesmosCalculator
  "Graphing Calculator": "Grafik kalkulyator",
  "Undock the calculator": "Kalkulyatorni ajratish",
  "Dock the calculator beside the question": "Kalkulyatorni savol yoniga biriktirish",
  Undock: "Ajratish",
  Dock: "Biriktirish",
  "Shrink the calculator": "Kalkulyatorni kichraytirish",
  "Expand the calculator": "Kalkulyatorni kattalashtirish",
  Shrink: "Kichraytirish",
  Expand: "Kattalashtirish",
  "Still loading the calculator.": "Kalkulyator hali yuklanmoqda.",
  "Loading the calculator…": "Kalkulyator yuklanmoqda…",
  "This connection is slow. You can close this panel and keep working - the calculator carries on loading and will be quick to open next time.":
    "Internet aloqasi sekin. Bu panelni yopib, ishlashda davom etishingiz mumkin: kalkulyator yuklanishda davom etadi va keyingi safar tez ochiladi.",
  "The calculator could not load. Check your connection.": "Kalkulyator yuklanmadi. Internet aloqasini tekshiring.",

  // FloatingPanel ({title} is the panel's own name, already in Uzbek)
  "Move the {title} panel with the arrow keys": "\"{title}\" panelini strelka tugmalari bilan surish",
  "Expand the {title} panel": "\"{title}\" panelini ochish",
  "Collapse the {title} panel": "\"{title}\" panelini yig'ish",
  "Close the {title} panel": "\"{title}\" panelini yopish",

  // MoreMenu
  "More options": "Boshqa amallar",
  "Exit focus mode": "Diqqat rejimidan chiqish",
  "Focus mode": "Diqqat rejimi",
  "White page": "Oq sahifa",
  "Dark page": "Qora sahifa",
  "Continue later": "Keyinroq davom etish",
  "Close the mock": "Mock imtihonni yopish",
  "Numbers only, up to 5 characters: a fraction like 7/2 or a decimal like 3.5. A minus sign may go first.": "Faqat raqamlar, ko'pi bilan 5 ta belgi: 7/2 kabi kasr yoki 3.5 kabi o'nli son. Boshida minus belgisi bo'lishi mumkin.",
};
