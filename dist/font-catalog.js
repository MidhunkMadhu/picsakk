// A language may share a writing system with its neighbours. Keep choices in
// reading order so the first family is also a reliable mixed-script fallback.
const devanagari = ['Noto Sans Devanagari', 'Noto Serif Devanagari', 'Baloo 2', 'Sakal Bharati'];
const bengali = ['Noto Sans Bengali', 'Noto Serif Bengali', 'Baloo Da 2', 'Sakal Bharati'];
const arabic = ['Noto Naskh Arabic', 'Noto Sans Arabic', 'Noto Nastaliq Urdu'];

function language(id, name, nativeName, fonts, dir = 'ltr') {
  return { id, name, nativeName, fonts, dir, sample: nativeName };
}

export const languages = [
  language('ml', 'Malayalam', 'മലയാളം', [
    'Gayathri', 'Manjari', 'Meera', 'Malini', 'Keraleeyam', 'Nupuram Black Oblique',
    'Raghu Malayalam Sans', 'Noto Sans Malayalam', 'Noto Serif Malayalam', 'Baloo Chettan 2',
  ]),
  language('en', 'English', 'English', ['Lato', 'Noto Sans', 'Noto Serif', 'Inconsolata', 'Baloo 2']),
  language('as', 'Assamese', 'অসমীয়া', bengali),
  language('bn', 'Bengali', 'বাংলা', bengali),
  language('brx', 'Bodo', 'बरʼ', devanagari),
  language('doi', 'Dogri', 'डोगरी', devanagari),
  language('gu', 'Gujarati', 'ગુજરાતી', ['Noto Sans Gujarati', 'Noto Serif Gujarati', 'Baloo Bhai 2', 'Sakal Bharati']),
  language('hi', 'Hindi', 'हिन्दी', devanagari),
  language('kn', 'Kannada', 'ಕನ್ನಡ', ['Noto Sans Kannada', 'Noto Serif Kannada', 'Baloo Tamma 2', 'Sakal Bharati']),
  language('ks', 'Kashmiri', 'کٲشُر', arabic, 'rtl'),
  language('kok', 'Konkani', 'कोंकणी', devanagari),
  language('mai', 'Maithili', 'मैथिली', devanagari),
  language('mni', 'Manipuri', 'ꯃꯤꯇꯩꯂꯣꯟ', ['Noto Sans Meetei Mayek', 'Sakal Bharati']),
  language('mr', 'Marathi', 'मराठी', devanagari),
  language('ne', 'Nepali', 'नेपाली', devanagari),
  language('or', 'Odia', 'ଓଡ଼ିଆ', ['Noto Sans Oriya', 'Noto Serif Oriya', 'Baloo Bhaina 2', 'Sakal Bharati']),
  language('pa', 'Punjabi', 'ਪੰਜਾਬੀ', ['Noto Sans Gurmukhi', 'Noto Serif Gurmukhi', 'Baloo Paaji 2', 'Sakal Bharati']),
  language('sa', 'Sanskrit', 'संस्कृतम्', devanagari),
  language('sat', 'Santali', 'ᱥᱟᱱᱛᱟᱲᱤ', ['Noto Sans Ol Chiki', 'Guru Gomke', 'Sakal Bharati']),
  language('sd', 'Sindhi', 'سنڌي', arabic, 'rtl'),
  language('ta', 'Tamil', 'தமிழ்', ['Noto Sans Tamil', 'Noto Serif Tamil', 'Baloo Thambi 2', 'Sakal Bharati']),
  language('te', 'Telugu', 'తెలుగు', ['Noto Sans Telugu', 'Noto Serif Telugu', 'Baloo Tammudu 2', 'Sakal Bharati']),
  language('ur', 'Urdu', 'اردو', ['Noto Nastaliq Urdu', 'Noto Naskh Arabic', 'Noto Sans Arabic', 'Baloo Bhaijaan 2'], 'rtl'),
];

// Keep the full catalogue for projects saved by earlier releases.
const menuLanguages = ['en', 'ml', 'ta', 'kn', 'hi', 'te', 'bn', 'mr', 'gu', 'ur']
    .map(id => languages.find(language => language.id === id));

export function fillLanguageMenu(select, currentId) {
  const saved = languages.find(language => language.id === currentId);
  const choices = saved && !menuLanguages.includes(saved) ? [...menuLanguages.slice(0, -1), saved] : menuLanguages;
  select.replaceChildren(...choices.map(language => {
    const label = language.name === language.nativeName ? language.name : language.name + ' · ' + language.nativeName;
    return new Option(label, language.id);
  }));
  select.value = currentId;
}

const families = new Set(languages.flatMap(item => item.fonts));
export const fontFiles = Object.fromEntries([...families].map(family => [
  family, './fonts/' + family.replaceAll(' ', '') + '.woff2',
]));

// Noto's script-specific fonts, Inconsolata and Guru Gomke ship separate
// weights. Baloo's variable file covers the full regular-to-extrabold range.
function faces(family) {
  const path = fontFiles[family];
  if (family.startsWith('Baloo')) return [[path, '400 800']];
  const result = [[path, '400']];
  if ((family.startsWith('Noto ') && family !== 'Noto Serif Oriya') ||
      family === 'Guru Gomke' || family === 'Inconsolata') {
    result.push([path.replace('.woff2', '-Bold.woff2'), '700']);
  }
  return result;
}

const loading = new Map();
export function loadFont(family) {
  return loadFaceSet(family, family);
}
export function loadFaceSet(family, displayName, descriptors = {}) {
  if (!Object.hasOwn(fontFiles, family)) throw new Error('Unknown bundled font: ' + family);
  if (!loading.has(displayName)) {
    const pending = Promise.all(faces(family).map(([path, weight]) => {
      const url = new URL(path, import.meta.url);
      return new FontFace(displayName, `url("${url}") format("woff2")`, { weight, ...descriptors }).load();
    })).then(loaded => {
      for (const face of loaded) document.fonts.add(face);
      return displayName;
    }).catch(error => {
      loading.delete(displayName);
      throw error;
    });
    loading.set(displayName, pending);
  }
  return loading.get(displayName);
}
