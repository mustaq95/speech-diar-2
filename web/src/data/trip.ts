// Trip data. Flights are confirmed bookings; everything else is a suggested plan the travellers can edit.

export type CityKey = 'auh' | 'mk' | 'md'
export type Flight = { no: string; from: string; fromName: string; to: string; toName: string; dep: string; arr: string; dur: string }
export type PlanItem = { time: string; title: string; note?: string; key?: boolean }
export type TypicalWeather = { city: CityKey; icon: string; max: number; min: number }
export type Day = { id: string; title: string; city: string; ar: string; weather: TypicalWeather[]; items: PlanItem[] }
export type Milestone = { at: string; phase: string; headline: string; until: string }
export type Dua = { when: string; ar: string; tr: string; en: string; ref?: string }
export type Who = 'm' | 'g'
export type Rite = { title: string; sub: string; points: { who?: Who; text: string }[]; duas?: string[] }

export const TRAVELLERS = { m: 'Mustaq', g: 'Ghuncha' } as const

export const FLIGHTS: Flight[] = [
  { no: 'EY 601', from: 'AUH', fromName: 'Abu Dhabi', to: 'JED', toName: 'Jeddah', dep: '2026-12-01T23:35:00+04:00', arr: '2026-12-02T01:50:00+03:00', dur: '3h 15m' },
  { no: 'EY 632', from: 'MED', fromName: 'Madinah', to: 'AUH', toName: 'Abu Dhabi', dep: '2026-12-07T13:30:00+03:00', arr: '2026-12-07T16:55:00+04:00', dur: '2h 25m' },
]

// "{when}" is replaced with Tonight / Tomorrow night / In N days.
export const MILESTONES: Milestone[] = [
  { at: '2026-12-01T20:35:00+04:00', phase: 'Preparing in Abu Dhabi', headline: '{when} you fly to Jeddah', until: 'until check-in opens for EY 601' },
  { at: '2026-12-01T23:35:00+04:00', phase: 'At the airport', headline: 'Ihram on. Bismillah.', until: 'until EY 601 takes off for Jeddah' },
  { at: '2026-12-02T01:50:00+03:00', phase: 'In the air', headline: 'Crossing the Miqat', until: 'until you land in Jeddah' },
  { at: '2026-12-02T04:00:00+03:00', phase: 'Road to Makkah', headline: 'The Ka‘bah is waiting', until: 'until you reach Masjid al-Haram (approx.)' },
  { at: '2026-12-05T08:00:00+03:00', phase: 'In Makkah', headline: 'Guests of Allah in Makkah', until: 'until the train to Madinah (suggested)' },
  { at: '2026-12-07T13:30:00+03:00', phase: 'In Madinah', headline: 'Peace in Madinah', until: 'until EY 632 leaves Madinah' },
  { at: '2026-12-07T16:55:00+04:00', phase: 'Flying home', headline: 'Flying home', until: 'until you land in Abu Dhabi' },
]

export const CITY_NAME: Record<CityKey, string> = { auh: 'Abu Dhabi', mk: 'Makkah', md: 'Madinah' }
export const LIVE_FORECAST: Record<CityKey, string> = {
  auh: 'https://www.timeanddate.com/weather/united-arab-emirates/abu-dhabi/ext',
  mk: 'https://www.timeanddate.com/weather/saudi-arabia/makkah/ext',
  md: 'https://www.timeanddate.com/weather/saudi-arabia/medina/ext',
}

