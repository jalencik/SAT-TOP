// Uzbek lines for this part of the app. See ../GLOSSARY.md.
// Vocabulary (Word bank, Flashcards, Activate, My library) and Community.
// English words being learned, their definitions and examples stay English.
export const vocabCommunity: Record<string, string> = {
  // Word card (My library)
  "Could not delete this word. Check your connection and try again.":
    "So'z o'chmadi. Internetni tekshirib, qayta urinib ko'ring.",
  'You already have "{word}" in your words.': "\"{word}\" so'zlaringiz ichida bor.",
  "Could not save this word. Check your connection and try again.":
    "So'z saqlanmadi. Internetni tekshirib, qayta urinib ko'ring.",
  "What it means": "Ma'nosi",
  "Write it in your own words": "O'z so'zlaringiz bilan yozing",
  "Example sentence (optional)": "Misol gap (shart emas)",
  // Not "Delete {word}": a key that short would also answer for every other
  // "Delete ..." line in the app (translate.ts matches slots against any text).
  "Delete the word {word}": "{word} so'zini o'chirish",
  "No meaning yet — add one so you can practice it.": "Ma'nosi yozilmagan. Mashq qilish uchun ma'nosini qo'shing.",
  "Delete “{word}” for good?": "“{word}” butunlay o'chirilsinmi?",
  "Deleting…": "O'chirilmoqda…",
  "Keep it": "Qolsin",

  // Flashcards
  "Card {n} of {total}": "{n}/{total}",
  "Previous card": "Oldingi karta",
  "Next card": "Keyingi karta",
  "Next word": "Keyingi so'z",
  "Pronounce word": "So'zni eshitish",
  "Tap to flip": "Ag'darish uchun bosing",
  "Pronounce definition": "Ta'rifni eshitish",
  "Tap to flip back": "Qaytarish uchun bosing",

  // Activate
  'Your rating for "{word}" did not save. Check your connection and try again.':
    "\"{word}\" bahosi saqlanmadi. Internetni tekshirib, qayta urinib ko'ring.",
  'Your ratings for "{word}" and {n} more word did not save. Check your connection and try again.':
    "\"{word}\" va yana {n} ta so'z bahosi saqlanmadi. Internetni tekshirib, qayta urinib ko'ring.",
  'Your ratings for "{word}" and {n} more words did not save. Check your connection and try again.':
    "\"{word}\" va yana {n} ta so'z bahosi saqlanmadi. Internetni tekshirib, qayta urinib ko'ring.",
  'Couldn\'t remove "{word}" - it is back at the end of these cards. Check your connection and try again.':
    "\"{word}\" o'chmadi, u oxirgi kartaga qaytdi. Internetni tekshirib, qayta urinib ko'ring.",
  "How well did you know it?": "Bu so'zni qanchalik bildingiz?",
  "Never show again": "Boshqa ko'rsatmaslik",
  "Session complete.": "Mashq tugadi.",
  "Saving your ratings…": "Baholar saqlanmoqda…",
  "Back to My library": "Mening so'zlarimga qaytish",
  "Couldn't check that. Check your connection and try again.":
    "Tekshirib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring.",
  "What does it mean?": "Ma'nosi nima?",
  "Show the answer": "Javobni ko'rsatish",
  "{percent}% match": "{percent}% mos",
  // Messages from checkDefinitionMatch (src/lib/vocabulary.ts)
  "Match scoring isn't switched on yet. Compare your answer with the meaning, then rate the word yourself.":
    "Avtomatik tekshirish hali yoqilmagan. Javobingizni ma'nosi bilan solishtirib, o'zingiz baholang.",
  "Too many students are checking right now. Try again in a moment.":
    "Hozir ko'p o'quvchi tekshiryapti. Birozdan keyin qayta urinib ko'ring.",
  "Match scoring had a problem just now. Try again in a moment.":
    "Tekshirishda xatolik yuz berdi. Birozdan keyin qayta urinib ko'ring.",
  "Could not reach the match scoring service. Check your connection.":
    "Tekshirib bo'lmadi. Internetni tekshiring.",
  "Nothing came back that time. Check again.": "Natija chiqmadi. Qayta tekshiring.",
  "Couldn't read a score that time. Check again.": "Natija chiqmadi. Qayta tekshiring.",
  "Type a definition first.": "Avval ta'rifni yozing.",
  "This word has no definition to check against yet.": "Bu so'zning ta'rifi hali yo'q, solishtirib bo'lmaydi.",
  "That was quick. Wait a moment and check again.": "Juda tez. Biroz kutib, qayta tekshiring.",
  "You have used your {n} word checks for today. Compare your answer with the meaning, then rate the word yourself. Checks come back tomorrow.":
    "Bugungi {n} ta tekshiruv tugadi. Javobingizni ma'nosi bilan solishtirib, o'zingiz baholang. Ertaga yana tekshira olasiz.",
  "There are no more word checks today. Compare your answer with the meaning, then rate the word yourself. Checks come back tomorrow.":
    "Bugungi tekshiruvlar tugadi. Javobingizni ma'nosi bilan solishtirib, o'zingiz baholang. Ertaga yana tekshira olasiz.",
  "A lot of students are using this right now. Try again in a moment.":
    "Hozir ko'p o'quvchi foydalanyapti. Birozdan keyin qayta urinib ko'ring.",

  // Word bank
  "Could not save that word. Check your connection and try again.":
    "So'z saqlanmadi. Internetni tekshirib, qayta urinib ko'ring.",
  "Word to look up": "Qidirilayotgan so'z",
  "e.g. ubiquitous": "masalan, ubiquitous",
  "Searching…": "Qidirilmoqda…",
  "Looking up “{word}”…": "“{word}” qidirilmoqda…",
  "Could not look that word up just now. Nothing is wrong with your connection - wait a moment and try again.":
    "So'z hozir topilmadi. Internetingiz joyida, biroz kutib qayta urinib ko'ring.",
  "Could not reach the server. Try again in a moment.":
    "Ulanib bo'lmadi. Birozdan keyin qayta urinib ko'ring.",
  "No dictionary entry for “{word}”.": "Lug'atda “{word}” topilmadi.",
  "Did you mean:": "Balki bu so'zdir:",
  "Pronounce {word}": "{word} so'zini eshitish",
  "Already in My library": "Mening so'zlarimda bor",
  Added: "Qo'shildi",
  "Add to My library": "Mening so'zlarimga qo'shish",
  "In My library": "Mening so'zlarimda",
  "Today's words": "Bugungi so'zlar",
  "Five words that SAT questions use. Tap one to see what it means.":
    "SAT'da tez-tez uchraydigan 5 ta so'z. Ma'nosini ko'rish uchun so'zni bosing.",
  "Add it yourself instead": "O'zim qo'shaman",
  Definition: "Ta'rif",
  "Example sentence": "Misol gap",
  "(optional)": "(shart emas)",
  "Apply filters": "Filtrlash",

  // Vocabulary tabs and pages
  "Vocabulary sections": "Lug'at bo'limlari",
  "Word bank": "So'zlar banki",
  Flashcards: "Flashcardlar",
  Activate: "Yoddan yozish",
  "My library": "Mening so'zlarim",
  "Loading Activate": "Yoddan yozish yuklanmoqda",
  "Loading vocab bank": "So'zlar banki yuklanmoqda",
  "Loading flashcards": "Flashcardlar yuklanmoqda",
  "Loading My library": "Mening so'zlarim yuklanmoqda",
  "Look up any word to see what it means, then keep it in My library.":
    "Istalgan so'zni qidirib, ma'nosini bilib oling va Mening so'zlarimga saqlang.",
  "Flip through your saved words to review them. Grading and spaced repetition happen in Activate.":
    "Saqlangan so'zlaringizni kartalar bilan takrorlang. Baholash va takrorlash jadvali Yoddan yozish bo'limida.",
  "No words saved yet.": "Hozircha saqlangan so'z yo'q.",
  "Your saved words still need definitions.": "Saqlangan so'zlaringizning ta'rifi yo'q.",
  "Look one up in the Word bank to get started.": "Boshlash uchun So'zlar bankidan so'z qidiring.",
  "Add one in My library, or look the word up in the Word bank.":
    "Ta'rifni Mening so'zlarimda qo'shing yoki so'zni So'zlar bankidan qidiring.",
  "Go to Word bank": "So'zlar bankiga o'tish",
  "Go to My library": "Mening so'zlarimga o'tish",
  "Write the definition from memory and get an honest percentage match, for up to {n} words a day. Then rate how well you knew it.":
    "Ta'rifni yoddan yozing va qanchalik to'g'riligini foizda ko'ring (kuniga {n} ta so'zgacha). Keyin so'zni qanchalik bilganingizni baholang.",
  "Nothing due right now": "Hozircha takrorlash uchun so'z yo'q",
  "Add more words in the Word bank, or come back later - rated words return on their own schedule.":
    "So'zlar bankidan yangi so'z qo'shing yoki keyinroq kiring. Baholangan so'zlar o'z vaqtida yana chiqadi.",
  "Add words in the Word bank": "So'zlar bankidan so'z qo'shish",
  "See my library": "Mening so'zlarim",
  "{n} word saved": "{n} ta so'z saqlangan",
  "{n} words saved": "{n} ta so'z saqlangan",
  "Search your words": "So'zlaringizdan qidirish",
  "Type part of a word": "So'zni yozing",
  "Filter by difficulty": "Qiyinligi bo'yicha",
  Unrated: "Baholanmagan",
  'No saved words match "{q}".': "\"{q}\" bo'yicha so'z topilmadi.",
  "No saved words have that difficulty yet. A word gets one the first time you grade it in":
    "Bu qiyinlikda hozircha so'z yo'q. So'zning qiyinligi uni birinchi marta baholaganingizda qo'yiladi. Baholash bo'limi:",
  "No words saved yet. Look one up in the": "Hozircha saqlangan so'z yo'q. So'zni shu yerdan qidiring:",
  ", or tap the vocabulary button while practicing a Reading & Writing question to collect a word you didn't know.":
    ". Yoki Reading and Writing savolini ishlayotganda lug'at tugmasini bosib, bilmagan so'zingizni saqlang.",
  "Add one with my own definition": "O'z ta'rifim bilan qo'shish",

  // Community
  "One shared room for students and staff.": "O'quvchilar va ustozlar uchun umumiy chat.",
  "Loading Community": "Chat yuklanmoqda",
  "Could not reach the server. Nothing was changed.": "Ulanib bo'lmadi. Hech narsa o'zgarmadi.",
  "Delete this message for everyone?": "Xabar hamma uchun o'chirilsinmi?",
  "Could not delete that message. Try again, and if it happens twice tell your developer.":
    "Xabar o'chmadi. Qayta urinib ko'ring, yana shunday bo'lsa dasturchiga ayting.",
  "Block {name} from posting in Community? Optional reason (shown to them):":
    "{name} chatda yoza olmasinmi? Sababini yozishingiz mumkin (unga ko'rinadi):",
  "Could not block that student. Try again, and if it happens twice tell your developer.":
    "O'quvchi bloklanmadi. Qayta urinib ko'ring, yana shunday bo'lsa dasturchiga ayting.",
  "No messages yet.": "Hozircha xabar yo'q.",
  "Be the first to ask something.": "Birinchi bo'lib savol bering.",
  "Message deleted": "Xabar o'chirildi",
  "Block {name}": "{name}ni bloklash",
  "Read by {n}": "{n} kishi o'qidi",
  "Jump to the newest message": "Oxirgi xabarga o'tish",
  "{n} new message in Community": "Chatda {n} ta yangi xabar",
  "{n} new messages in Community": "Chatda {n} ta yangi xabar",
  "{message} Reason given: “{reason}”": "{message} Sabab: “{reason}”",
  "Message Community": "Chatga xabar yozish",
  "Ask a question the group can see…": "Savolingizni yozing, hamma ko'radi…",
  // After the number of characters still free in the composer: "487 left".
  left: "ta belgi qoldi",
  // Role badges beside a staff member's name (ROLE_LABELS in src/lib/roles.ts)
  Developer: "Dasturchi",
  Owner: "Rahbar",
  "Math Mentor": "Math mentor",
  "English Mentor": "English mentor",
  // Messages from src/lib/community.ts and community-constants.ts
  "A staff member has paused your ability to post in Community. You can still read here and use the rest of SAT TOP normally. If you think this is a mistake, reach out through Messages.":
    "Ustozlar sizga chatda yozishni vaqtincha yopib qo'yishdi. Xabarlarni o'qiy olasiz, SAT TOP'ning boshqa bo'limlari ham ishlaydi. Xato deb o'ylasangiz, Xabarlar orqali yozing.",
  "You're sending messages too fast. Wait a few seconds and try again.":
    "Juda tez yozyapsiz. Bir necha soniya kutib, qayta yuboring.",
  "That message is no longer in the room.": "Bu xabar o'chirilgan.",
  "Choose a reason first.": "Avval sababni tanlang.",
  "You can't report your own message.": "O'z xabaringizga shikoyat qilib bo'lmaydi.",
  "You've sent a few reports just now. Wait a minute, then report the next one.":
    "Ketma-ket bir nechta shikoyat yubordingiz. Bir daqiqa kutib, keyin yuboring.",
  "Only students can be blocked from Community.": "Chatda faqat o'quvchilarni bloklash mumkin.",
  "You do not have permission to do that.": "Sizda bunga ruxsat yo'q.",
  "Something went wrong on our side and nothing was changed. Try again, and if it keeps happening send a bug report.":
    "Bizda xatolik yuz berdi, hech narsa o'zgarmadi. Qayta urinib ko'ring, takrorlansa muammo haqida yozing.",

  // Report a message
  "Could not send that. Check your connection and try again.":
    "Yuborilmadi. Internetni tekshirib, qayta urinib ko'ring.",
  "You reported this message.": "Bu xabarga shikoyat qildingiz.",
  "Report message from {name}": "{name} xabariga shikoyat qilish",
  "Report this message": "Xabarga shikoyat qilish",
  "Thanks for telling us": "Xabar berganingiz uchun rahmat",
  "A staff member will look at this message. You don't need to do anything else.":
    "Ustozlar xabarni ko'rib chiqishadi. Boshqa hech narsa qilish shart emas.",
  "What is wrong with it?": "Nima muammo?",
  "Send report": "Shikoyat yuborish",
  "Harassment or bullying": "Haqorat yoki tazyiq",
  "Hate or abusive language": "So'kinish yoki nafrat",
  Spam: "Spam",
  "Inappropriate content": "Nojo'ya kontent",
  "Write the definition from memory, then compare it with the real one and rate how well you knew it.": "Ta'rifni yoddan yozing, keyin asl ta'rif bilan solishtirib, so'zni qanchalik bilganingizni baholang.",
};
