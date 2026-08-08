-- Adds the 15 real, named student results the founder supplied (score
-- report screenshots and testimonials, Changes.pdf pp. 39-44), and two
-- fields the original 'results' row's shape did not carry - fromScore and
-- prepMonths - so the landing page can show each student's improvement
-- (e.g. "+70 points, 1430 -> 1500, 2 months of prep") next to their
-- Reading & Writing and Math sub-scores. See src/lib/site-content.ts
-- (StudentResult, parseResults) for how these are read and validated.
--
-- This UPDATEs the existing 'results' row rather than inserting a new one:
-- 20260806130000_create_site_content_table.sql seeded it with
-- students: [] on purpose, pending real per-student data that did not
-- exist in writing yet. It now does, so this migration is that promised
-- follow-up, not a new source of truth. The eyebrow/heading/stats are
-- repeated unchanged so this UPDATE fully replaces `data` in one step
-- (an admin who has since edited eyebrow/heading via /app/admin/content
-- would have that edit overwritten - there is no such edit yet on this
-- founder-only site).
--
-- CLAUDE.md non-negotiable #2: never edit a migration that already ran.
-- This is a new file, not an edit to 20260806130000.

update public.site_content
set
  data = $json$
  {
    "eyebrow": "Results",
    "heading": "The scores our students actually got.",
    "stats": {
      "studentCount": 15,
      "averageScore": 1399,
      "averageImprovement": 111,
      "minImprovement": 70,
      "maxImprovement": 150,
      "benchmarkScore": 1029,
      "benchmarkLabel": "Average test taker",
      "benchmarkSource": "College Board, mean total score for the Class of 2025"
    },
    "students": [
      {
        "id": "kamolbek-abdujalilov",
        "name": "Kamolbek Abdujalilov",
        "total": 1500,
        "ebrw": 700,
        "math": 800,
        "fromScore": 1430,
        "prepMonths": 2,
        "story": "Teacher o'zi 1450+ chiqsa kerak deb kutib turgan edim, mana qarang 1500 chiqib qoldi, bunga sababchi siz bo'ldingiz, mingdan ming roziman sizdan, rahmat kattakon, siz ham yorib tashlabsiz, yana bir bor rahmat!"
      },
      {
        "id": "jasurbek-daurxonov",
        "name": "Jasurbek Daurxonov",
        "total": 1480,
        "ebrw": 690,
        "math": 790,
        "fromScore": 1370,
        "prepMonths": 3,
        "story": "Kursda eng yoqqan narsa, o'zim bilan teng darajali o'quvchilar bilan o'qishim bo'ldi, muhit juda ajoyib edi, hamma narsa uchun rahmat ustoz!"
      },
      {
        "id": "alijon-baxtiyorov",
        "name": "Alijon Baxtiyorov",
        "total": 1470,
        "ebrw": 690,
        "math": 780,
        "fromScore": 1340,
        "prepMonths": 2,
        "story": "Sizni yordamiz o'zgacha bu natijamda! Hammaga maslahat beraman, Ulug'bek teacher ni kurslari ham arzon bo'ladi ham sifatli bo'ladi!"
      },
      {
        "id": "javodil-toxirov",
        "name": "Javodil Toxirov",
        "total": 1460,
        "ebrw": 760,
        "math": 700,
        "fromScore": 1370,
        "prepMonths": 3,
        "story": "Ustoz topshirgan kunim hayajon kuchli edi, lekin natijani ko'rib hamma charchoqlar chiqib ketdi. Tavsiyalaringiz va bergan bilimlaringiz uchun rahmat!"
      },
      {
        "id": "rustamov-karim",
        "name": "Rustamov Karim",
        "total": 1460,
        "ebrw": 660,
        "math": 800,
        "fromScore": 1340,
        "prepMonths": 2,
        "story": "Kurslarizni hammaga tavsiya qilaman, kursizda eng yoqqan narsa, o'zim bilan teng darajali o'quvchilar bilan o'qishim bo'ldi, yani siz menga eng yaxshi para topib bergandiz, va darslar zo'r bo'lardi!"
      },
      {
        "id": "doniyorbek-rozimatov",
        "name": "Doniyorbek Ro'zimatov",
        "total": 1440,
        "ebrw": 650,
        "math": 790,
        "fromScore": 1360,
        "prepMonths": 2,
        "story": "Har bir darsdagi mini-testlar va tahlillar imtihonda vaqtni to'g'ri taqsimlashga juda katta yordam berdi. Natija kutilgandek chiqdi!"
      },
      {
        "id": "odilbek-mirzaabdullayev",
        "name": "Odilbek Mirzaabdullayev",
        "total": 1440,
        "ebrw": 640,
        "math": 800,
        "fromScore": 1290,
        "prepMonths": 3,
        "story": "Matematikadan 800 olishni maqsad qilgandim va buni uddaladik! Darslardagi qiyin savollar tahlili imtihonda juda asqatdi."
      },
      {
        "id": "dilshodov-dilxush",
        "name": "Dilshodov Dilxush",
        "total": 1400,
        "ebrw": 620,
        "math": 780,
        "fromScore": 1280,
        "prepMonths": 1,
        "story": "Shu natijaga erishdim siz bilan 1 oyda! Kurslarizni hammaga tavsiya qilaman, ham arzon ham qimmat kurslardan 1000 marta yaxshi."
      },
      {
        "id": "husniya-nazarova",
        "name": "Husniya Nazarova",
        "total": 1390,
        "ebrw": 600,
        "math": 790,
        "fromScore": 1250,
        "prepMonths": 2,
        "story": "Ustoz sizni kurslariz chindan bebaxo ekan, mazzazzaaaa qilib o'qidim, english ga ancha qiynaldim, lekin uddaladim, math ga gap bo'lishi mumkin emas shunchaki tariflab bo'lmadi, mana natijam!"
      },
      {
        "id": "faxriddin-komiljonov",
        "name": "Faxriddin Komiljonov",
        "total": 1380,
        "ebrw": 610,
        "math": 770,
        "fromScore": 1310,
        "prepMonths": 2,
        "story": "Har bir xato ustida individual ishlaganimiz imtihon kuni menga katta ishonch berdi. Kurs darslari haqiqatdan ham juda samarali bo'ldi."
      },
      {
        "id": "sitora-alisherova",
        "name": "Sitora Alisherova",
        "total": 1370,
        "ebrw": 570,
        "math": 800,
        "fromScore": 1220,
        "prepMonths": 1,
        "story": "Teacher men juda xursandman, bergan bilimlarizga rozi bo'ling. Kurs juda bomba bo'ldi, men 800 ololmasam kerak deb o'ylagandim, lekin xudoga shukur 1 oyda 800 natijaga erishdim!"
      },
      {
        "id": "ruxsora-fayzullayeva",
        "name": "Ruxsora Fayzullayeva",
        "total": 1350,
        "ebrw": 560,
        "math": 790,
        "fromScore": 1260,
        "prepMonths": 2,
        "story": "English qismidagi strategiyalar va qiyin matnlar bilan ishlash ko'nikmasi balimni sezilarli darajada oshirishga yordam berdi. Rahmat ustoz!"
      },
      {
        "id": "nodirova-aziza",
        "name": "Nodirova Aziza",
        "total": 1340,
        "ebrw": 540,
        "math": 800,
        "fromScore": 1230,
        "prepMonths": 2,
        "story": "Teacher kattakon rahmat! Bu natijaga erishishim uchun ko'p yordam qildiz, kursizdagi mini guruhlar juda zo'r edi, maqsadli faqat o'qiydiganlar yig'ilgan edi!"
      },
      {
        "id": "farida-komilova",
        "name": "Farida Komilova",
        "total": 1270,
        "ebrw": 520,
        "math": 750,
        "fromScore": 1120,
        "prepMonths": 1,
        "story": "Ustoz men B1-B2 daraja bilan boshlab shunday natijaga 1 oyda erishdim, matematikani 8-sinfgacha bilardim. Rahmat kattakon, bergan bilimlarizga rozi bo'ling!"
      },
      {
        "id": "alibek-bekmurodov",
        "name": "Alibek Bekmurodov",
        "total": 1240,
        "ebrw": 470,
        "math": 770,
        "fromScore": 1150,
        "prepMonths": 1,
        "story": "Kurslariz shunchaki juda zo'r, rahmat kattakon, sizni ham tabriklayman! Ayniqsa matematika darslaridagi metodlar juda oson tushunarli ekan."
      }
    ]
  }
  $json$::jsonb,
  updated_at = now()
where section = 'results';
