// Uzbek lines for this part of the app. See ../GLOSSARY.md.
// Vocabulary (Word bank, Flashcards, Activate, My library) and Community.
// English words being learned, their definitions and examples stay English.
export const vocabCommunity: Record<string, string> = {
  // Word card (My library)
  "Could not delete this word. Check your connection and try again.":
    "So'zni o'chirib bo'lmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  'You already have "{word}" in your words.': "\"{word}\" so'zi sizning so'zlaringiz orasida allaqachon bor.",
  "Could not save this word. Check your connection and try again.":
    "So'zni saqlab bo'lmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  Word: "So'z",
  "What it means": "Ma'nosi",
  "Write it in your own words": "O'z so'zlaringiz bilan yozing",
  "Example sentence (optional)": "Misol gap (ixtiyoriy)",
  // Not "Delete {word}": a key that short would also answer for every other
  // "Delete ..." line in the app (translate.ts matches slots against any text).
  "Delete the word {word}": "{word} so'zini o'chirish",
  "No meaning yet — add one so you can practice it.": "Hozircha ma'nosi yo'q — mashq qilish uchun ma'nosini qo'shing.",
  "Delete “{word}” for good?": "“{word}” so'zi butunlay o'chirilsinmi?",
  "Deleting…": "O'chirilmoqda…",
  "Keep it": "Qoldirish",

  // Flashcards
  "Card {n} of {total}": "{total} tadan {n}-kartochka",
  "Previous card": "Oldingi kartochka",
  "Next card": "Keyingi kartochka",
  "Pronounce word": "So'zni eshittirish",
  "Tap to flip": "Aylantirish uchun bosing",
  "Pronounce definition": "Ta'rifni eshittirish",
  "Tap to flip back": "Orqaga aylantirish uchun bosing",

  // Activate
  'Your rating for "{word}" did not save. Check your connection and try again.':
    "\"{word}\" uchun bahoyingiz saqlanmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  'Your ratings for "{word}" and {n} more word did not save. Check your connection and try again.':
    "\"{word}\" va yana {n} ta so'z uchun baholaringiz saqlanmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  'Your ratings for "{word}" and {n} more words did not save. Check your connection and try again.':
    "\"{word}\" va yana {n} ta so'z uchun baholaringiz saqlanmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  'Couldn\'t remove "{word}" - it is back at the end of these cards. Check your connection and try again.':
    "\"{word}\" so'zini olib tashlab bo'lmadi - u kartochkalar oxiriga qaytdi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  "How well did you know it?": "Bu so'zni qanchalik yaxshi bilardingiz?",
  "Never show again": "Boshqa ko'rsatilmasin",
  "Session complete.": "Mashg'ulot yakunlandi.",
  "Saving your ratings…": "Baholaringiz saqlanmoqda…",
  "Back to My library": "Mening so'zlarimga qaytish",
  "Couldn't check that. Check your connection and try again.":
    "Tekshirib bo'lmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  "What does it mean?": "Bu so'z nimani anglatadi?",
  "Checking…": "Tekshirilmoqda…",
  Check: "Tekshirish",
  "Show the answer": "Javobni ko'rsatish",
  "{percent}% match": "{percent}% mos",
  // Messages from checkDefinitionMatch (src/lib/vocabulary.ts)
  "Match scoring isn't switched on yet. Compare your answer with the meaning, then rate the word yourself.":
    "Moslikni baholash hali yoqilmagan. Javobingizni ma'nosi bilan solishtiring, so'ng so'zni o'zingiz baholang.",
  "Too many students are checking right now. Try again in a moment.":
    "Hozir juda ko'p o'quvchi tekshirmoqda. Birozdan keyin qaytadan urinib ko'ring.",
  "Match scoring had a problem just now. Try again in a moment.":
    "Moslikni baholashda hozir muammo yuz berdi. Birozdan keyin qaytadan urinib ko'ring.",
  "Could not reach the match scoring service. Check your connection.":
    "Moslikni baholash xizmatiga ulanib bo'lmadi. Internet aloqasini tekshiring.",
  "Nothing came back that time. Check again.": "Bu safar hech narsa qaytmadi. Qaytadan tekshiring.",
  "Couldn't read a score that time. Check again.": "Bu safar natijani o'qib bo'lmadi. Qaytadan tekshiring.",
  "Type a definition first.": "Avval ta'rifni yozing.",
  "This word has no definition to check against yet.": "Bu so'zda hali solishtirish uchun ta'rif yo'q.",
  "That was quick. Wait a moment and check again.": "Juda tez bo'ldi. Biroz kutib, qaytadan tekshiring.",
  "You have used your {n} word checks for today. Compare your answer with the meaning, then rate the word yourself. Checks come back tomorrow.":
    "Bugungi {n} ta so'z tekshiruvingizdan foydalanib bo'ldingiz. Javobingizni ma'nosi bilan solishtiring, so'ng so'zni o'zingiz baholang. Tekshiruvlar ertaga qaytadi.",
  "There are no more word checks today. Compare your answer with the meaning, then rate the word yourself. Checks come back tomorrow.":
    "Bugun boshqa so'z tekshiruvi qolmadi. Javobingizni ma'nosi bilan solishtiring, so'ng so'zni o'zingiz baholang. Tekshiruvlar ertaga qaytadi.",
  "A lot of students are using this right now. Try again in a moment.":
    "Hozir bundan ko'p o'quvchi foydalanmoqda. Birozdan keyin qaytadan urinib ko'ring.",

  // Word bank
  "Could not save that word. Check your connection and try again.":
    "So'zni saqlab bo'lmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  '"{word}" is already in My library.': "\"{word}\" allaqachon Mening so'zlarim ro'yxatida bor.",
  'Added "{word}" to My library.': "\"{word}\" Mening so'zlarim ro'yxatiga qo'shildi.",
  "Word to look up": "Qidiriladigan so'z",
  "e.g. ubiquitous": "masalan, ubiquitous",
  "Searching…": "Qidirilmoqda…",
  "Looking up “{word}”…": "“{word}” qidirilmoqda…",
  "Could not look that word up just now. Nothing is wrong with your connection - wait a moment and try again.":
    "Hozir bu so'zni topib bo'lmadi. Internet aloqangizda muammo yo'q - biroz kutib, qaytadan urinib ko'ring.",
  "Could not reach the server. Try again in a moment.":
    "Serverga ulanib bo'lmadi. Birozdan keyin qaytadan urinib ko'ring.",
  "No dictionary entry for “{word}”.": "Lug'atda “{word}” so'zi topilmadi.",
  "Did you mean:": "Balki shu so'zni nazarda tutgandirsiz:",
  "Pronounce {word}": "{word} so'zini eshittirish",
  "Already in My library": "Mening so'zlarim ro'yxatida bor",
  "Adding…": "Qo'shilmoqda…",
  Added: "Qo'shildi",
  "Add to My library": "Mening so'zlarimga qo'shish",
  "In My library": "Mening so'zlarimda",
  "Today's words": "Bugungi so'zlar",
  "Five words that SAT questions use. Tap one to see what it means.":
    "SAT savollarida uchraydigan beshta so'z. Ma'nosini ko'rish uchun birini bosing.",
  "Add it yourself instead": "O'zingiz qo'shing",
  Definition: "Ta'rif",
  "Example sentence": "Misol gap",
  "(optional)": "(ixtiyoriy)",
  "Apply filters": "Filtrlarni qo'llash",
  "Add a word": "So'z qo'shish",

  // Vocabulary tabs and pages
  "Vocabulary sections": "Lug'at bo'limlari",
  "Word bank": "So'zlar bazasi",
  Flashcards: "Kartochkalar",
  Activate: "Faollashtirish",
  "My library": "Mening so'zlarim",
  "Loading Activate": "Faollashtirish yuklanmoqda",
  "Loading vocab bank": "So'zlar bazasi yuklanmoqda",
  "Loading flashcards": "Kartochkalar yuklanmoqda",
  "Loading My library": "Mening so'zlarim yuklanmoqda",
  "Look up any word to see what it means, then keep it in My library.":
    "Istalgan so'zni qidirib, ma'nosini ko'ring, so'ng uni Mening so'zlarim ro'yxatiga saqlang.",
  "Flip through your saved words to review them. Grading and spaced repetition happen in Activate.":
    "Saqlangan so'zlaringizni takrorlash uchun kartochkalarni aylantiring. Baholash va oraliqli takrorlash Faollashtirish bo'limida.",
  "No words saved yet.": "Hozircha saqlangan so'zlar yo'q.",
  "Your saved words still need definitions.": "Saqlangan so'zlaringizga hali ta'rif yozilmagan.",
  "Look one up in the Word bank to get started.": "Boshlash uchun So'zlar bazasidan biror so'zni qidiring.",
  "Add one in My library, or look the word up in the Word bank.":
    "Ta'rifni Mening so'zlarim bo'limida qo'shing yoki so'zni So'zlar bazasidan qidiring.",
  "Go to Word bank": "So'zlar bazasiga o'tish",
  "Go to My library": "Mening so'zlarimga o'tish",
  "Write the definition from memory and get an honest percentage match, for up to {n} words a day. Then rate how well you knew it.":
    "Ta'rifni yoddan yozing va kuniga {n} tagacha so'z uchun xolis foiz moslikni bilib oling. So'ng so'zni qanchalik yaxshi bilganingizni baholang.",
  "Nothing due right now": "Hozircha takrorlanadigan so'z yo'q",
  "Add more words in the Word bank, or come back later - rated words return on their own schedule.":
    "So'zlar bazasidan yana so'z qo'shing yoki keyinroq qayting - baholangan so'zlar o'z vaqtida qaytadi.",
  "Add words in the Word bank": "So'zlar bazasidan so'z qo'shish",
  "See my library": "Mening so'zlarimni ko'rish",
  "{n} word saved": "{n} ta so'z saqlangan",
  "{n} words saved": "{n} ta so'z saqlangan",
  "Search your words": "So'zlaringizdan qidirish",
  "Type part of a word": "So'zning bir qismini yozing",
  "Filter by difficulty": "Qiyinlik darajasi bo'yicha saralash",
  Unrated: "Baholanmagan",
  'No saved words match "{q}".': "\"{q}\" so'roviga mos saqlangan so'z topilmadi.",
  "No saved words have that difficulty yet. A word gets one the first time you grade it in":
    "Hozircha bu qiyinlik darajasidagi saqlangan so'z yo'q. So'z darajani siz uni birinchi marta baholaganingizda oladi. Buni shu bo'limda qilasiz:",
  "No words saved yet. Look one up in the": "Hozircha saqlangan so'zlar yo'q. So'zni bu yerda qidiring:",
  ", or tap the vocabulary button while practicing a Reading & Writing question to collect a word you didn't know.":
    ". Yoki Reading and Writing savolini mashq qilayotganda lug'at tugmasini bosib, bilmagan so'zingizni saqlang.",
  "Add one with my own definition": "O'z ta'rifim bilan qo'shish",

  // Community
  "One shared room for students and staff.": "O'quvchilar va jamoa uchun umumiy xona.",
  "Loading Community": "Hamjamiyat yuklanmoqda",
  "Could not reach the server. Nothing was changed.": "Serverga ulanib bo'lmadi. Hech narsa o'zgarmadi.",
  "Delete this message for everyone?": "Bu xabar hamma uchun o'chirilsinmi?",
  "Could not delete that message. Try again, and if it happens twice tell your developer.":
    "Xabarni o'chirib bo'lmadi. Qaytadan urinib ko'ring, yana takrorlansa dasturchiga xabar bering.",
  "Block {name} from posting in Community? Optional reason (shown to them):":
    "{name} Hamjamiyatda yozishdan bloklansinmi? Sababi (ixtiyoriy, unga ko'rsatiladi):",
  "Could not block that student. Try again, and if it happens twice tell your developer.":
    "O'quvchini bloklab bo'lmadi. Qaytadan urinib ko'ring, yana takrorlansa dasturchiga xabar bering.",
  "No messages yet.": "Hozircha xabarlar yo'q.",
  "Be the first to ask something.": "Birinchi bo'lib savol bering.",
  You: "Siz",
  "Message deleted": "Xabar o'chirildi",
  "Block {name}": "{name}ni bloklash",
  "Read by {n}": "{n} kishi o'qidi",
  "Jump to the newest message": "Eng yangi xabarga o'tish",
  "{n} new message in Community": "Hamjamiyatda {n} ta yangi xabar",
  "{n} new messages in Community": "Hamjamiyatda {n} ta yangi xabar",
  "Could not send. Check your connection and try again.":
    "Yuborib bo'lmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  "{message} Reason given: “{reason}”": "{message} Ko'rsatilgan sabab: “{reason}”",
  "Message Community": "Hamjamiyatga xabar yozish",
  "Ask a question the group can see…": "Hamma ko'radigan savol yozing…",
  // After the number of characters still free in the composer: "487 left".
  left: "ta belgi qoldi",
  // Role badges beside a staff member's name (ROLE_LABELS in src/lib/roles.ts)
  Developer: "Dasturchi",
  Owner: "Rahbar",
  "Math Mentor": "Math mentori",
  "English Mentor": "Ingliz tili mentori",
  // Messages from src/lib/community.ts and community-constants.ts
  "Write a message first.": "Avval xabar yozing.",
  "Messages are limited to {n} characters.": "Xabar {n} ta belgidan oshmasligi kerak.",
  "A staff member has paused your ability to post in Community. You can still read here and use the rest of SAT TOP normally. If you think this is a mistake, reach out through Messages.":
    "Jamoa a'zosi sizga Hamjamiyatda yozishni vaqtincha to'xtatib qo'ydi. Bu yerdagi xabarlarni o'qish va SAT TOP'ning boshqa bo'limlaridan odatdagidek foydalanish mumkin. Agar bu xato deb o'ylasangiz, Xabarlar orqali murojaat qiling.",
  "You're sending messages too fast. Wait a few seconds and try again.":
    "Xabarlarni juda tez yuboryapsiz. Bir necha soniya kutib, qaytadan urinib ko'ring.",
  "That message is no longer in the room.": "Bu xabar endi xonada yo'q.",
  "Choose a reason first.": "Avval sababni tanlang.",
  "You can't report your own message.": "O'z xabaringiz ustidan shikoyat qila olmaysiz.",
  "You've sent a few reports just now. Wait a minute, then report the next one.":
    "Hozirgina bir nechta shikoyat yubordingiz. Bir daqiqa kutib, keyingisini yuboring.",
  "Only students can be blocked from Community.": "Hamjamiyatda faqat o'quvchilarni bloklash mumkin.",
  "You do not have permission to do that.": "Buni qilishga ruxsatingiz yo'q.",
  "Something went wrong on our side and nothing was changed. Try again, and if it keeps happening send a bug report.":
    "Bizning tomonda nimadir xato ketdi, hech narsa o'zgarmadi. Qaytadan urinib ko'ring, takrorlanaversa muammo haqida xabar bering.",

  // Report a message
  "Could not send that. Check your connection and try again.":
    "Yuborib bo'lmadi. Internet aloqasini tekshirib, qaytadan urinib ko'ring.",
  "You reported this message.": "Siz bu xabar ustidan shikoyat qildingiz.",
  "Report message from {name}": "{name} xabari ustidan shikoyat qilish",
  "Report this message": "Bu xabar ustidan shikoyat qilish",
  "Thanks for telling us": "Xabar berganingiz uchun rahmat",
  "A staff member will look at this message. You don't need to do anything else.":
    "Jamoa a'zosi bu xabarni ko'rib chiqadi. Boshqa hech narsa qilishingiz shart emas.",
  "What is wrong with it?": "Unda nima noto'g'ri?",
  "Send report": "Shikoyatni yuborish",
  "Harassment or bullying": "Tazyiq yoki haqorat",
  "Hate or abusive language": "Nafrat yoki qo'pol so'zlar",
  Spam: "Spam",
  "Inappropriate content": "Nomaqbul kontent",
  Other: "Boshqa",
  "Write the definition from memory, then compare it with the real one and rate how well you knew it.": "Ta'rifni yoddan yozing, keyin asl ta'rif bilan solishtirib, so'zni qanchalik bilganingizni baholang.",
};
