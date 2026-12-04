export const QUOTES = [
  ['Fokus adalah seni mengatakan tidak pada seribu ide bagus lainnya.', 'Steve Jobs'],
  ['Kamu tidak harus hebat untuk memulai, tapi kamu harus memulai untuk menjadi hebat.', 'Zig Ziglar'],
  ['Lakukan apa yang bisa, dengan apa yang ada, di mana pun kamu berada.', 'Theodore Roosevelt'],
  ['Rahasia untuk maju adalah memulai.', 'Mark Twain'],
  ['Kesederhanaan adalah kecanggihan tertinggi.', 'Leonardo da Vinci'],
  ['Kita adalah apa yang kita kerjakan berulang kali.', 'Will Durant'],
  ['Satu-satunya cara melakukan pekerjaan hebat adalah mencintai apa yang kamu kerjakan.', 'Steve Jobs'],
  ['Disiplin adalah jembatan antara tujuan dan pencapaian.', 'Jim Rohn'],
  ['Jangan hitung hari, buatlah hari-hari itu berarti.', 'Muhammad Ali'],
  ['Waktu terbaik menanam pohon adalah 20 tahun lalu. Waktu terbaik kedua adalah sekarang.', 'Pepatah Tiongkok'],
  ['Kebiasaan kecil, dilakukan setiap hari, menghasilkan perubahan besar.', 'James Clear'],
  ['Hidup itu seperti naik sepeda. Agar tetap seimbang, kamu harus terus bergerak.', 'Albert Einstein'],
  ['Yang terpenting bukan seberapa sibuk kamu, tapi apa yang membuatmu sibuk.', 'Henry David Thoreau'],
  ['Kerjakan hal tersulit lebih dulu.', 'Brian Tracy'],
  ['Pikiran yang tenang membawa kekuatan dan kepercayaan diri.', 'Dalai Lama'],
  ['Perbaikan kecil setiap hari, lama-lama membawa hasil yang luar biasa.', 'Robin Sharma'],
  ['Mulailah dari tempatmu berada. Gunakan apa yang kamu punya.', 'Arthur Ashe'],
  ['Kualitas bukan tindakan, melainkan kebiasaan.', 'Aristoteles'],
  ['Kemarin adalah sejarah, besok adalah misteri, hari ini adalah anugerah.', 'Eleanor Roosevelt'],
  ['Jika kamu mengejar dua kelinci, keduanya akan lolos.', 'Pepatah Rusia'],
  ['Kesabaran adalah pahit, tetapi buahnya manis.', 'Jean-Jacques Rousseau'],
  ['Kesempatan tidak datang, kamu yang menciptakannya.', 'Chris Grosser'],
  ['Selesaikan apa yang sudah kamu mulai.', 'Anonim'],
  ['Istirahatlah bila lelah, jangan berhenti.', 'Banksy'],
  ['Hal besar tidak dilakukan oleh dorongan sesaat, tetapi oleh serangkaian hal kecil.', 'Vincent van Gogh'],
  ['Barang siapa bersungguh-sungguh, ia akan berhasil.', 'Man jadda wajada'],
];

/** Same quote for the whole day. */
export function quoteOfTheDay(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0);
  const day = Math.floor((date - start) / 86_400_000);
  const [text, author] = QUOTES[day % QUOTES.length];
  return { text, author };
}