// Typical temperatures are the fallback when /api/weather is unavailable.
export const DAYS: Day[] = [
  { id: '2026-12-01', title: 'Intention', city: 'Abu Dhabi', ar: 'أبو ظبي', weather: [{ city: 'auh', icon: '☀︎', max: 27, min: 21 }], items: [
    { time: 'Evening', title: 'Ghusl, trim nails, perfume', note: 'Before putting on Ihram.' },
    { time: '20:35', title: 'Check-in opens at AUH', note: 'Passports and e-tickets ready.', key: true },
    { time: '23:35', title: 'EY 601 → Jeddah', note: 'Pray 2 rak‘ah before boarding if it is not a disliked time.', key: true },
  ] },
  { id: '2026-12-02', title: 'Umrah night', city: 'Makkah', ar: 'مكة المكرمة', weather: [{ city: 'mk', icon: '⛅︎', max: 30, min: 22 }], items: [
    { time: '~01:00', title: 'Miqat announced on board', note: 'Say the niyyah, then the Talbiyah.', key: true },
    { time: '01:50', title: 'Land at Jeddah', note: 'About 1h 15m by road to Makkah.' },
    { time: '~04:00', title: 'Enter Masjid al-Haram', note: 'Right foot first. Stop the Talbiyah when Tawaf begins.', key: true },
    { time: 'Fajr', title: 'Tawaf → 2 rak‘ah → Zamzam → Sa‘i', note: 'Use the Count tab.' },
    { time: 'After', title: 'Halq / Taqsir', note: 'Umrah complete. Rest.', key: true },
  ] },
  { id: '2026-12-03', title: 'Ziyarat', city: 'Makkah', ar: 'مكة المكرمة', weather: [{ city: 'mk', icon: '☀︎', max: 30, min: 22 }], items: [
    { time: 'Morning', title: 'Jabal al-Nour and Jabal Thawr', note: 'Viewing from below is fine.' },
    { time: 'Midday', title: 'Arafat, Muzdalifah and Mina', note: 'Make du‘a at Jabal al-Rahmah.' },
    { time: 'Night', title: 'Nafl Tawaf together', note: 'Late night is calmer.' },
  ] },
  { id: '2026-12-04', title: 'Jumu‘ah', city: 'Makkah', ar: 'مكة المكرمة', weather: [{ city: 'mk', icon: '☀︎', max: 31, min: 22 }], items: [
    { time: 'Fajr', title: 'Pray in the Haram', note: 'Stay for the sunrise dhikr.' },
    { time: '12:15', title: 'Jumu‘ah at Masjid al-Haram', note: 'Arrive by 10:30. It fills early.', key: true },
    { time: 'Night', title: 'Write du‘as for family', note: 'Pray for each person by name.' },
  ] },
  { id: '2026-12-05', title: 'Farewell & Madinah', city: 'Makkah → Madinah', ar: 'مكة ← المدينة', weather: [{ city: 'mk', icon: '☀︎', max: 30, min: 22 }, { city: 'md', icon: '☀︎', max: 27, min: 15 }], items: [
    { time: 'After Fajr', title: 'Tawaf al-Wada‘', note: 'Your farewell Tawaf.', key: true },
    { time: '~08:00', title: 'Haramain train → Madinah', note: 'About 2h 15m. Book on sar.com.sa.', key: true },
    { time: 'Asr', title: 'Masjid Quba', note: 'A Saturday sunnah. Make wudu before you go.', key: true },
    { time: 'Maghrib', title: 'First prayer at Masjid an-Nabawi', note: 'Send salawat when you see the green dome.' },
  ] },
  { id: '2026-12-06', title: 'Madinah', city: 'Madinah', ar: 'المدينة المنورة', weather: [{ city: 'md', icon: '⛅︎', max: 27, min: 15 }], items: [
    { time: 'Fajr', title: 'Pray at Masjid an-Nabawi' },
    { time: 'Slot', title: 'Rawdah visit (Nusuk)', note: 'Men and women have separate slots.', key: true },
    { time: 'After', title: 'Salam to the Prophet ﷺ', note: 'Speak softly and keep moving.' },
    { time: 'Asr', title: 'Uhud and Al-Baqi‘', note: 'Pray for the martyrs of Uhud.' },
  ] },
  { id: '2026-12-07', title: 'Return', city: 'Madinah → Abu Dhabi', ar: 'المدينة ← أبو ظبي', weather: [{ city: 'md', icon: '☀︎', max: 26, min: 15 }, { city: 'auh', icon: '☀︎', max: 27, min: 21 }], items: [
    { time: 'Fajr', title: 'Last prayer at Masjid an-Nabawi' },
    { time: '10:30', title: 'Leave for MED airport', note: 'About 25 minutes away.', key: true },
    { time: '13:30', title: 'EY 632 → Abu Dhabi', key: true },
    { time: '16:55', title: 'Land in Abu Dhabi', note: 'Alhamdulillah.', key: true },
  ] },
]

