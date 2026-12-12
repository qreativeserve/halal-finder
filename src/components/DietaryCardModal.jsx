import { useState, useEffect } from 'react';
import { X, Ban, CheckCircle2, Languages } from 'lucide-react';

const DIETARY_CARDS = {
  ja: {
    tabLabel: '日本語 (Jepang)',
    title: '私はイスラム教徒（ムスリム）です',
    subtitle: '宗教上の理由により、以下の食材・調味料を食べることができません：',
    restrictions: [
      '豚肉・豚由来の成分（ハム、ベーコン、チャーシューなど）',
      'ラード・動物性油脂（豚脂・牛脂）',
      'アルコール・みりん・料理酒',
      '豚骨やアルコールを含むスープ・ソース・醤油',
    ],
    question:
      'これらを一切使用していないメニュー（ハラル肉・魚介類・野菜料理など）はありますか？',
    translationNote:
      'Terjemahan: "Saya Muslim. Saya tidak makan daging babi, lemak babi (lard), alkohol, mirin, maupun kaldu/saus yang mengandung bahan tersebut. Apakah ada menu tanpa bahan-bahan ini?"',
  },
  ko: {
    tabLabel: '한국어 (Korea)',
    title: '저는 무슬림(이슬람교도)입니다',
    subtitle: '종교적인 이유로 아래의 식재료와 조미료를 먹을 수 없습니다:',
    restrictions: [
      '돼지고기 및 돼지 유래 성분 (햄, 베이컨, 소시지 등)',
      '라드(돼지기름) 및 동물성 기름',
      '술, 알코올, 미림(맛술), 청주',
      '돼지고기 육수나 알코올이 들어간 소스·양념',
    ],
    question:
      '위 재료가 전혀 들어가지 않은 메뉴(할랄 고기, 해산물, 채식 메뉴 등)가 있나요?',
    translationNote:
      'Terjemahan: "Saya Muslim. Saya tidak makan daging babi, minyak babi (lard), alkohol, mirin, maupun kaldu/saus yang mengandung bahan tersebut. Apakah ada menu tanpa bahan-bahan ini?"',
  },
  th: {
    tabLabel: 'ภาษาไทย (Thailand)',
    title: 'ฉันเป็นชาวมุสลิม (อิสลาม)',
    subtitle: 'ด้วยข้อจำกัดทางศาสนา ฉันไม่สามารถรับประทานอาหารที่มีส่วนผสมเหล่านี้ได้:',
    restrictions: [
      'เนื้อหมู และผลิตภัณฑ์จากหมูทุกชนิด (แฮม เบคอน ลูกชิ้นหมู)',
      'น้ำมันหมู และไขมันสัตว์',
      'แอลกอฮอล์ เหล้าจีน มิริน หรือเครื่องดื่มมึนเมา',
      'น้ำซุปกระดูกหมู หรือซอสที่มีส่วนผสมของหมูและแอลกอฮอล์',
    ],
    question:
      'ทางร้านมีเมนูที่ไม่มีส่วนผสมเหล่านี้เลย (เช่น อาหารฮาลาล อาหารทะเล หรือมังสวิรัติ) ไหมครับ/คะ?',
    translationNote:
      'Terjemahan: "Saya Muslim. Saya tidak makan daging babi, minyak babi (lard), alkohol, mirin, maupun kaldu/saus yang mengandung bahan tersebut. Apakah ada menu tanpa bahan-bahan ini?"',
  },
  en: {
    tabLabel: 'English',
    title: 'I am Muslim (Halal Dietary Requirement)',
    subtitle: 'For religious reasons, I cannot consume any food or drinks containing:',
    restrictions: [
      'Pork or any pork-derived ingredients (ham, bacon, gelatin)',
      'Lard or non-halal animal fats/oils',
      'Alcohol, cooking wine, sake, or mirin',
      'Broths, sauces, or marinades made with pork or alcohol',
    ],
    question:
      'Do you have dishes prepared completely without these ingredients (such as certified halal meat, seafood, or vegetarian options)?',
    translationNote:
      'Kartu versi bahasa Inggris untuk ditunjukkan ke pelayan atau koki.',
  },
};

function getDefaultLangByCountry(country = '') {
  const normalized = country.trim().toLowerCase();
  if (normalized === 'japan') return 'ja';
  if (normalized === 'south korea' || normalized === 'korea') return 'ko';
  if (normalized === 'thailand') return 'th';
  return 'en';
}

export default function DietaryCardModal({
  isOpen,
  onClose,
  country,
  restaurantName,
  lang = 'id',
}) {
  const isId = lang === 'id';
  const [cardLang, setCardLang] = useState(() =>
    getDefaultLangByCountry(country)
  );

  useEffect(() => {
    if (!isOpen) return;
    const id = setTimeout(() => {
      setCardLang(getDefaultLangByCountry(country));
    }, 0);
    return () => clearTimeout(id);
  }, [isOpen, country]);

  if (!isOpen) return null;

  const content = DIETARY_CARDS[cardLang] || DIETARY_CARDS.en;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs z-[1260] flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]"
      >
        {/* Header Kartu */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Languages className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base truncate">
                {isId ? 'Kartu Tunjukkan ke Pelayan' : 'Show Staff Dietary Card'}
              </h3>
              {restaurantName && (
                <p className="text-[11px] text-slate-300 truncate">
                  {restaurantName}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pilihan Bahasa Lokal */}
        <div className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 border-b border-slate-200 overflow-x-auto shrink-0">
          {Object.entries(DIETARY_CARDS).map(([key, item]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCardLang(key)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                cardLang === key
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {item.tabLabel}
            </button>
          ))}
        </div>

        {/* Isi Kartu Besar untuk Dibaca Pelayan */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/70 border-2 border-slate-900 space-y-3.5">
            <h4 className="text-xl sm:text-2xl font-black text-slate-900 leading-snug">
              {content.title}
            </h4>
            <p className="text-sm sm:text-base font-semibold text-slate-800 leading-relaxed">
              {content.subtitle}
            </p>

            <ul className="space-y-2.5 pt-1">
              {content.restrictions.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-rose-200"
                >
                  <Ban className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <span className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    {item}
                  </span>
                </li>
              ))}
            </ul>

            <div className="p-3.5 rounded-xl bg-emerald-600 text-white flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="text-sm sm:text-base font-bold leading-snug">
                {content.question}
              </p>
            </div>
          </div>

          {/* Catatan Terjemahan untuk Pengguna */}
          <p className="text-xs text-slate-500 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
            {content.translationNote}
          </p>
        </div>
      </div>
    </div>
  );
}