export const DUAS: Record<string, Dua> = {
  niyyah: { when: 'Intention at the Miqat', ar: 'لَبَّيْكَ اللَّهُمَّ عُمْرَةً', tr: 'Labbayk Allāhumma ‘umratan', en: 'Here I am, O Allah, for Umrah.' },
  talbiyah: { when: 'Talbiyah', ar: 'لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ، لَبَّيْكَ لَا شَرِيكَ لَكَ لَبَّيْكَ، إِنَّ الْحَمْدَ وَالنِّعْمَةَ لَكَ وَالْمُلْكَ، لَا شَرِيكَ لَكَ', tr: 'Labbayk Allāhumma labbayk, labbayka lā sharīka laka labbayk, inna l-ḥamda wa n-ni‘mata laka wa l-mulk, lā sharīka lak', en: 'Here I am, O Allah, here I am. You have no partner. All praise, blessing and dominion are Yours.' },
  bismillah: { when: 'At the Black Stone, each round', ar: 'بِسْمِ اللَّهِ وَاللَّهُ أَكْبَرُ', tr: 'Bismillāhi wallāhu akbar', en: 'In the name of Allah; Allah is the Greatest.' },
  yemeni: { when: 'Yemeni Corner → Black Stone', ar: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', tr: 'Rabbanā ātinā fi d-dunyā ḥasanatan wa fi l-ākhirati ḥasanatan wa qinā ‘adhāba n-nār', en: 'Our Lord, give us good in this world and the Hereafter, and protect us from the Fire.' },
  dhikr: { when: 'While walking: any du‘a, in any language', ar: 'سُبْحَانَ اللَّهِ، وَالْحَمْدُ لِلَّهِ، وَلَا إِلَٰهَ إِلَّا اللَّهُ، وَاللَّهُ أَكْبَرُ', tr: 'Subḥānallāh, walḥamdu lillāh, wa lā ilāha illallāh, wallāhu akbar', en: 'Glory be to Allah, all praise is for Allah, there is no god but Allah, and Allah is the Greatest.' },
  safaMarwah: { when: 'On Safa and on Marwah, facing the Ka‘bah: say it three times, with your own du‘a in between', ar: 'اللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ، لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ، لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ، أَنْجَزَ وَعْدَهُ، وَنَصَرَ عَبْدَهُ، وَهَزَمَ الْأَحْزَابَ وَحْدَهُ', tr: 'Allāhu akbar, Allāhu akbar, Allāhu akbar. Lā ilāha illallāhu waḥdahu lā sharīka lah, lahul-mulku wa lahul-ḥamd, wa huwa ‘alā kulli shay’in qadīr. Lā ilāha illallāhu waḥdah, anjaza wa‘dah, wa naṣara ‘abdah, wa hazamal-aḥzāba waḥdah', en: 'Allah is the Greatest (three times). There is no god but Allah alone, without partner; His is the dominion and His is the praise, and He has power over all things. There is no god but Allah alone; He fulfilled His promise, gave victory to His servant, and alone defeated the confederates.' },
  milayn: { when: 'Between the green lights (men walk briskly)', ar: 'رَبِّ اغْفِرْ وَارْحَمْ، إِنَّكَ أَنْتَ الْأَعَزُّ الْأَكْرَمُ', tr: 'Rabbighfir warḥam, innaka antal-a‘azzul-akram', en: 'My Lord, forgive and have mercy. You are the Most Mighty, the Most Generous.' },
  enterMasjid: { when: 'Entering the Masjid, right foot first', ar: 'بِسْمِ اللَّهِ وَالسَّلَامُ عَلَىٰ رَسُولِ اللَّهِ، اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ', tr: 'Bismillāh, was-salāmu ‘alā Rasūlillāh. Allāhumma-ftaḥ lī abwāba raḥmatik', en: 'In the name of Allah, and peace be upon the Messenger of Allah. O Allah, open for me the doors of Your mercy.', ref: 'Sahih Muslim 713; Ibn Majah 771' },
  salamNabi: { when: 'At the Prophet’s grave ﷺ, then a step to the right for Abu Bakr, then another for Umar', ar: 'السَّلَامُ عَلَيْكَ يَا رَسُولَ اللَّهِ · السَّلَامُ عَلَيْكَ يَا أَبَا بَكْرٍ · السَّلَامُ عَلَيْكَ يَا عُمَرُ', tr: 'As-salāmu ‘alayka yā Rasūlallāh · As-salāmu ‘alayka yā Abā Bakr · As-salāmu ‘alayka yā ‘Umar', en: 'Peace be upon you, O Messenger of Allah. Peace be upon you, O Abu Bakr. Peace be upon you, O Umar. Keep it short and soft, then move on.', ref: 'What Ibn Umar said there (Muwatta Malik); he greeted Umar as “my father”' },
  salawat: { when: 'Salawat: any time, and when you see the Green Dome', ar: 'اللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ وَعَلَىٰ آلِ مُحَمَّدٍ، كَمَا صَلَّيْتَ عَلَىٰ إِبْرَاهِيمَ وَعَلَىٰ آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ، اللَّهُمَّ بَارِكْ عَلَىٰ مُحَمَّدٍ وَعَلَىٰ آلِ مُحَمَّدٍ، كَمَا بَارَكْتَ عَلَىٰ إِبْرَاهِيمَ وَعَلَىٰ آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ', tr: 'Allāhumma ṣalli ‘alā Muḥammadin wa ‘alā āli Muḥammad, kamā ṣallayta ‘alā Ibrāhīma wa ‘alā āli Ibrāhīm, innaka Ḥamīdun Majīd. Allāhumma bārik ‘alā Muḥammadin wa ‘alā āli Muḥammad, kamā bārakta ‘alā Ibrāhīma wa ‘alā āli Ibrāhīm, innaka Ḥamīdun Majīd', en: 'O Allah, send blessings on Muhammad and the family of Muhammad, as You sent blessings on Ibrahim and the family of Ibrahim; You are Praiseworthy, Glorious. O Allah, bless Muhammad and the family of Muhammad, as You blessed Ibrahim and the family of Ibrahim; You are Praiseworthy, Glorious.', ref: 'Sahih al-Bukhari 3370' },
  leaveMasjid: { when: 'Leaving the Masjid, left foot first', ar: 'بِسْمِ اللَّهِ وَالسَّلَامُ عَلَىٰ رَسُولِ اللَّهِ، اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ', tr: 'Bismillāh, was-salāmu ‘alā Rasūlillāh. Allāhumma innī as’aluka min faḍlik', en: 'In the name of Allah, and peace be upon the Messenger of Allah. O Allah, I ask You of Your bounty.', ref: 'Sahih Muslim 713; Ibn Majah 771' },
  baqi: { when: 'At Al-Baqi‘ (or any graveyard)', ar: 'السَّلَامُ عَلَيْكُمْ أَهْلَ الدِّيَارِ مِنَ الْمُؤْمِنِينَ وَالْمُسْلِمِينَ، وَإِنَّا إِنْ شَاءَ اللَّهُ بِكُمْ لَلَاحِقُونَ، نَسْأَلُ اللَّهَ لَنَا وَلَكُمُ الْعَافِيَةَ', tr: 'As-salāmu ‘alaykum ahla d-diyāri mina l-mu’minīna wa l-muslimīn, wa innā in shā’ Allāhu bikum la-lāḥiqūn, nas’alu llāha lanā wa lakumu l-‘āfiyah', en: 'Peace be upon you, believers and Muslims who dwell here. We will join you, if Allah wills. We ask Allah for well-being for us and for you.', ref: 'Sahih Muslim 975' },
  safa: { when: 'Approaching Safa', ar: 'إِنَّ الصَّفَا وَالْمَرْوَةَ مِنْ شَعَائِرِ اللَّهِ · أَبْدَأُ بِمَا بَدَأَ اللَّهُ بِهِ', tr: 'Inna ṣ-Ṣafā wa l-Marwata min sha‘ā’iri llāh. Abda’u bimā bada’a llāhu bih', en: 'Safa and Marwah are among the symbols of Allah. I begin with what Allah began with.' },
}

export const RITES: Rite[] = [
  { title: 'Ihram', sub: 'At Abu Dhabi, before the Miqat', points: [
    { text: 'Ghusl, then perfume on the body only.' },
    { who: 'm', text: 'Two white unstitched sheets, sandals that show the ankles.' },
    { who: 'g', text: 'Any modest clothes. No niqab or gloves.' },
    { text: 'In Ihram: no perfume, no cutting hair or nails, no arguing.' },
  ] },
  { title: 'Niyyah & Talbiyah', sub: 'When the crew announces the Miqat', duas: ['niyyah', 'talbiyah'], points: [
    { text: 'Make the intention, then repeat the Talbiyah until you see the Ka‘bah.' },
    { who: 'm', text: 'Say it aloud.' },
    { who: 'g', text: 'Say it softly.' },
  ] },
  { title: 'Tawaf', sub: 'Seven rounds, Ka‘bah on your left', duas: ['bismillah', 'yemeni'], points: [
    { text: 'Start at the Black Stone line. Raise your right hand and say the takbir.' },
    { who: 'm', text: 'Right shoulder uncovered. Brisk walk in rounds 1–3 if there is room.' },
    { text: 'Unsure of a round? Go with the lower number.' },
  ] },
  { title: 'Two rak‘ah & Zamzam', sub: 'Behind Maqam Ibrahim if possible', points: [
    { text: 'Al-Kafirun in the first rak‘ah, al-Ikhlas in the second.' },
    { text: 'Anywhere in the mosque is fine when it is crowded.' },
    { text: 'Drink Zamzam and make du‘a.' },
  ] },
  { title: 'Sa‘i', sub: 'Safa → Marwah, seven lengths', duas: ['safa'], points: [
    { text: 'Start at Safa facing the Ka‘bah. You finish at Marwah.' },
    { who: 'm', text: 'Jog lightly between the green lights.' },
    { text: 'Wudu is recommended, not required.' },
  ] },
  { title: 'Halq / Taqsir', sub: 'Leave Ihram. Umrah complete.', points: [
    { who: 'm', text: 'Shave the head (best) or trim all over.' },
    { who: 'g', text: 'Cut a fingertip’s length from the ends.' },
    { text: 'Umrah mubarak. 🤍' },
  ] },
]

/** Masjid an-Nabawi, on the Count tab's Madinah side: Sunnah du'as, the book's (grouped), and a few tips. */
export const MADINAH: { duas: string[]; book: [string, string[]][]; points: Rite['points'] } = {
  duas: ['salamNabi', 'salawat', 'enterMasjid', 'leaveMasjid', 'baqi'],
  book: [
    ['At the blessed grave', ['md-nabi', 'md-shafaah', 'md-abubakr', 'md-umar', 'md-both']],
    ['Entering the Masjid', ['md-enter', 'md-itikaf']],
    ['Al-Baqi‘', ['md-baqi']],
    ['Leaving Madinah', ['md-farewell']],
  ],
  points: [
    { text: 'Visiting Madinah is not part of Umrah, but a prayer in this Masjid is better than a thousand elsewhere (al-Bukhari 1190).' },
    { text: 'Pray two rak‘ah when you arrive. The Rawdah needs a slot booked in the Nusuk app.' },
    { who: 'm', text: 'For the Salam, walk with the line past the grave: speak softly, don’t stop or push.' },
    { who: 'g', text: 'The women’s Rawdah slot is separate in Nusuk. The front of the grave is usually not open to women, so send your Salam and salawat from where you are: “they reach me wherever you are” (Abu Dawud 2042).' },
    { text: 'Masjid Quba: make wudu before you go and pray two rak‘ah; the reward is like an Umrah (Ibn Majah 1412).' },
  ],
}

export const PACK = ['Passports + Saudi e-visas', 'Etihad e-tickets', 'Ihram set ×2 + belt with pouch', 'Modest abayas + socks', 'Unscented soap and deodorant', 'Comfortable sandals + shoe bag', 'Nusuk app (Rawdah booking)', 'Haramain train tickets', 'Power bank + Saudi eSIM', 'Prayer mat + pocket Qur’an', 'Du‘a list for family', 'Water bottle + basic meds']

/** The du'as for one round of Tawaf or one length of Sa'i (1–7), in the order they come up while walking.
 *  The Sunnah fixes no special du'a per round, so every round shows the same authentic ones. */
export function roundDuas(mode: 'tawaf' | 'sai', round: number): { title: string; keys: string[] } {
  if (mode === 'tawaf') return { title: `Round ${round}: from the Black Stone, Ka‘bah on your left`, keys: ['bismillah', 'dhikr', 'yemeni'] }
  const fromSafa = round % 2 === 1 // lengths 1, 3, 5, 7 start at Safa
  return { title: `Length ${round}: ${fromSafa ? 'Safa → Marwah' : 'Marwah → Safa'}`, keys: [...(round === 1 ? ['safa'] : []), 'safaMarwah', 'milayn', 'dhikr'] }
}
